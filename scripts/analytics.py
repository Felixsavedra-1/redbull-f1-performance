from __future__ import annotations

import logging
import os
import sys

import numpy as np
import pandas as pd
from scipy import stats
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from constants import DNF_CAUSES, DNF_POSITION_ORDER, TEAM_REFS

_log = logging.getLogger(__name__)

PIT_STOP_MIN_MS = 15000
PIT_STOP_MAX_MS = 60000
MIN_RACES = 5
# As in F1's 107% rule: a lap further off than this was not a representative attempt.
MAX_TEAMMATE_GAP_PCT = 7
SLOW_LAP_FACTOR = 1.07
MIN_CLEAN_LAPS = 10
_BOOTSTRAP_DRAWS = 2000
_Z95 = 1.959963984540054


def ref_params(refs: list[str]) -> tuple[str, dict]:
    """Returns (IN-clause placeholders, params dict) for parameterized queries."""
    return ", ".join(f":r{i}" for i in range(len(refs))), {f"r{i}": r for i, r in enumerate(refs)}


def _read(engine: Engine, name: str, sql: str, params: dict, columns: list[str]) -> pd.DataFrame:
    """Query result, or an empty frame with `columns` if the query fails."""
    try:
        with engine.connect() as conn:
            return pd.read_sql(text(sql), conn, params=params)
    except SQLAlchemyError as exc:
        _log.warning("%s: query failed — %s", name, exc)
        return pd.DataFrame(columns=columns)


def median_ci(values, clusters) -> tuple[float, float, float]:
    """Median with a 95% percentile bootstrap interval that resamples whole clusters (races),
    because two stops in one race are not independent. Seeded, so results are reproducible."""
    x = np.asarray(values, dtype=float)
    order = np.argsort(x, kind="stable")
    x = x[order]
    codes, labels = pd.factorize(np.asarray(clusters))
    n = len(labels)
    draws = np.random.default_rng(0).multinomial(n, np.full(n, 1 / n), size=_BOOTSTRAP_DRAWS)
    cum = draws[:, codes[order]].cumsum(axis=1)
    half = cum[:, -1:] / 2
    medians = (x[(cum >= half).argmax(axis=1)] + x[(cum > half).argmax(axis=1)]) / 2
    lo, hi = np.percentile(medians, [2.5, 97.5])
    return float(np.median(x)), float(lo), float(hi)


def wilson_interval(k, n) -> tuple[np.ndarray, np.ndarray]:
    """95% Wilson score interval for k successes in n trials."""
    k, n = np.asarray(k, dtype=float), np.asarray(n, dtype=float)
    p, z2 = k / n, _Z95 ** 2
    centre = (p + z2 / (2 * n)) / (1 + z2 / n)
    half = _Z95 / (1 + z2 / n) * np.sqrt(p * (1 - p) / n + z2 / (4 * n ** 2))
    return np.clip(centre - half, 0, 1), np.clip(centre + half, 0, 1)


def _summarise(df: pd.DataFrame, by: list[str], value: str, min_races: int) -> pd.DataFrame:
    """by... | median | ci_lower | ci_upper | n | n_races for groups seen in enough races."""
    rows = []
    for key, g in df.groupby(by):
        n_races = g["race_id"].nunique()
        if n_races >= min_races:
            rows.append((*key, *median_ci(g[value], g["race_id"]), len(g), n_races))
    return pd.DataFrame(rows, columns=[*by, "median", "ci_lower", "ci_upper", "n", "n_races"])


def _rank_teams(df: pd.DataFrame) -> pd.DataFrame:
    """Adds rank (1 = lowest median) and teams within each year."""
    df = df.sort_values(["year", "median"]).reset_index(drop=True)
    df["rank"] = df.groupby("year")["median"].rank(method="min").astype(int)
    df["teams"] = df.groupby("year")["median"].transform("size")
    return df


def teammate_delta(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
    min_shared_races: int = 5,
) -> pd.DataFrame:
    """
    Position delta for each driver vs their teammate in shared finished races.
    Returns: driver_a | driver_b | mean_delta | ci_lower | ci_upper | n | p_value
    Negative mean_delta = driver_a finishes ahead of driver_b on average.
    DNFs excluded from both sides. A finishing position still mixes pace with strategy and
    luck; teammate_qualifying is the cleaner pace comparison.
    """
    placeholders, params = ref_params(team_refs)
    sql = f"""
    SELECT
        COALESCE(da.forename, '') || ' ' || COALESCE(da.surname, '') AS driver_a,
        COALESCE(db.forename, '') || ' ' || COALESCE(db.surname, '') AS driver_b,
        CAST(ra.position_order AS INTEGER) - CAST(rb.position_order AS INTEGER) AS delta
    FROM results ra
    JOIN results rb
        ON  ra.race_id        = rb.race_id
        AND ra.constructor_id = rb.constructor_id
        AND ra.driver_id      < rb.driver_id
    JOIN constructors c ON ra.constructor_id = c.constructor_id
    JOIN drivers da ON ra.driver_id = da.driver_id
    JOIN drivers db ON rb.driver_id = db.driver_id
    WHERE c.constructor_ref IN ({placeholders})
      AND ra.position_order < {DNF_POSITION_ORDER}
      AND rb.position_order < {DNF_POSITION_ORDER}
    """
    df = _read(engine, "teammate_delta", sql, params, ["driver_a", "driver_b", "delta"])

    rows = []
    for (a, b), g in df.groupby(["driver_a", "driver_b"]):
        d = g["delta"].dropna().values.astype(float)
        n = len(d)
        if n < min_shared_races:
            continue
        mean = d.mean()
        _, p = stats.ttest_1samp(d, 0)
        ci = stats.t.interval(0.95, n - 1, loc=mean, scale=stats.sem(d))
        rows.append(dict(
            driver_a=a, driver_b=b,
            mean_delta=round(mean, 3),
            ci_lower=round(ci[0], 3),
            ci_upper=round(ci[1], 3),
            n=n, p_value=round(p, 6),
        ))

    columns = ["driver_a", "driver_b", "mean_delta", "ci_lower", "ci_upper", "n", "p_value"]
    return pd.DataFrame(rows, columns=columns).sort_values("mean_delta").reset_index(drop=True)


def qualifying_race_ols(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
) -> tuple[dict, pd.DataFrame]:
    """
    OLS regression of grid position on race finish position.
    Returns (stats_dict, scatter_df). DNFs excluded, so this describes classified finishers
    only: an association, not the effect of moving a car up the grid.
    stats_dict: slope | intercept | r2 | p_value | n
    """
    placeholders, params = ref_params(team_refs)
    sql = f"""
    SELECT
        COALESCE(da.forename, '') || ' ' || COALESCE(da.surname, '') AS driver,
        CAST(r.grid          AS INTEGER) AS grid,
        CAST(r.position_order AS INTEGER) AS finish
    FROM results r
    JOIN constructors c ON r.constructor_id = c.constructor_id
    JOIN drivers da ON r.driver_id = da.driver_id
    WHERE c.constructor_ref IN ({placeholders})
      AND r.grid           > 0
      AND r.position_order < {DNF_POSITION_ORDER}
    """
    df = _read(engine, "qualifying_race_ols", sql, params, ["driver", "grid", "finish"])

    if len(df) < 2:
        return {"slope": None, "intercept": None, "r2": None, "p_value": None, "n": 0}, df.head(0)

    slope, intercept, r, p, _ = stats.linregress(df["grid"], df["finish"])
    return dict(slope=slope, intercept=intercept, r2=r ** 2, p_value=p, n=len(df)), df


def pit_lane_times(engine: Engine) -> pd.DataFrame:
    """Every stop by every team, against the median stop of the same race.
    Returns: year | race_id | driver | constructor_ref | team | delta_s
    The source records time in the pit lane (about 20-30 s), which depends mostly on the
    circuit, so stops are only ever compared within a race. Times outside [15 s, 60 s] are
    dropped: red flags, penalties served with the stop, and data errors."""
    sql = f"""
    SELECT ra.year, p.race_id,
           COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver,
           c.constructor_ref, c.constructor_name AS team, p.milliseconds
    FROM pit_stops p
    JOIN races ra       ON p.race_id = ra.race_id
    JOIN results res    ON res.race_id = p.race_id AND res.driver_id = p.driver_id
    JOIN constructors c ON res.constructor_id = c.constructor_id
    JOIN drivers d      ON p.driver_id = d.driver_id
    WHERE p.milliseconds BETWEEN {PIT_STOP_MIN_MS} AND {PIT_STOP_MAX_MS}
    """
    df = _read(engine, "pit_lane_times", sql, {},
               ["year", "race_id", "driver", "constructor_ref", "team", "milliseconds"])
    field = df.groupby("race_id")["milliseconds"].transform("median")
    df["delta_s"] = (df["milliseconds"] - field) / 1000
    return df.drop(columns="milliseconds")


def pit_stop_efficiency(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
    min_races: int = MIN_RACES,
    year: int | None = None,
) -> pd.DataFrame:
    """Median pit lane time against the race's field median, per driver, fastest first.
    Returns: driver | median | ci_lower | ci_upper | n | n_races  (seconds, negative = quicker)"""
    df = pit_lane_times(engine)
    df = df[df["constructor_ref"].isin(team_refs)]
    if year is not None:
        df = df[df["year"] == year]
    return _summarise(df, ["driver"], "delta_s", min_races).sort_values("median").reset_index(drop=True)


def pit_lane_by_team(engine: Engine, min_races: int = MIN_RACES) -> pd.DataFrame:
    """Median pit lane time against the race's field median, every team and season.
    Returns: year | constructor_ref | team | median | ci_lower | ci_upper | n | n_races | rank | teams"""
    return _rank_teams(_summarise(
        pit_lane_times(engine), ["year", "constructor_ref", "team"], "delta_s", min_races))


def _lap_seconds(times: pd.Series) -> pd.Series:
    """'1:23.456' -> 83.456; anything else becomes NaN."""
    parts = times.astype("string").str.extract(r"^(?:(\d+):)?(\d+(?:\.\d+)?)$").astype(float)
    return parts[0].fillna(0) * 60 + parts[1]


def qualifying_laps(engine: Engine) -> pd.DataFrame:
    """Every qualifying entry with q1, q2 and q3 in seconds.
    Returns: year | round | race_id | race_name | driver | constructor_ref | team | q1 | q2 | q3"""
    sql = """
    SELECT ra.year, ra.round, q.race_id, ra.race_name,
           COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver,
           c.constructor_ref, c.constructor_name AS team, q.q1, q.q2, q.q3
    FROM qualifying q
    JOIN races ra       ON q.race_id = ra.race_id
    JOIN constructors c ON q.constructor_id = c.constructor_id
    JOIN drivers d      ON q.driver_id = d.driver_id
    ORDER BY ra.year, ra.round, driver
    """
    df = _read(engine, "qualifying_laps", sql, {}, [
        "year", "round", "race_id", "race_name", "driver", "constructor_ref", "team", "q1", "q2", "q3"])
    for col in ("q1", "q2", "q3"):
        df[col] = _lap_seconds(df[col])
    return df


def qualifying_gap_by_race(engine: Engine) -> pd.DataFrame:
    """Each team's best qualifying lap as a percentage off the fastest lap of that session.
    Returns: year | round | race_id | race_name | constructor_ref | team | gap_pct"""
    df = qualifying_laps(engine)
    df["best"] = df[["q1", "q2", "q3"]].min(axis=1)
    keys = ["year", "round", "race_id", "race_name", "constructor_ref", "team"]
    best = df.dropna(subset=["best"]).groupby(keys, as_index=False)["best"].min()
    best["gap_pct"] = 100 * (best["best"] / best.groupby("race_id")["best"].transform("min") - 1)
    return best.drop(columns="best")


def qualifying_gap(engine: Engine, min_races: int = MIN_RACES) -> pd.DataFrame:
    """Median qualifying gap to the fastest car, every team and season.
    Returns: year | constructor_ref | team | median | ci_lower | ci_upper | n | n_races | rank | teams"""
    return _rank_teams(_summarise(
        qualifying_gap_by_race(engine), ["year", "constructor_ref", "team"], "gap_pct", min_races))


def teammate_qualifying_by_race(engine: Engine, team_refs: list[str] = TEAM_REFS) -> pd.DataFrame:
    """Lap-time gap between team-mates in the last qualifying session where both set a
    representative time (within MAX_TEAMMATE_GAP_PCT of each other).
    Returns: year | round | race_id | race_name | driver | teammate | gap_pct
    Each season's reference driver (most sessions, then quickest) is the teammate, so a
    positive gap_pct means driver was slower than the reference."""
    df = qualifying_laps(engine)
    df = df[df["constructor_ref"].isin(team_refs)]
    race = ["year", "round", "race_id", "race_name"]
    pairs = df.merge(df, on=[*race, "constructor_ref"], suffixes=("", "_ref"))
    pairs = pairs[pairs["driver"] != pairs["driver_ref"]]
    pairs["gap_pct"] = np.nan
    for q in ("q3", "q2", "q1"):
        fast, slow = pairs[[q, f"{q}_ref"]].min(axis=1), pairs[[q, f"{q}_ref"]].max(axis=1)
        gap = 100 * (pairs[q] / pairs[f"{q}_ref"] - 1)
        pairs["gap_pct"] = pairs["gap_pct"].fillna(gap.where(slow <= fast * (1 + MAX_TEAMMATE_GAP_PCT / 100)))
    pairs = pairs.dropna(subset=["gap_pct"])

    seasons = (pairs.groupby(["year", "driver_ref"])["gap_pct"].agg(["size", "median"]).reset_index()
               .sort_values(["year", "size", "median"], ascending=[True, False, False]))
    reference = seasons.drop_duplicates("year").set_index("year")["driver_ref"]
    pairs = pairs[pairs["driver_ref"] == pairs["year"].map(reference)]
    return (pairs.rename(columns={"driver_ref": "teammate"})[[*race, "driver", "teammate", "gap_pct"]]
            .sort_values(["year", "round"]).reset_index(drop=True))


def teammate_qualifying(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
    min_races: int = MIN_RACES,
    year: int | None = None,
) -> pd.DataFrame:
    """Median qualifying gap for each pair of team-mates, quicker driver as the reference.
    Returns: driver | teammate | median | ci_lower | ci_upper | n | n_races  (%, positive = driver slower)"""
    df = teammate_qualifying_by_race(engine, team_refs)
    if year is not None:
        df = df[df["year"] == year]
    # A pair can have a different reference in different seasons, so fix one order per pair.
    swap = df["driver"] > df["teammate"]
    df.loc[swap, ["driver", "teammate"]] = df.loc[swap, ["teammate", "driver"]].to_numpy()
    df.loc[swap, "gap_pct"] = 100 * (1 / (1 + df.loc[swap, "gap_pct"] / 100) - 1)
    out = _summarise(df, ["driver", "teammate"], "gap_pct", min_races)
    flip = out["median"] < 0
    out.loc[flip, ["driver", "teammate"]] = out.loc[flip, ["teammate", "driver"]].to_numpy()
    out.loc[flip, ["median", "ci_lower", "ci_upper"]] = -out.loc[flip, ["median", "ci_upper", "ci_lower"]].to_numpy()
    return out.sort_values("median", ascending=False).reset_index(drop=True)


def points_by_team(engine: Engine) -> pd.DataFrame:
    """Race + sprint points for every team and round, with the running season total.
    Returns: year | round | race_name | constructor_ref | team | race_points | points
    Points come from results, so a deduction (constants.POINTS_DEDUCTIONS) is not in them."""
    sql = """
    SELECT ra.year, ra.round, ra.race_name, c.constructor_ref, c.constructor_name AS team,
           SUM(s.points) AS race_points
    FROM (
        SELECT race_id, constructor_id, points FROM results
        UNION ALL
        SELECT race_id, constructor_id, points FROM sprint_results
    ) s
    JOIN races ra       ON s.race_id = ra.race_id
    JOIN constructors c ON s.constructor_id = c.constructor_id
    GROUP BY ra.year, ra.round, ra.race_name, c.constructor_ref, c.constructor_name
    ORDER BY ra.year, ra.round
    """
    df = _read(engine, "points_by_team", sql, {},
               ["year", "round", "race_name", "constructor_ref", "team", "race_points"])
    df["race_points"] = df["race_points"].astype(float)
    df["points"] = df.groupby(["year", "constructor_ref"])["race_points"].cumsum()
    return df


def round_by_round(engine: Engine, team_refs: list[str] = TEAM_REFS) -> pd.DataFrame:
    """One row per team entry per Grand Prix, all seasons.
    Returns: year | round | race_name | driver | grid | position | position_text | fl_rank
             | race_points | points
    race_points = Grand Prix + same-weekend sprint points; points = cumulative within the season."""
    placeholders, params = ref_params(team_refs)
    sql = f"""
    SELECT
        ra.year, ra.round, ra.race_name,
        COALESCE(da.forename,'') || ' ' || COALESCE(da.surname,'') AS driver,
        CAST(res.grid AS INTEGER) AS grid,
        CAST(res.position_order AS INTEGER) AS position,
        res.position_text,
        res.fastest_lap_rank AS fl_rank,
        COALESCE(res.points, 0) + COALESCE(sp.points, 0) AS race_points
    FROM results res
    JOIN constructors c ON res.constructor_id = c.constructor_id
    JOIN drivers da     ON res.driver_id       = da.driver_id
    JOIN races ra       ON res.race_id         = ra.race_id
    LEFT JOIN (
        SELECT race_id, driver_id, SUM(points) AS points
        FROM sprint_results GROUP BY race_id, driver_id
    ) sp ON sp.race_id = res.race_id AND sp.driver_id = res.driver_id
    WHERE c.constructor_ref IN ({placeholders})
    ORDER BY ra.year, ra.round
    """
    with engine.connect() as conn:
        df = pd.read_sql(text(sql), conn, params=params)
    df["race_points"] = df["race_points"].astype(float)
    df["points"] = df.groupby(["driver", "year"])["race_points"].cumsum()
    return df


def championship_trajectory(engine: Engine, team_refs: list[str] = TEAM_REFS) -> pd.DataFrame:
    """Cumulative points per driver per round, all seasons. driver_standings holds only each
    season's final round, so this is built from results.
    Returns: year | round | driver | points | position (finishing position)"""
    columns = ["year", "round", "driver", "points", "position"]
    try:
        return round_by_round(engine, team_refs)[columns]
    except SQLAlchemyError as exc:
        _log.warning("championship_trajectory: query failed — %s", exc)
        return pd.DataFrame(columns=columns)


def _dnf_cause(status: str) -> str:
    return next((cause for cause, names in DNF_CAUSES.items() if status in names), "unrecorded")


def _dnf_rates(engine: Engine, year: int | None) -> pd.DataFrame:
    """One row per start with a 0/1 dnf flag and one 0/1 column per cause. Cars that were
    withdrawn before the start (position_text 'W') never raced, so they are not starts."""
    sql = f"""
    SELECT ra.year, c.constructor_ref, c.constructor_name AS team,
           COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver, r.status,
           CASE WHEN r.position_order = {DNF_POSITION_ORDER} THEN 1 ELSE 0 END AS dnfs
    FROM results r
    JOIN drivers d      ON r.driver_id = d.driver_id
    JOIN constructors c ON r.constructor_id = c.constructor_id
    JOIN races ra       ON r.race_id = ra.race_id
    WHERE COALESCE(r.position_text, '') <> 'W'
    """
    df = _read(engine, "dnf_rates", sql, {}, ["year", "constructor_ref", "team", "driver", "status", "dnfs"])
    if year is not None:
        df = df[df["year"] == year]
    cause = df["status"].fillna("").map(_dnf_cause)
    for name in (*DNF_CAUSES, "unrecorded"):
        df[name] = ((cause == name) & (df["dnfs"] == 1)).astype(int)
    return df


def _dnf_summary(starts: pd.DataFrame, by: list[str], min_races: int) -> pd.DataFrame:
    counts = ["dnfs", *DNF_CAUSES, "unrecorded"]
    grouped = starts.groupby(by)
    df = grouped[counts].sum()
    df.insert(0, "races", grouped.size())
    df = df[df["races"] >= min_races].reset_index()
    df["rate"] = df["dnfs"] / df["races"]
    df["ci_lower"], df["ci_upper"] = wilson_interval(df["dnfs"], df["races"])
    return df.sort_values("rate", ascending=False).reset_index(drop=True)


def dnf_rate_model(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
    min_races: int = 10,
    year: int | None = None,
) -> pd.DataFrame:
    """Share of starts not finished per driver, by cause, with a 95% Wilson interval.
    Returns: driver | races | dnfs | crash | mechanical | other | unrecorded | rate | ci_lower | ci_upper"""
    starts = _dnf_rates(engine, year)
    return _dnf_summary(starts[starts["constructor_ref"].isin(team_refs)], ["driver"], min_races)


def dnf_by_team(engine: Engine, min_races: int = 10, year: int | None = None) -> pd.DataFrame:
    """dnf_rate_model for every team; races counts car starts, so two per Grand Prix."""
    return _dnf_summary(_dnf_rates(engine, year), ["constructor_ref", "team"], min_races)


def clean_laps(engine: Engine) -> pd.DataFrame:
    """Every car's representative dry laps: green flag, slick tyres, no pit entry or exit, not the
    opening lap, and within 107% of the race's quickest.
    Returns: year | round | race_id | race_name | driver | constructor_ref | team | lap_number |
             compound | tyre_life | lap_time_s"""
    sql = """
    SELECT ra.year, ra.round, l.race_id, ra.race_name,
           COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver,
           c.constructor_ref, c.constructor_name AS team,
           l.lap_number, l.compound, l.tyre_life, l.lap_time_s
    FROM laps l
    JOIN races ra       ON l.race_id = ra.race_id
    JOIN results res    ON res.race_id = l.race_id AND res.driver_id = l.driver_id
    JOIN constructors c ON res.constructor_id = c.constructor_id
    JOIN drivers d      ON l.driver_id = d.driver_id
    WHERE l.compound IN ('SOFT', 'MEDIUM', 'HARD')
      AND l.track_status = '1' AND l.pit_in = 0 AND l.pit_out = 0
      AND l.lap_number > 1 AND l.lap_time_s IS NOT NULL AND l.tyre_life IS NOT NULL
    ORDER BY l.race_id, driver, l.lap_number
    """
    df = _read(engine, "clean_laps", sql, {}, [
        "year", "round", "race_id", "race_name", "driver", "constructor_ref", "team",
        "lap_number", "compound", "tyre_life", "lap_time_s"])
    return df[df["lap_time_s"] <= df.groupby("race_id")["lap_time_s"].transform("min") * SLOW_LAP_FACTOR]


def _fit_race(race: pd.DataFrame, team_wear: bool) -> tuple[pd.Series, pd.Series] | None:
    """Least squares over every car in one race: lap time = driver + compound + tyre age within
    compound + lap number (fuel burn-off and track evolution). team_wear adds each team's own
    tyre-age slope. Returns (seconds per driver, coefficients), or None if they cannot be separated."""
    # A few stray laps on another tyre cannot show how it wears, and would block the whole fit.
    race = race[race.groupby("compound")["lap_number"].transform("size") >= MIN_CLEAN_LAPS]
    compounds = sorted(race["compound"].unique())
    on = {c: (race["compound"] == c).astype(float) for c in compounds}
    x = pd.DataFrame({"lap": race["lap_number"].astype(float)})
    for c in compounds:
        x[f"age_{c}"] = on[c] * race["tyre_life"]
    for c in compounds[1:]:
        x[f"on_{c}"] = on[c]
    if team_wear:
        for ref in sorted(race["constructor_ref"].unique())[1:]:
            x[f"wear_{ref}"] = (race["constructor_ref"] == ref) * race["tyre_life"].astype(float)
    y, driver = race["lap_time_s"], race["driver"]
    within = x - x.groupby(driver).transform("mean")
    beta, _, rank, _ = np.linalg.lstsq(
        within.to_numpy(), (y - y.groupby(driver).transform("mean")).to_numpy(), rcond=None)
    if rank < x.shape[1]:
        return None
    coef = pd.Series(beta, index=x.columns)
    return (y - (x - x.mean()) @ coef).groupby(driver).mean(), coef


def race_pace(laps: pd.DataFrame, min_laps: int = MIN_CLEAN_LAPS) -> pd.DataFrame:
    """Each car's race pace with tyres and fuel evened out, from clean_laps().
    Returns: year | round | race_id | race_name | driver | constructor_ref | team | pace_s"""
    keys = ["year", "round", "race_id", "race_name", "driver", "constructor_ref", "team"]
    laps = laps[laps.groupby(["race_id", "driver"])["lap_number"].transform("size") >= min_laps]
    out = []
    for race_id, race in laps.groupby("race_id"):
        fit = _fit_race(race, team_wear=False)
        if fit is None:
            _log.info("race_pace: race %s skipped, tyres and fuel cannot be separated", race_id)
            continue
        cars = race[keys].drop_duplicates()
        out.append(cars.assign(pace_s=cars["driver"].map(fit[0])))
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame(columns=[*keys, "pace_s"])


def race_pace_by_race(pace: pd.DataFrame) -> pd.DataFrame:
    """Each team's quicker car as a percentage off the quickest car of that race.
    Returns: year | round | race_id | race_name | constructor_ref | team | gap_pct"""
    keys = ["year", "round", "race_id", "race_name", "constructor_ref", "team"]
    best = pace.groupby(keys, as_index=False)["pace_s"].min()
    best["gap_pct"] = 100 * (best["pace_s"] / best.groupby("race_id")["pace_s"].transform("min") - 1).astype(float)
    return best.drop(columns="pace_s")


def race_pace_gap(pace: pd.DataFrame, min_races: int = MIN_RACES) -> pd.DataFrame:
    """Median race pace gap to the quickest car, every team and season (columns as qualifying_gap)."""
    return _rank_teams(_summarise(
        race_pace_by_race(pace), ["year", "constructor_ref", "team"], "gap_pct", min_races))


def teammate_race_pace(
    pace: pd.DataFrame, team_refs: list[str] = TEAM_REFS, min_races: int = MIN_RACES,
) -> pd.DataFrame:
    """Median race pace gap for each pair of team-mates (columns as teammate_qualifying)."""
    df = pace[pace["constructor_ref"].isin(team_refs)]
    pairs = df.merge(df, on=["race_id", "constructor_ref"], suffixes=("", "_ref"))
    pairs = pairs[pairs["driver"] != pairs["driver_ref"]]
    pairs["gap_pct"] = 100 * (pairs["pace_s"] / pairs["pace_s_ref"] - 1).astype(float)
    out = _summarise(pairs.rename(columns={"driver_ref": "teammate"}), ["driver", "teammate"], "gap_pct", min_races)
    out = out[(out["median"] > 0) | ((out["median"] == 0) & (out["driver"] > out["teammate"]))]
    return out.sort_values("median").reset_index(drop=True)


def tyre_wear_by_team(laps: pd.DataFrame, min_races: int = MIN_RACES) -> pd.DataFrame:
    """Extra seconds a team loses per lap of tyre age against the average team in the same race.
    Returns: year | constructor_ref | team | median | ci_lower | ci_upper | n | n_races | rank | teams"""
    teams = ["race_id", "year", "constructor_ref", "team"]
    laps = laps[laps.groupby(["race_id", "constructor_ref"])["lap_number"].transform("size") >= MIN_CLEAN_LAPS]
    out = []
    for _, race in laps.groupby("race_id"):
        fit = _fit_race(race, team_wear=True)
        if fit is None:
            continue
        rows = race[teams].drop_duplicates()
        slope = ("wear_" + rows["constructor_ref"]).map(fit[1]).fillna(0.0)  # the first team is the baseline
        out.append(rows.assign(wear=slope - slope.mean()))
    if not out:
        return _rank_teams(_summarise(pd.DataFrame(columns=[*teams, "wear"]), teams[1:], "wear", min_races))
    return _rank_teams(_summarise(pd.concat(out), teams[1:], "wear", min_races))


def stationary_stops(engine: Engine, min_races: int = MIN_RACES) -> pd.DataFrame:
    """Median time a car stands still in its pit box, every team and season.
    Returns: year | constructor_ref | team | median | ci_lower | ci_upper | n | n_races | rank | teams"""
    sql = f"""
    SELECT ra.year, l.race_id, c.constructor_ref, c.constructor_name AS team, l.pit_stop_s
    FROM laps l
    JOIN races ra       ON l.race_id = ra.race_id
    JOIN results res    ON res.race_id = l.race_id AND res.driver_id = l.driver_id
    JOIN constructors c ON res.constructor_id = c.constructor_id
    WHERE l.pit_stop_s > 0 AND l.pit_lane_s BETWEEN {PIT_STOP_MIN_MS / 1000} AND {PIT_STOP_MAX_MS / 1000}
    """
    df = _read(engine, "stationary_stops", sql, {}, ["year", "race_id", "constructor_ref", "team", "pit_stop_s"])
    return _rank_teams(_summarise(df, ["year", "constructor_ref", "team"], "pit_stop_s", min_races))


def pit_strategy(
    engine: Engine,
    team_refs: list[str] = TEAM_REFS,
    year: int | None = None,
) -> pd.DataFrame:
    """
    Stint structure for the most recent race with lap data.
    Returns: race_name | year | driver | stint | compound | start_lap | end_lap | stint_laps | finish_pos
    Sorted by finish position then stint number.
    """
    placeholders, params = ref_params(team_refs)
    params["year"] = year
    sql = f"""
    WITH team_cons AS (
        SELECT constructor_id FROM constructors
        WHERE constructor_ref IN ({placeholders})
    ),
    latest_race AS (
        SELECT l.race_id
        FROM laps l
        JOIN results res ON l.race_id   = res.race_id
                       AND l.driver_id = res.driver_id
        JOIN races ra ON l.race_id = ra.race_id
        WHERE res.constructor_id IN (SELECT constructor_id FROM team_cons)
          AND (:year IS NULL OR ra.year = :year)
        ORDER BY l.race_id DESC
        LIMIT 1
    )
    SELECT
        ra.race_name,
        ra.year,
        COALESCE(d.forename,'') || ' ' || COALESCE(d.surname,'') AS driver,
        l.stint,
        UPPER(l.compound) AS compound,
        MIN(l.lap_number) AS start_lap,
        MAX(l.lap_number) AS end_lap,
        COUNT(*)           AS stint_laps,
        COALESCE(res.position_order, 99) AS finish_pos
    FROM laps l
    JOIN latest_race  lr  ON l.race_id         = lr.race_id
    JOIN races        ra  ON l.race_id         = ra.race_id
    JOIN results      res ON l.race_id         = res.race_id
                         AND l.driver_id       = res.driver_id
    JOIN drivers      d   ON l.driver_id        = d.driver_id
    WHERE res.constructor_id IN (SELECT constructor_id FROM team_cons)
      AND l.compound IS NOT NULL
      AND l.compound NOT IN ('UNKNOWN', '')
    GROUP BY ra.race_name, ra.year, l.driver_id, d.forename, d.surname,
             l.stint, l.compound, res.position_order
    ORDER BY finish_pos, l.stint
    """
    return _read(engine, "pit_strategy", sql, params, [
        "race_name", "year", "driver", "stint", "compound",
        "start_lap", "end_lap", "stint_laps", "finish_pos",
    ])
