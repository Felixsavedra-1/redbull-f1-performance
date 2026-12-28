"""
Lap-by-lap extractor: OpenF1 lap times, tyres and pit stops for every car -> laps table.
Runs after the main pipeline (needs races and results in the database).

OpenF1 is free without a login for past sessions from 2023, for non-commercial use, at up to
30 requests a minute. Responses are cached, so reloading a season needs no network.

Usage:
    python scripts/extract_telemetry.py --start-year 2026
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time

import pandas as pd
import requests
from sqlalchemy import create_engine, text

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from constants import DEFAULT_END_YEAR, FIRST_LAP_DATA_YEAR
from load_data import _build_connection_string, DB_CONFIG
from logging_utils import setup_logging
from schema_contracts import validate_dataframe

_log = logging.getLogger("f1_analytics")
_CACHE_DIR = os.path.join("data", "openf1_cache")
_BASE_URL = "https://api.openf1.org/v1"
_REQUEST_GAP_S = 2.1
_RETRIES = 4
_MAX_LAP_S = 300

_COLS = [
    "race_id", "driver_id", "lap_number",
    "lap_time_s", "sector1_s", "sector2_s", "sector3_s",
    "compound", "tyre_life", "stint",
    "pit_in", "pit_out", "pit_lane_s", "pit_stop_s", "track_status",
]
_COMPOUNDS = {"SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"}

# track_status, worst first: a lap takes the most serious state it overlapped.
RED, SAFETY_CAR, VIRTUAL_SC, YELLOW, GREEN = "5", "4", "6", "2", "1"


def _fetch(endpoint: str, cache: bool = True, **params) -> pd.DataFrame:
    """One OpenF1 query as a frame, from the cache when it has been downloaded before."""
    name = "_".join([endpoint, *(str(v) for v in params.values())]).replace(" ", "-")
    path = os.path.join(_CACHE_DIR, f"{name}.json")
    if cache and os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            return pd.DataFrame(json.load(fh))
    for attempt in range(1, _RETRIES + 1):
        time.sleep(_REQUEST_GAP_S * attempt)
        try:
            response = requests.get(f"{_BASE_URL}/{endpoint}", params=params, timeout=60)
            if response.status_code == 404:  # OpenF1's answer when nothing matches
                return pd.DataFrame()
            response.raise_for_status()
            rows = response.json()
            break
        except (requests.RequestException, ValueError) as exc:
            if attempt == _RETRIES:
                raise
            _log.warning("OpenF1 %s: %s; retrying.", endpoint, exc)
    if cache and rows:
        with open(path + ".tmp", "w", encoding="utf-8") as fh:
            json.dump(rows, fh)
        os.replace(path + ".tmp", path)
    return pd.DataFrame(rows)


def _neutral_periods(control: pd.DataFrame) -> list[tuple[pd.Timestamp, pd.Timestamp, str]]:
    """(start, end, status) for every stretch of a race that was not under green."""
    if control.empty:
        return []
    never = pd.Timestamp.max.tz_localize("UTC")
    control = control.assign(at=pd.to_datetime(control["date"], format="ISO8601", utc=True)).sort_values("at")
    opened: dict = {}
    periods = []

    def close(key, at):
        if key in opened:
            start, status = opened.pop(key)
            periods.append((start, at, status))

    for row in control.itertuples(index=False):
        message, flag = str(row.message).upper(), str(row.flag).upper()
        if flag == "RED" or message.startswith("RED FLAG -"):
            for key in list(opened):
                close(key, row.at)
            opened["red"] = (row.at, RED)
        elif message in ("SESSION STARTED", "SESSION RESUMED", "STANDING START", "ROLLING START"):
            close("red", row.at)
        elif "VSC DEPLOYED" in message or "VIRTUAL SAFETY CAR DEPLOYED" in message:
            opened.setdefault("vsc", (row.at, VIRTUAL_SC))
        elif "SAFETY CAR DEPLOYED" in message:
            opened.setdefault("sc", (row.at, SAFETY_CAR))
        elif "VSC ENDING" in message or "VIRTUAL SAFETY CAR ENDING" in message:
            close("vsc", row.at)
        elif "SAFETY CAR IN THIS LAP" in message:
            close("sc", row.at)
        elif flag in ("YELLOW", "DOUBLE YELLOW"):
            opened.setdefault(("yellow", row.sector), (row.at, YELLOW))
        elif flag in ("CLEAR", "GREEN"):
            if str(row.scope) == "Sector":
                close(("yellow", row.sector), row.at)
            else:
                for key in list(opened):
                    if key != "sc":
                        close(key, row.at)
    for key in list(opened):
        close(key, never)
    return periods


def _track_status(laps: pd.DataFrame, periods: list) -> pd.Series:
    start = pd.to_datetime(laps["date_start"], format="ISO8601", utc=True)
    end = start + pd.to_timedelta(pd.to_numeric(laps["lap_duration"]), unit="s")
    end = end.fillna(start.groupby(laps["driver_number"]).shift(-1)).fillna(start)
    status = pd.Series(GREEN, index=laps.index)
    for wanted in (YELLOW, VIRTUAL_SC, SAFETY_CAR, RED):
        for lo, hi, kind in periods:
            if kind == wanted:
                status[(start < hi) & (end > lo)] = kind
    return status


def _race_laps(
    race_id: int, numbers: dict[int, int],
    laps: pd.DataFrame, stints: pd.DataFrame, pits: pd.DataFrame, control: pd.DataFrame,
) -> pd.DataFrame:
    """One laps-table row per car and lap. numbers maps this race's car numbers to driver_id."""
    if laps.empty:
        return pd.DataFrame(columns=_COLS)
    laps = laps[laps["driver_number"].isin(numbers)].drop_duplicates(["driver_number", "lap_number"]).reset_index(drop=True)
    key = ["driver_number", "lap_number"]

    df = laps[key].copy()
    df["race_id"] = race_id
    df["driver_id"] = df["driver_number"].map(numbers)
    seconds = pd.to_numeric(laps["lap_duration"])
    df["lap_time_s"] = seconds.where(seconds <= _MAX_LAP_S)  # longer means the race was stopped
    for i in (1, 2, 3):
        df[f"sector{i}_s"] = pd.to_numeric(laps[f"duration_sector_{i}"])
    df["pit_out"] = laps["is_pit_out_lap"].fillna(False).astype(int)
    df["track_status"] = _track_status(laps, _neutral_periods(control))

    df[["compound", "tyre_life", "stint"]] = None
    if not stints.empty:
        for s in stints.sort_values("stint_number").itertuples(index=False):
            on = (df["driver_number"] == s.driver_number) & df["lap_number"].between(s.lap_start, s.lap_end)
            df.loc[on, "compound"] = s.compound if s.compound in _COMPOUNDS else "UNKNOWN"
            df.loc[on, "stint"] = s.stint_number
            if pd.notna(s.tyre_age_at_start):
                df.loc[on, "tyre_life"] = s.tyre_age_at_start + df.loc[on, "lap_number"] - s.lap_start + 1
    for col in ("tyre_life", "stint"):
        df[col] = pd.to_numeric(df[col]).astype("Int64")

    df["pit_in"], df["pit_lane_s"], df["pit_stop_s"] = 0, None, None
    if not pits.empty:
        pits = pits.drop_duplicates(key).reindex(columns=[*key, "lane_duration", "stop_duration"])
        merged = df[key].merge(pits.assign(pit_in=1), on=key, how="left")
        df["pit_in"] = merged["pit_in"].fillna(0).astype(int)
        df["pit_lane_s"], df["pit_stop_s"] = merged["lane_duration"], merged["stop_duration"]
    for col in ("pit_lane_s", "pit_stop_s"):
        df[col] = pd.to_numeric(df[col])
    # An out lap means the lap before it was an in lap, also where no stop was published.
    before_out = pd.MultiIndex.from_frame(df.loc[df["pit_out"] == 1, key].assign(lap_number=lambda d: d["lap_number"] - 1))
    df.loc[pd.MultiIndex.from_frame(df[key]).isin(before_out), "pit_in"] = 1
    return df[_COLS]


def extract_all(engine, start_year: int = FIRST_LAP_DATA_YEAR, end_year: int = DEFAULT_END_YEAR) -> int:
    """Load lap data for every car in every race of the given seasons. Returns rows written."""
    os.makedirs(_CACHE_DIR, exist_ok=True)
    start_year = max(start_year, FIRST_LAP_DATA_YEAR)
    with engine.connect() as conn:
        entries = pd.read_sql(text("""
            SELECT ra.year, ra.round, ra.race_date, res.race_id, res.driver_id, res.number, res.laps
            FROM results res JOIN races ra ON res.race_id = ra.race_id
            WHERE ra.year BETWEEN :y1 AND :y2 ORDER BY ra.year, ra.round
        """), conn, params={"y1": start_year, "y2": end_year})

    total = 0
    for year, season in entries.groupby("year"):
        # Not cached: the list of sessions grows through the season.
        sessions = _fetch("sessions", cache=False, year=int(year), session_name="Race")
        sessions = sessions[~sessions["is_cancelled"].fillna(False).astype(bool)]
        by_date = dict(zip(sessions["date_start"].str[:10], sessions["session_key"]))
        for (rnd, race_id, date), cars in season.groupby(["round", "race_id", "race_date"]):
            day = pd.Timestamp(date)  # a night race can fall on the next day in UTC
            session = next((by_date[d] for d in (f"{day:%Y-%m-%d}", f"{day + pd.Timedelta(days=1):%Y-%m-%d}") if d in by_date), None)
            if session is None:
                _log.warning("  %s R%02d: no OpenF1 session on %s.", year, rnd, str(date)[:10])
                continue
            try:
                raw = [_fetch(name, session_key=int(session)) for name in ("laps", "stints", "pit", "race_control")]
                numbers = {int(n): int(d) for n, d in zip(cars["number"], cars["driver_id"])}
                df = _race_laps(int(race_id), numbers, *raw)
                if df.empty:
                    _log.warning("  %s R%02d: no laps published.", year, rnd)
                    continue
                found = cars["driver_id"].map(df.groupby("driver_id").size()).fillna(0)
                missing = int((cars["laps"] - found).clip(lower=0).sum())
                if missing:
                    _log.warning("  %s R%02d: %s of %s laps missing from the source.", year, rnd, missing, int(cars["laps"].sum()))
                issues = validate_dataframe("laps", df)
                if issues:
                    _log.warning("  %s R%02d: schema validation issues: %s", year, rnd, issues)
                with engine.begin() as conn:
                    conn.execute(text("DELETE FROM laps WHERE race_id = :id"), {"id": int(race_id)})
                    df.to_sql("laps", conn, if_exists="append", index=False)
                total += len(df)
                _log.info("  %s R%02d: %s laps, %s cars.", year, rnd, len(df), df["driver_id"].nunique())
            except Exception as exc:
                _log.warning("  %s R%02d skipped, %s: %s", year, rnd, type(exc).__name__, exc)

    _log.info("Lap extraction complete: %s laps.", total)
    return total


def main() -> None:
    setup_logging()
    parser = argparse.ArgumentParser(description="Load OpenF1 lap data into the laps table")
    parser.add_argument("--start-year", type=int, default=FIRST_LAP_DATA_YEAR)
    parser.add_argument("--end-year",   type=int, default=DEFAULT_END_YEAR)
    args = parser.parse_args()
    extract_all(create_engine(_build_connection_string(DB_CONFIG)), args.start_year, args.end_year)


if __name__ == "__main__":
    main()
