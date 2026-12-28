"""Tests for analytics.py statistical models."""
from __future__ import annotations

import unittest

import pandas as pd
from sqlalchemy import create_engine, text

from scripts.analytics import (
    championship_trajectory,
    clean_laps,
    dnf_by_team,
    dnf_rate_model,
    median_ci,
    pit_lane_by_team,
    pit_stop_efficiency,
    pit_strategy,
    points_by_team,
    qualifying_gap,
    qualifying_race_ols,
    race_pace,
    race_pace_by_race,
    race_pace_gap,
    stationary_stops,
    teammate_delta,
    teammate_qualifying,
    teammate_qualifying_by_race,
    teammate_race_pace,
    tyre_wear_by_team,
    wilson_interval,
)

_DDL = """
CREATE TABLE seasons (year INTEGER PRIMARY KEY, url TEXT);
CREATE TABLE circuits (circuit_id INTEGER PRIMARY KEY, circuit_ref TEXT,
    circuit_name TEXT, location TEXT, country TEXT,
    lat REAL, lng REAL, altitude INTEGER, url TEXT);
CREATE TABLE constructors (constructor_id INTEGER PRIMARY KEY,
    constructor_ref TEXT UNIQUE, constructor_name TEXT,
    nationality TEXT, url TEXT);
CREATE TABLE drivers (driver_id INTEGER PRIMARY KEY, driver_ref TEXT UNIQUE,
    driver_number INTEGER, code TEXT, forename TEXT, surname TEXT,
    dob TEXT, nationality TEXT, url TEXT);
CREATE TABLE races (race_id INTEGER PRIMARY KEY, year INTEGER, round INTEGER,
    circuit_id INTEGER, race_name TEXT, race_date TEXT,
    race_time TEXT, url TEXT);
CREATE TABLE results (race_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
    constructor_id INTEGER NOT NULL, number INTEGER, grid INTEGER,
    position INTEGER, position_text TEXT, position_order INTEGER,
    points REAL, laps INTEGER, time_result TEXT, milliseconds INTEGER,
    fastest_lap INTEGER, fastest_lap_rank INTEGER,
    fastest_lap_time TEXT, fastest_lap_speed TEXT, status TEXT,
    PRIMARY KEY (race_id, driver_id, constructor_id));
CREATE TABLE sprint_results (race_id INTEGER, driver_id INTEGER, constructor_id INTEGER, points REAL);
CREATE TABLE pit_stops (race_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
    stop INTEGER, lap INTEGER, time_of_day TEXT, duration TEXT,
    milliseconds INTEGER, PRIMARY KEY (race_id, driver_id, stop));
CREATE TABLE driver_standings (race_id INTEGER NOT NULL,
    driver_id INTEGER NOT NULL, points REAL, position INTEGER,
    position_text TEXT, wins INTEGER, PRIMARY KEY (race_id, driver_id));
CREATE TABLE laps (race_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
    lap_number INTEGER NOT NULL, lap_time_s REAL,
    sector1_s REAL, sector2_s REAL, sector3_s REAL,
    compound TEXT, tyre_life INTEGER, stint INTEGER,
    pit_in INTEGER, pit_out INTEGER,
    track_status TEXT, pit_lane_s REAL, pit_stop_s REAL, PRIMARY KEY (race_id, driver_id, lap_number));
"""

_FIXTURE = """
INSERT INTO seasons VALUES (2024, '');
INSERT INTO circuits VALUES (1,'silverstone','Silverstone','Silverstone','UK',52.07,-1.02,153,'');
INSERT INTO constructors VALUES (9,'red_bull','Red Bull','Austrian','');
INSERT INTO drivers VALUES (1,'ver',1,'VER','Max','Verstappen','1997-09-30','Dutch','');
INSERT INTO drivers VALUES (2,'per',11,'PER','Sergio','Perez','1990-01-26','Mexican','');
INSERT INTO races VALUES (202401,2024,1,1,'R1','2024-03-02','15:00','');
INSERT INTO races VALUES (202402,2024,2,1,'R2','2024-03-09','15:00','');
INSERT INTO races VALUES (202403,2024,3,1,'R3','2024-03-16','15:00','');
INSERT INTO races VALUES (202404,2024,4,1,'R4','2024-03-23','15:00','');
INSERT INTO races VALUES (202405,2024,5,1,'R5','2024-03-30','15:00','');
INSERT INTO races VALUES (202406,2024,6,1,'R6','2024-04-06','15:00','');
INSERT INTO results VALUES (202401,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202401,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO results VALUES (202402,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202402,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO results VALUES (202403,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202403,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO results VALUES (202404,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202404,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO results VALUES (202405,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202405,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO results VALUES (202406,1,9,1,2,1,'1',1,25,57,'',5400000,0,0,'','','Finished');
INSERT INTO results VALUES (202406,2,9,11,1,2,'2',2,18,57,'',5410000,0,0,'','','Finished');
INSERT INTO sprint_results VALUES (202402,1,9,8);
INSERT INTO pit_stops VALUES (202401,1,1,20,'14:00:00','25.123',25123);
INSERT INTO pit_stops VALUES (202402,1,1,22,'14:00:00','23.456',23456);
INSERT INTO pit_stops VALUES (202403,1,1,18,'14:00:00','26.789',26789);
INSERT INTO pit_stops VALUES (202404,1,1,25,'14:00:00','24.000',24000);
INSERT INTO pit_stops VALUES (202405,1,1,19,'14:00:00','25.500',25500);
INSERT INTO pit_stops VALUES (202406,1,1,21,'14:00:00','22.000',22000);
INSERT INTO driver_standings VALUES (202401,1,25,1,'1',1);
INSERT INTO driver_standings VALUES (202401,2,18,2,'2',0);
INSERT INTO driver_standings VALUES (202402,1,50,1,'1',2);
INSERT INTO driver_standings VALUES (202402,2,36,2,'2',0);
INSERT INTO laps VALUES (202401,1,1,90.1,28.0,31.0,31.1,'SOFT',1,1,0,1,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,1,2,90.3,28.1,31.1,31.1,'SOFT',2,1,0,0,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,1,3,90.5,28.2,31.2,31.1,'SOFT',3,1,1,0,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,1,4,90.7,28.3,31.2,31.2,'MEDIUM',1,2,0,1,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,1,5,90.9,28.4,31.3,31.2,'MEDIUM',2,2,0,0,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,2,1,91.0,28.5,31.4,31.1,'SOFT',1,1,0,1,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,2,2,91.2,28.6,31.5,31.1,'SOFT',2,1,0,0,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,2,3,91.4,28.7,31.5,31.2,'SOFT',3,1,1,0,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,2,4,91.6,28.8,31.6,31.2,'MEDIUM',1,2,0,1,'1',NULL,NULL);
INSERT INTO laps VALUES (202401,2,5,91.8,28.9,31.6,31.3,'MEDIUM',2,2,0,0,'1',NULL,NULL);
"""


def _make_engine():
    engine = create_engine("sqlite:///:memory:")
    with engine.begin() as conn:
        for stmt in _DDL.strip().split(";"):
            s = stmt.strip()
            if s:
                conn.execute(text(s))
        for stmt in _FIXTURE.strip().split(";"):
            s = stmt.strip()
            if s:
                conn.execute(text(s))
    return engine


class TestTeammateDelta(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_expected_columns(self):
        df = teammate_delta(self.engine, team_refs=["red_bull"], min_shared_races=5)
        self.assertFalse(df.empty)
        for col in ("driver_a", "driver_b", "mean_delta", "ci_lower", "ci_upper", "n", "p_value"):
            self.assertIn(col, df.columns)

    def test_driver_a_finishes_ahead(self):
        df = teammate_delta(self.engine, team_refs=["red_bull"], min_shared_races=5)
        self.assertLess(df.iloc[0]["mean_delta"], 0)

    def test_below_min_shared_races_returns_empty(self):
        df = teammate_delta(self.engine, team_refs=["red_bull"], min_shared_races=99)
        self.assertTrue(df.empty)


class TestQualifyingRaceOls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_stats_dict_and_dataframe(self):
        stats_dict, df = qualifying_race_ols(self.engine, team_refs=["red_bull"])
        for key in ("slope", "intercept", "r2", "p_value", "n"):
            self.assertIn(key, stats_dict)
        self.assertIn("grid", df.columns)
        self.assertIn("finish", df.columns)

    def test_r2_in_unit_interval(self):
        stats_dict, _ = qualifying_race_ols(self.engine, team_refs=["red_bull"])
        self.assertGreaterEqual(stats_dict["r2"], 0.0)
        self.assertLessEqual(stats_dict["r2"], 1.0)

    def test_empty_constructor_returns_none_stats(self):
        stats_dict, df = qualifying_race_ols(self.engine, team_refs=["nonexistent"])
        self.assertIsNone(stats_dict["slope"])
        self.assertEqual(stats_dict["n"], 0)
        self.assertTrue(df.empty)


class TestPitStopEfficiency(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_expected_columns(self):
        df = pit_stop_efficiency(self.engine, team_refs=["red_bull"], min_races=1)
        self.assertFalse(df.empty)
        for col in ("driver", "median", "ci_lower", "ci_upper", "n", "n_races"):
            self.assertIn(col, df.columns)

    def test_below_min_races_returns_empty(self):
        df = pit_stop_efficiency(self.engine, team_refs=["red_bull"], min_races=999)
        self.assertTrue(df.empty)


class TestChampionshipTrajectory(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_expected_columns(self):
        df = championship_trajectory(self.engine, team_refs=["red_bull"])
        self.assertFalse(df.empty)
        for col in ("year", "round", "driver", "points", "position"):
            self.assertIn(col, df.columns)

    def test_accumulates_race_and_sprint_points_every_round(self):
        df = championship_trajectory(self.engine, team_refs=["red_bull"])
        ver = df[df["driver"] == "Max Verstappen"]
        self.assertEqual(ver["round"].tolist(), [1, 2, 3, 4, 5, 6])
        self.assertEqual(ver["points"].tolist(), [25, 58, 83, 108, 133, 158])


class TestDnfRateModel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_expected_columns(self):
        df = dnf_rate_model(self.engine, team_refs=["red_bull"], min_races=1)
        self.assertFalse(df.empty)
        for col in ("driver", "races", "dnfs", "rate", "ci_lower", "ci_upper"):
            self.assertIn(col, df.columns)

    def test_rate_in_unit_interval(self):
        df = dnf_rate_model(self.engine, team_refs=["red_bull"], min_races=1)
        self.assertTrue((df["rate"] >= 0).all())
        self.assertTrue((df["rate"] <= 1).all())

    def test_zero_dnfs_gives_zero_rate(self):
        df = dnf_rate_model(self.engine, team_refs=["red_bull"], min_races=1)
        self.assertTrue((df["dnfs"] == 0).all())
        self.assertTrue((df["rate"] == 0.0).all())


class TestTyreDegradationAndSectorDeltas(unittest.TestCase):
    """The fixture has too few usable laps, so both functions must return empty gracefully."""

    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()


class TestPitStrategy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _make_engine()

    def test_returns_expected_columns(self):
        df = pit_strategy(self.engine, team_refs=["red_bull"])
        for col in ("race_name", "year", "driver", "stint", "compound",
                    "start_lap", "end_lap", "stint_laps", "finish_pos"):
            self.assertIn(col, df.columns)

    def test_returns_two_stints_per_driver(self):
        df = pit_strategy(self.engine, team_refs=["red_bull"])
        self.assertFalse(df.empty)
        stints_per_driver = df.groupby("driver")["stint"].nunique()
        self.assertTrue((stints_per_driver == 2).all())

    def test_nonexistent_team_returns_empty(self):
        df = pit_strategy(self.engine, team_refs=["nonexistent"])
        self.assertTrue(df.empty)


def _grid_engine(races=2):
    """Two teams, two drivers each: VER and PER for red_bull, HAM and RUS for mercedes."""
    engine = _make_engine()
    with engine.begin() as conn:
        for table in ("results", "sprint_results", "pit_stops", "laps", "races", "drivers", "constructors"):
            conn.execute(text(f"DELETE FROM {table}"))
        conn.execute(text(
            "CREATE TABLE qualifying (race_id INTEGER, driver_id INTEGER, constructor_id INTEGER,"
            " number INTEGER, position INTEGER, q1 TEXT, q2 TEXT, q3 TEXT)"))
        conn.execute(text("INSERT INTO constructors VALUES (1,'red_bull','Red Bull','',''),(2,'mercedes','Mercedes','','')"))
        for i, name in enumerate(("Verstappen", "Perez", "Hamilton", "Russell"), 1):
            conn.execute(text(f"INSERT INTO drivers VALUES ({i},'d{i}',{i},'D{i}','X','{name}','','','')"))
        for r in range(1, races + 1):
            conn.execute(text(f"INSERT INTO races VALUES ({r},2024,{r},1,'R{r}','','','')"))
    return engine


def _result(conn, race, driver, team, order, points=0, status="Finished", text_="1"):
    conn.execute(text(
        "INSERT INTO results (race_id, driver_id, constructor_id, position_order, position_text, points, status, grid)"
        " VALUES (:r, :d, :t, :o, :x, :p, :s, 1)"),
        dict(r=race, d=driver, t=team, o=order, x=text_, p=points, s=status))


class TestPitLaneAgainstRaceField(unittest.TestCase):
    """Race 1 has a short pit lane (20 s), race 2 a long one (30 s)."""

    @classmethod
    def setUpClass(cls):
        cls.engine = _grid_engine()
        stops = [(1, 1, 20000), (1, 3, 21000), (1, 4, 22000), (2, 1, 30000), (2, 2, 30000), (2, 3, 31000),
                 (2, 4, 31000), (2, 4, 90000)]
        with cls.engine.begin() as conn:
            for race in (1, 2):
                for driver, team in ((1, 1), (2, 1), (3, 2), (4, 2)):
                    _result(conn, race, driver, team, driver)
            for i, (race, driver, ms) in enumerate(stops):
                conn.execute(text(f"INSERT INTO pit_stops VALUES ({race},{driver},{i},1,'','',{ms})"))

    def test_slow_circuit_does_not_make_a_driver_look_slow(self):
        # Field medians are 21.0 and 30.5 s. Perez only stopped in the slow pit lane.
        df = pit_stop_efficiency(self.engine, ["red_bull"], min_races=1).set_index("driver")
        self.assertAlmostEqual(df.loc["X Verstappen", "median"], -0.75)
        self.assertAlmostEqual(df.loc["X Perez", "median"], -0.5)

    def test_team_ranking_and_outlier_rule(self):
        df = pit_lane_by_team(self.engine, min_races=1).set_index("constructor_ref")
        self.assertAlmostEqual(df.loc["red_bull", "median"], -0.5)
        self.assertAlmostEqual(df.loc["mercedes", "median"], 0.5)
        self.assertEqual(df.loc["mercedes", "n"], 4)
        self.assertEqual(df["rank"].to_dict(), {"red_bull": 1, "mercedes": 2})


class TestQualifyingPace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _grid_engine()
        laps = [
            (1, 1, 1, "1:42.000", "1:41.000", "1:41.000"),
            (1, 2, 1, "1:43.020", "1:44.030", None),
            (1, 3, 2, "1:41.500", "1:40.500", "1:40.000"),
            (2, 1, 1, "50.000", "50.000", None),
            (2, 2, 1, "50.500", "1:20.000", None),
            (2, 3, 2, "51.500", "", None),
        ]
        with cls.engine.begin() as conn:
            for race, driver, team, *q in laps:
                conn.execute(text("INSERT INTO qualifying VALUES (:r,:d,:t,1,1,:a,:b,:c)"),
                             dict(r=race, d=driver, t=team, a=q[0], b=q[1], c=q[2]))

    def test_gap_is_percent_off_the_fastest_lap(self):
        # Red Bull: 101/100 = 1% then fastest. Mercedes: fastest then 51.5/50 = 3%.
        df = qualifying_gap(self.engine, min_races=1).set_index("constructor_ref")
        self.assertAlmostEqual(df.loc["red_bull", "median"], 0.5)
        self.assertAlmostEqual(df.loc["mercedes", "median"], 1.5)

    def test_teammates_compared_in_last_shared_session(self):
        # Race 1: both ran in Q2, 104.03/101 = 3%. Race 2: Perez had no real lap in Q2,
        # so it falls back to Q1, 50.5/50 = 1%.
        races = teammate_qualifying_by_race(self.engine, ["red_bull"])
        self.assertEqual(races["teammate"].unique().tolist(), ["X Verstappen"])
        for got, want in zip(races["gap_pct"], (3.0, 1.0)):
            self.assertAlmostEqual(got, want)
        pair = teammate_qualifying(self.engine, ["red_bull"], min_races=1).iloc[0]
        self.assertEqual((pair["driver"], pair["teammate"]), ("X Perez", "X Verstappen"))
        self.assertAlmostEqual(pair["median"], 2.0, places=2)


class TestNonFinishCauses(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = _grid_engine(races=6)
        ends = [("Engine", "R"), ("Collision", "R"), ("Retired", "R"), ("Never seen before", "R"), ("Withdrew", "W")]
        with cls.engine.begin() as conn:
            for race, (status, letter) in enumerate(ends, 1):
                _result(conn, race, 1, 1, 999, status=status, text_=letter)
            _result(conn, 6, 1, 1, 1)
            _result(conn, 6, 3, 2, 2)

    def test_causes_and_withdrawals(self):
        row = dnf_rate_model(self.engine, ["red_bull"], min_races=1).iloc[0]
        self.assertEqual(
            (row["races"], row["dnfs"], row["mechanical"], row["crash"], row["other"], row["unrecorded"]),
            (5, 4, 1, 1, 0, 2))
        self.assertAlmostEqual(row["rate"], 0.8)

    def test_by_team(self):
        rates = dnf_by_team(self.engine, min_races=1).set_index("constructor_ref")["rate"].to_dict()
        self.assertEqual(rates, {"red_bull": 0.8, "mercedes": 0.0})


class TestPointsByTeam(unittest.TestCase):
    def test_both_cars_and_sprints_accumulate(self):
        engine = _grid_engine()
        with engine.begin() as conn:
            _result(conn, 1, 1, 1, 1, points=25)
            _result(conn, 1, 2, 1, 2, points=18)
            _result(conn, 2, 3, 2, 1, points=25)
            _result(conn, 2, 1, 1, 2, points=18)
            conn.execute(text("INSERT INTO sprint_results VALUES (2,1,1,8)"))
        df = points_by_team(engine)
        self.assertEqual(df[df["constructor_ref"] == "red_bull"]["points"].tolist(), [43, 69])
        self.assertEqual(df[df["constructor_ref"] == "mercedes"]["points"].tolist(), [25])


class TestRacePace(unittest.TestCase):
    """Two teams on opposite strategies. Red Bull is 0.3 s a lap quicker but wears its tyres faster."""

    @classmethod
    def setUpClass(cls):
        cls.engine = _grid_engine()
        cars = (  # driver, team, base offset, extra wear, stop lap, first tyre
            (1, 1, 0.0, 0.02, 15, "SOFT"), (2, 1, 0.2, 0.02, 22, "HARD"), (3, 2, 0.8, 0.0, 28, "SOFT"))
        with cls.engine.begin() as conn:
            for race, base in ((1, 90.0), (2, 70.0)):
                for driver, team, slower, extra, stop, first in cars:
                    _result(conn, race, driver, team, driver)
                    other = "HARD" if first == "SOFT" else "SOFT"
                    for lap in range(1, 41):
                        compound, age = (first, lap) if lap <= stop else (other, lap - stop)
                        wear, offset = (0.08, 0.0) if compound == "SOFT" else (0.03, 0.6)
                        t = base + slower + offset + (wear + extra) * age - 0.05 * lap
                        pit_in, stood = (1, "2.4" if team == 1 else "3.1") if lap == stop else (0, "NULL")
                        lane = "22.0" if pit_in else "NULL"
                        conn.execute(text(
                            f"INSERT INTO laps VALUES ({race},{driver},{lap},{t + 20 * pit_in},1,1,1,'{compound}',{age},"
                            f"1,{pit_in},{int(lap == stop + 1)},'1',{lane},{stood})"))
        cls.laps = clean_laps(cls.engine)

    def test_pit_laps_and_opening_lap_are_dropped(self):
        self.assertEqual(len(self.laps), 2 * 3 * (40 - 3))

    def test_neutralised_wet_and_slow_laps_are_dropped(self):
        engine = _grid_engine(races=1)
        with engine.begin() as conn:
            _result(conn, 1, 1, 1, 1)
            for lap, t, tyre, status in ((2, 90, "SOFT", "1"), (3, 91, "SOFT", "4"), (4, 92, "WET", "1"), (5, 97, "SOFT", "1")):
                conn.execute(text(f"INSERT INTO laps VALUES (1,1,{lap},{t},1,1,1,'{tyre}',{lap},1,0,0,'{status}',NULL,NULL)"))
        self.assertEqual(clean_laps(engine)["lap_number"].tolist(), [2])

    def test_wear_model_returns_the_known_difference(self):
        df = tyre_wear_by_team(self.laps, min_races=1).set_index("constructor_ref")["median"]
        self.assertAlmostEqual(df["red_bull"] - df["mercedes"], 0.02, places=6)

    def test_pace_ignores_strategy(self):
        laps = self.laps.copy()  # equal wear, so the car offsets must come back exactly
        laps.loc[laps["constructor_ref"] == "red_bull", "lap_time_s"] -= 0.02 * laps["tyre_life"]
        pace = race_pace(laps)
        first = pace[pace["race_id"] == pace["race_id"].min()].set_index("driver")["pace_s"].sort_values()
        self.assertAlmostEqual(first.iloc[1] - first.iloc[0], 0.2, places=6)
        self.assertAlmostEqual(first.iloc[2] - first.iloc[0], 0.8, places=6)
        gap = race_pace_gap(pace, min_races=1).set_index("constructor_ref")
        self.assertEqual(gap.loc["red_bull", ["median", "rank"]].tolist(), [0, 1])
        self.assertEqual(len(race_pace_by_race(pace)), 4)
        mates = teammate_race_pace(pace, ["red_bull"], min_races=1).iloc[0]
        self.assertEqual((mates["driver"], mates["teammate"]), ("X Perez", "X Verstappen"))
        self.assertGreater(mates["median"], 0)

    def test_a_stray_lap_on_another_tyre_does_not_block_the_race(self):
        laps = self.laps.copy()
        laps.loc[laps.index[5], "compound"] = "MEDIUM"
        self.assertEqual(race_pace(laps)["race_id"].nunique(), 2)

    def test_stationary_time(self):
        df = stationary_stops(self.engine, min_races=1).set_index("constructor_ref")
        self.assertEqual(df["median"].to_dict(), {"red_bull": 2.4, "mercedes": 3.1})
        self.assertEqual(df["n"].to_dict(), {"red_bull": 4, "mercedes": 2})


class TestIntervals(unittest.TestCase):
    def test_wilson_matches_published_value(self):
        # 5 of 46: Wilson 95% interval is 4.7% to 23.0%.
        lo, hi = wilson_interval([5, 0], [46, 10])
        self.assertAlmostEqual(lo[0], 0.0473, places=4)
        self.assertAlmostEqual(hi[0], 0.2304, places=4)
        self.assertEqual(lo[1], 0.0)

    def test_bootstrap_resamples_races_not_stops(self):
        # Ten identical stops in each of three races carry three races' worth of information.
        values = [1.0] * 10 + [2.0] * 10 + [3.0] * 10
        races = pd.Series([1] * 10 + [2] * 10 + [3] * 10)
        self.assertEqual(median_ci(values, races), (2.0, 1.0, 3.0))
        self.assertEqual(median_ci([4.0, 4.0], [1, 2]), (4.0, 4.0, 4.0))


if __name__ == "__main__":
    unittest.main()
