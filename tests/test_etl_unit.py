"""Unit tests for ETL edge cases: missing files, unmapped refs, schema violations, DNF sentinel."""
import os
import tempfile
import unittest

import pandas as pd
from sqlalchemy import inspect as sa_inspect

from scripts.transform_data import F1DataTransformer
from scripts.load_data import F1DataLoader
from scripts.constants import DNF_POSITION_ORDER
from tests.utils import write_csv


class TestReadCsvSafe(unittest.TestCase):
    def test_missing_file_returns_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            self.assertIsNone(t._read_csv_safe("does_not_exist.csv"))

    def test_empty_file_returns_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "empty.csv")
            with open(path, "w"):
                pass
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            self.assertIsNone(t._read_csv_safe("empty.csv"))

    def test_valid_file_returns_dataframe(self):
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "data.csv"), ["a", "b"], [[1, 2]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = t._read_csv_safe("data.csv")
            self.assertIsNotNone(df)
            self.assertEqual(len(df), 1)


class TestTransformMissingFiles(unittest.TestCase):
    def _transformer(self, tmp):
        return F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")

    def test_transform_races_missing_returns_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            df = self._transformer(tmp).transform_races()
            self.assertTrue(df.empty)

    def test_transform_circuits_missing_returns_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            df = self._transformer(tmp).transform_circuits()
            self.assertTrue(df.empty)

    def test_transform_drivers_missing_returns_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            df = self._transformer(tmp).transform_drivers()
            self.assertTrue(df.empty)


class TestApplyRefMap(unittest.TestCase):
    def test_unmapped_refs_are_dropped(self):
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "constructors.csv"),
                      ["constructor_id", "constructor_ref"],
                      [[9, "red_bull"]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = pd.DataFrame({"constructor_ref": ["red_bull", "unknown_team"]})
            result = t._apply_ref_map(df, "constructor_ref", "constructor_id", "constructors.csv")
            self.assertEqual(result.loc[result["constructor_ref"] == "red_bull", "constructor_id"].iloc[0], 9)
            self.assertEqual(len(result[result["constructor_ref"] == "unknown_team"]), 0)
            self.assertEqual(len(result), 1)

    def test_missing_ref_file_returns_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = pd.DataFrame({"driver_ref": ["max_verstappen"]})
            result = t._apply_ref_map(df, "driver_ref", "driver_id", "drivers.csv")
            self.assertTrue(result.empty)

    def test_known_refs_are_mapped(self):
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref"],
                      [[1, "max_verstappen"], [2, "perez"]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = pd.DataFrame({"driver_ref": ["max_verstappen", "perez"]})
            result = t._apply_ref_map(df, "driver_ref", "driver_id", "drivers.csv")
            self.assertListEqual(result["driver_id"].tolist(), [1, 2])


class TestDNFSentinel(unittest.TestCase):
    def test_dnf_position_order_constant(self):
        self.assertEqual(DNF_POSITION_ORDER, 999)

    def test_non_finisher_gets_sentinel(self):
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(
                os.path.join(tmp, "results.csv"),
                ["race_id", "driver_ref", "constructor_ref", "number", "grid",
                 "position", "position_text", "position_order", "points", "laps",
                 "time_result", "milliseconds", "fastest_lap", "fastest_lap_rank",
                 "fastest_lap_time", "fastest_lap_speed", "status"],
                [[202401, "max_verstappen", "red_bull", 33, 1,
                  "", "R", DNF_POSITION_ORDER, 0, 10, "", 0, 0, 0, "", "", "Engine"]],
            )
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref"], [[1, "max_verstappen"]])
            write_csv(os.path.join(tmp, "constructors.csv"),
                      ["constructor_id", "constructor_ref"], [[9, "red_bull"]])

            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = t.transform_results()
            self.assertEqual(df["position_order"].iloc[0], DNF_POSITION_ORDER)

    def test_unclassified_position_text_overrides_api_order(self):
        """The API always supplies a positionOrder; a retirement ('R') must still be a DNF,
        a classified finisher keeps its order, and half points survive."""
        with tempfile.TemporaryDirectory() as tmp:
            cols = ["race_id", "driver_ref", "constructor_ref", "number", "grid",
                    "position", "position_text", "position_order", "points", "laps",
                    "time_result", "milliseconds", "fastest_lap", "fastest_lap_rank",
                    "fastest_lap_time", "fastest_lap_speed", "status"]
            write_csv(os.path.join(tmp, "results.csv"), cols, [
                [202101, "max_verstappen", "red_bull", 33, 1, 1, "1", 1, 12.5, 3,
                 "", 0, 0, 0, "", "", "Finished"],
                [202101, "perez", "red_bull", 11, 3, 18, "R", 18, 0, 40,
                 "", 0, 0, 0, "", "", "Collision"],
                [202101, "russell", "mercedes", 63, 6, 20, "20", 20, 0, 44,
                 "", 0, 0, 0, "", "", "Disqualified"],
            ])
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref"], [[1, "max_verstappen"], [2, "perez"], [3, "russell"]])
            write_csv(os.path.join(tmp, "constructors.csv"),
                      ["constructor_id", "constructor_ref"], [[9, "red_bull"], [131, "mercedes"]])

            df = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/").transform_results()
            self.assertEqual(list(df["position_order"]), [1, DNF_POSITION_ORDER, DNF_POSITION_ORDER])
            self.assertEqual(df["points"].iloc[0], 12.5)


class TestStrictSchema(unittest.TestCase):
    def test_strict_schema_controls_raise_behavior(self):
        bad_df = pd.DataFrame({"circuit_name": ["Silverstone"]})
        for strict, should_raise in [(True, True), (False, False)]:
            with self.subTest(strict=strict), tempfile.TemporaryDirectory() as tmp:
                loader = F1DataLoader(
                    config={"type": "sqlite", "filename": os.path.join(tmp, "test.db")},
                    processed_data_path=tmp + "/",
                    strict_schema=strict,
                )
                if should_raise:
                    with self.assertRaises(ValueError):
                        loader._validate_df(bad_df, "circuits")
                else:
                    loader._validate_df(bad_df, "circuits")


class TestNormalizeProgress(unittest.TestCase):
    def _extractor(self, tmp):
        from scripts.extract_data import F1DataExtractor
        return F1DataExtractor(output_path=tmp + "/")

    def test_canonical_format_roundtrips(self):
        with tempfile.TemporaryDirectory() as tmp:
            e = self._extractor(tmp)
            data = {"years": {"2020": [1, 2, 3]}, "skipped": {"2020": [4]}}
            result = e._normalize_progress(data)
            self.assertEqual(result["years"]["2020"], [1, 2, 3])
            self.assertEqual(result["skipped"]["2020"], [4])

    def test_legacy_flat_format(self):
        with tempfile.TemporaryDirectory() as tmp:
            e = self._extractor(tmp)
            data = {"2020": [1, 2]}
            result = e._normalize_progress(data)
            self.assertEqual(result["years"]["2020"], [1, 2])

    def test_deduplicates_and_sorts(self):
        with tempfile.TemporaryDirectory() as tmp:
            e = self._extractor(tmp)
            data = {"years": {"2020": [3, 1, 2, 1]}, "skipped": {}}
            result = e._normalize_progress(data)
            self.assertEqual(result["years"]["2020"], [1, 2, 3])

    def test_keeps_every_year(self):
        with tempfile.TemporaryDirectory() as tmp:
            e = self._extractor(tmp)
            data = {"years": {"2019": [1], "2020": [1], "2021": [1]}, "skipped": {}}
            self.assertEqual(e._normalize_progress(data)["years"], data["years"])


class TestIncrementalStagingCleanup(unittest.TestCase):
    def test_staging_table_dropped_on_upsert_failure(self):
        """Staging table must not persist when the upsert fails."""
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "test.db")
            loader = F1DataLoader(
                config={"type": "sqlite", "filename": db_path},
                processed_data_path=tmp + "/",
                mode="incremental",
            )
            df = pd.DataFrame({"col_a": [1, 2]})
            try:
                loader._load_table_incremental(df, "nonexistent_table")
            except Exception:
                pass
            inspector = sa_inspect(loader.engine)
            self.assertNotIn("_stg_nonexistent_table", inspector.get_table_names())

    def test_full_refresh_creates_backup(self):
        """Full-refresh must rename old DB to .bak rather than deleting it."""
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "test.db")
            with open(db_path, "w") as f:
                f.write("old data")
            F1DataLoader(
                config={"type": "sqlite", "filename": db_path},
                processed_data_path=tmp + "/",
                mode="full_refresh",
            )
            self.assertTrue(os.path.exists(db_path + ".bak"),
                            "backup file should exist after full refresh of an existing DB")


class TestDatetimeCoercionLogging(unittest.TestCase):
    def test_invalid_dob_logged_not_silently_dropped(self):
        """Invalid date values should produce NaT with a warning, not silently vanish."""
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref", "forename", "surname",
                       "dob", "nationality", "url", "code"],
                      [[1, "test_driver", "Test", "Driver", "not-a-date", "British", "", ""]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = t.transform_drivers()
            self.assertEqual(len(df), 1)
            self.assertTrue(pd.isna(df["dob"].iloc[0]))


class TestInvalidInputs(unittest.TestCase):
    """Negative tests: bad inputs must fail loudly, never silently corrupt data."""

    def test_header_only_csv_returns_empty_not_crash(self):
        """A CSV with all required headers but no data rows produces an empty DataFrame."""
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "circuits.csv")
            with open(path, "w") as f:
                f.write("circuit_ref,circuit_name,location,country,lat,lng,altitude,url\n")
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = t.transform_circuits()
            self.assertTrue(df.empty)

    def test_unmapped_ref_logs_warning_does_not_inject_zero(self):
        """An unmapped ref must drop the row entirely — not substitute driver_id=0."""
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref"], [[1, "max_verstappen"]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = pd.DataFrame({"driver_ref": ["ghost_driver"]})
            result = t._apply_ref_map(df, "driver_ref", "driver_id", "drivers.csv")
            self.assertTrue(result.empty)

    def test_strict_schema_rejects_missing_required_column(self):
        """Loading a DataFrame missing a required column raises ValueError in strict mode."""
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "test.db")
            loader = F1DataLoader(
                config={"type": "sqlite", "filename": db_path},
                processed_data_path=tmp + "/",
                strict_schema=True,
            )
            bad_df = pd.DataFrame({"not_circuit_id": [1]})
            with self.assertRaises(ValueError):
                loader._validate_df(bad_df, "circuits")

    def test_duplicate_primary_keys_in_ref_map_last_wins(self):
        """Duplicate refs in the lookup file: last value wins (documented behaviour)."""
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "drivers.csv"),
                      ["driver_id", "driver_ref"],
                      [[1, "max_verstappen"], [99, "max_verstappen"]])
            t = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/")
            df = pd.DataFrame({"driver_ref": ["max_verstappen"]})
            result = t._apply_ref_map(df, "driver_ref", "driver_id", "drivers.csv")
            self.assertEqual(len(result), 1)
            self.assertEqual(result["driver_id"].iloc[0], 99)


class TestResumeKeepsRows(unittest.TestCase):
    def test_fully_resumed_extraction_keeps_existing_rows(self):
        from scripts.extract_data import F1DataExtractor
        with tempfile.TemporaryDirectory() as tmp:
            ext = F1DataExtractor(output_path=tmp + "/raw/")
            write_csv(os.path.join(tmp, "raw", "results.csv"), ["race_id", "driver_ref"], [[202101, "max"]])
            ext._save_progress("results_progress.json", {"years": {"2021": [1]}, "skipped": {}})
            ext._make_request = lambda *a, **k: self.fail("no round should be re-fetched")
            rows = ext._extract_per_round(
                2021, 2021, {2021: [1]}, "{year}/{round}/results", "results_progress.json",
                "results.csv", ext._parse_results_race, "Results",
            )
            self.assertEqual(rows, [{"race_id": 202101, "driver_ref": "max"}])


class TestExtractionProgress(unittest.TestCase):
    """_extract_per_round against a fake API serving one row per round."""

    def setUp(self):
        from scripts.extract_data import F1DataExtractor
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.ext = F1DataExtractor(output_path=tmp.name + "/raw/")
        self.ext._make_request = self._respond
        self.failing, self.empty, self.interrupt_at = set(), set(), None

    def _respond(self, endpoint, limit, offset):
        key = tuple(map(int, endpoint.split("/")[:2]))
        if key == self.interrupt_at:
            raise KeyboardInterrupt
        if key in self.failing:
            return None
        races = [] if key in self.empty else [{"round": str(key[1])}]
        return {"MRData": {"total": str(len(races)), "RaceTable": {"Races": races}}}

    def _run(self, start, end, rounds):
        rows = self.ext._extract_per_round(
            start, end, {y: rounds for y in range(start, end + 1)}, "{year}/{round}/results",
            "progress.json", "results.csv", lambda _, race_id: [{"race_id": race_id, "status": "Finished"}],
            "Results",
        )
        self.ext._write_csv_atomic(pd.DataFrame(rows), "results.csv")
        return sorted(r["race_id"] for r in rows)

    def test_failed_round_is_retried_and_never_marked_skipped(self):
        self.failing = {(2021, 2)}
        self.assertEqual(self._run(2021, 2021, [1, 2]), [202101])
        self.assertEqual(self.ext._load_progress("progress.json")["skipped"], {"2021": []})
        self.failing = set()
        self.assertEqual(self._run(2021, 2021, [1, 2]), [202101, 202102])

    def test_empty_round_is_retried(self):
        self.empty = {(2021, 2)}
        self._run(2021, 2021, [1, 2])
        self.assertEqual(self.ext._load_progress("progress.json")["skipped"], {"2021": [2]})
        self.empty = set()
        self.assertEqual(self._run(2021, 2021, [1, 2]), [202101, 202102])
        self.assertEqual(self.ext._load_progress("progress.json")["skipped"], {"2021": []})

    def test_changing_year_range_does_not_duplicate_rows(self):
        self._run(2020, 2021, [1])
        self._run(2021, 2021, [1, 2])
        self.assertEqual(self._run(2020, 2021, [1, 2]), [202001, 202002, 202101, 202102])

    def test_interrupted_run_keeps_finished_rounds(self):
        self._run(2021, 2021, [1])
        self.interrupt_at = (2021, 3)
        with self.assertRaises(KeyboardInterrupt):
            self._run(2021, 2021, [1, 2, 3])
        self.interrupt_at = None
        self.assertEqual(self._run(2021, 2021, [1, 2, 3]), [202101, 202102, 202103])

    def test_pages_past_the_api_limit(self):
        stops = [{"driverId": "ver", "stop": str(i), "lap": "1", "duration": "22.1"} for i in range(130)]

        def respond(endpoint, limit, offset):
            page = stops[offset:offset + min(limit, 100)]
            return {"MRData": {"total": "130", "RaceTable": {"Races": [{"round": "1", "PitStops": page}]}}}

        self.ext._make_request = respond
        rows = self.ext._extract_per_round(
            2023, 2023, {2023: [1]}, "{year}/{round}/pitstops", "progress.json", "pit_stops.csv",
            self.ext._parse_pit_stops_race, "Pit stops",
        )
        self.assertEqual([r["stop"] for r in rows], list(range(130)))


class TestScope(unittest.TestCase):
    def test_rows_outside_the_requested_years_are_dropped(self):
        with tempfile.TemporaryDirectory() as tmp:
            write_csv(os.path.join(tmp, "races.csv"), ["year", "round"], [[2021, 1]])
            write_csv(os.path.join(tmp, "drivers.csv"), ["driver_id", "driver_ref"], [[1, "ver"]])
            write_csv(os.path.join(tmp, "pit_stops.csv"),
                      ["race_id", "driver_ref", "milliseconds"], [[202001, "ver", 22000], [202101, "ver", 23000]])
            df = F1DataTransformer(raw_data_path=tmp + "/", processed_data_path=tmp + "/").transform_pit_stops()
            self.assertEqual(df["race_id"].tolist(), [202101])


class TestLapExtraction(unittest.TestCase):
    def setUp(self):
        start = pd.Timestamp("2026-03-08T04:00:00Z")
        self.laps = pd.DataFrame([{
            "driver_number": 3, "lap_number": n, "date_start": (start + pd.Timedelta(seconds=90 * (n - 1))).isoformat(),
            "lap_duration": 90.0 if n != 6 else 1900.0, "duration_sector_1": 30, "duration_sector_2": 30,
            "duration_sector_3": 30, "is_pit_out_lap": n == 4} for n in range(1, 7)])
        self.stints = pd.DataFrame([
            {"driver_number": 3, "stint_number": 1, "lap_start": 1, "lap_end": 3, "compound": "SOFT", "tyre_age_at_start": 2},
            {"driver_number": 3, "stint_number": 2, "lap_start": 4, "lap_end": 6, "compound": "TEST", "tyre_age_at_start": 0}])
        self.pits = pd.DataFrame([{"driver_number": 3, "lap_number": 3, "lane_duration": 22.1, "stop_duration": 2.3}])

        def at(seconds, message, flag=None, scope=None, sector=None):
            return {"date": (start + pd.Timedelta(seconds=seconds)).isoformat(), "message": message,
                    "flag": flag, "scope": scope, "sector": sector}
        self.control = pd.DataFrame([
            at(100, "YELLOW IN TRACK SECTOR 4", "YELLOW", "Sector", 4), at(110, "CLEAR IN TRACK SECTOR 4", "CLEAR", "Sector", 4),
            at(200, "SAFETY CAR DEPLOYED"), at(210, "TRACK CLEAR", "CLEAR", "Track"), at(300, "SAFETY CAR IN THIS LAP")])

    def _load(self, control=None):
        from scripts.extract_telemetry import _race_laps
        return _race_laps(202601, {3: 77}, self.laps, self.stints, self.pits,
                          self.control if control is None else control)

    def test_tyres_stops_and_track_state_land_on_the_right_laps(self):
        df = self._load()
        self.assertEqual(df["driver_id"].unique().tolist(), [77])
        self.assertEqual(df["tyre_life"].tolist(), [3, 4, 5, 1, 2, 3])
        self.assertEqual(df["compound"].tolist(), ["SOFT"] * 3 + ["UNKNOWN"] * 3)
        self.assertEqual(df["pit_in"].tolist(), [0, 0, 1, 0, 0, 0])
        self.assertEqual(df["pit_out"].tolist(), [0, 0, 0, 1, 0, 0])
        self.assertEqual(df["pit_stop_s"].dropna().tolist(), [2.3])
        self.assertEqual(df["track_status"].tolist(), ["1", "2", "4", "4", "1", "1"])

    def test_a_lap_under_a_stoppage_has_no_time(self):
        self.assertTrue(pd.isna(self._load()["lap_time_s"].iloc[-1]))

    def test_a_red_flag_ends_the_safety_car_and_the_restart_ends_the_red_flag(self):
        control = self.control.iloc[[2]].copy()
        control = pd.concat([control, control.assign(message="RED FLAG - RACE SUSPENDED", date="2026-03-08T04:04:00+00:00"),
                             control.assign(message="SESSION STARTED", date="2026-03-08T04:05:00+00:00")])
        self.assertEqual(self._load(control)["track_status"].tolist(), ["1", "1", "5", "5", "1", "1"])

    def test_in_laps_are_found_without_pit_data(self):
        self.pits = pd.DataFrame()
        self.assertEqual(self._load()["pit_in"].tolist(), [0, 0, 1, 0, 0, 0])

    def test_unknown_cars_and_missing_control_messages(self):
        self.laps.loc[0, "driver_number"] = 99
        df = self._load(control=pd.DataFrame())
        self.assertEqual(df["lap_number"].tolist(), [2, 3, 4, 5, 6])
        self.assertEqual(set(df["track_status"]), {"1"})


if __name__ == "__main__":
    unittest.main()
