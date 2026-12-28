from __future__ import annotations

import os
import sys

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from constants import DEFAULT_START_YEAR, DEFAULT_END_YEAR, DNF_POSITION_ORDER, POINTS_DEDUCTIONS


def _as_round_set(skipped: dict | None) -> set:
    if not skipped:
        return set()
    rounds = set()
    for year, values in skipped.items():
        for r in (values or []):
            try:
                rounds.add((int(year), int(r)))
            except (TypeError, ValueError):
                pass
    return rounds


def run_quality_checks(
    engine: Engine,
    start_year: int = DEFAULT_START_YEAR,
    end_year: int = DEFAULT_END_YEAR,
    skipped_rounds: dict | None = None,
) -> list[dict]:
    """Run every check and return the failures as check | value | expected."""
    years = {"start_year": start_year, "end_year": end_year}
    failures: list[dict] = []

    def fail(name: str, value, expected: str) -> None:
        failures.append({"check": name, "value": str(value), "expected": expected})

    zero_checks = {
        "races_outside_year_range": "SELECT COUNT(*) FROM races WHERE year < :start_year OR year > :end_year",
        "results_position_order_consistency": f"""
            SELECT COUNT(*) FROM results
            WHERE position_order = {DNF_POSITION_ORDER}
              AND position_text NOT IN ('R', 'D', 'W', 'N', 'F', 'E', '')
              AND status <> 'Disqualified'
        """,
    }
    for table, pk in [("drivers", "driver_id"), ("constructors", "constructor_id"),
                      ("circuits", "circuit_id"), ("races", "race_id")]:
        zero_checks[f"{table}_unique"] = f"SELECT COUNT(*) - COUNT(DISTINCT {pk}) FROM {table}"
    for child, fk, parent in [
        ("results",        "race_id",        "races"),
        ("results",        "driver_id",      "drivers"),
        ("results",        "constructor_id", "constructors"),
        ("sprint_results", "race_id",        "races"),
        ("sprint_results", "driver_id",      "drivers"),
        ("qualifying",     "race_id",        "races"),
        ("pit_stops",      "race_id",        "races"),
    ]:
        zero_checks[f"{child}_{fk.removesuffix('_id')}_fk"] = (
            f"SELECT COUNT(*) FROM {child} c LEFT JOIN {parent} p ON c.{fk} = p.{fk} WHERE p.{fk} IS NULL"
        )
    for col in ("points", "laps", "grid", "position_order"):
        zero_checks[f"results_{col}_non_negative"] = f"SELECT COUNT(*) FROM results WHERE {col} < 0"

    lap_checks = {
        "laps_lap_time_bounds": "SELECT COUNT(*) FROM laps WHERE lap_time_s < 60 OR lap_time_s > 300",
        "laps_invalid_compound": "SELECT COUNT(*) FROM laps WHERE compound NOT IN "
                                 "('SOFT','MEDIUM','HARD','INTERMEDIATE','WET','UNKNOWN')",
        "laps_driver_fk": "SELECT COUNT(*) FROM laps WHERE driver_id NOT IN (SELECT driver_id FROM drivers)",
        "laps_race_fk": "SELECT COUNT(*) FROM laps WHERE race_id NOT IN (SELECT race_id FROM races)",
    }

    with engine.connect() as conn:
        def rows(sql: str) -> list:
            params = {k: v for k, v in years.items() if f":{k}" in sql}
            return conn.execute(text(sql), params).fetchall()

        for table in ("results", "drivers", "races"):
            if rows(f"SELECT COUNT(*) FROM {table}")[0][0] == 0:
                fail(f"{table}_non_empty", 0, "> 0")

        if inspect(conn).has_table("laps"):
            zero_checks |= lap_checks
        for name, sql in zero_checks.items():
            value = rows(sql)[0][0]
            if value != 0:
                fail(name, value, "0")

        present = {r[0] for r in rows("SELECT DISTINCT year FROM races WHERE year BETWEEN :start_year AND :end_year")}
        missing = sorted(set(range(start_year, end_year + 1)) - present)
        if missing:
            fail("missing_race_years", ", ".join(map(str, missing)), f"All years {start_year}-{end_year}")

        for table in ("results", "qualifying"):
            skipped = _as_round_set((skipped_rounds or {}).get(table))
            absent = {tuple(r) for r in rows(f"""
                SELECT ra.year, ra.round FROM races ra
                LEFT JOIN {table} t ON t.race_id = ra.race_id
                WHERE t.race_id IS NULL AND ra.year BETWEEN :start_year AND :end_year
            """)} - skipped
            if absent:
                fail(f"races_missing_{table}", len(absent), "0")

        # Points added up from results must equal the official standings at the same round.
        for year, ref, official, summed in rows("""
            SELECT st.year, c.constructor_ref, st.points,
                   (SELECT SUM(s.points) FROM (
                        SELECT race_id, constructor_id, points FROM results
                        UNION ALL
                        SELECT race_id, constructor_id, points FROM sprint_results
                    ) s JOIN races r2 ON r2.race_id = s.race_id
                    WHERE r2.year = st.year AND r2.round <= st.round AND s.constructor_id = st.constructor_id)
            FROM (SELECT cs.constructor_id, cs.points, ra.year, ra.round
                  FROM constructor_standings cs JOIN races ra ON ra.race_id = cs.race_id) st
            JOIN constructors c ON c.constructor_id = st.constructor_id
        """):
            expected = float(official) + POINTS_DEDUCTIONS.get((year, ref), 0.0)
            if abs(float(summed or 0) - expected) > 0.01:
                fail(f"points_reconcile_{year}_{ref}", float(summed or 0), f"{expected:g}")

    return failures
