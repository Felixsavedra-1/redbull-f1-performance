"""Tests for the sentences the dashboard writes from the data."""
import unittest
from types import SimpleNamespace

import pandas as pd

from scripts.dashboard import _coverage, _headline_pace

_COLS = ["year", "constructor_ref", "team", "median", "ci_lower", "ci_upper", "rank", "teams"]


def _pace(*rows):
    return SimpleNamespace(quali=pd.DataFrame(columns=_COLS), pace=pd.DataFrame(rows, columns=_COLS))


class TestHeadlines(unittest.TestCase):
    def test_all_seasons_compares_first_and_latest(self):
        d = _pace((2023, "red_bull", "Red Bull", 0.0, 0.0, 0.1, 1, 10), (2026, "red_bull", "Red Bull", 0.27, 0.2, 0.6, 2, 11))
        line = _headline_pace(d, ["red_bull"], "Red Bull", single=False)
        self.assertIn("1st of 10 in 2023 (typically the quickest) and 2nd of 11 in 2026 (typically 0.27% off the quickest).", line)

    def test_overlapping_rivals_are_too_close_to_call(self):
        d = _pace((2026, "red_bull", "Red Bull", 0.27, 0.2, 0.6, 1, 3), (2026, "ferrari", "Ferrari", 0.3, 0.2, 0.6, 2, 3),
                  (2026, "haas", "Haas F1 Team", 2.0, 1.8, 2.2, 3, 3))
        line = _headline_pace(d, ["red_bull"], "Red Bull", single=True)
        self.assertTrue(line.endswith("1st of 3, too close to Ferrari to call."))

    def test_partial_stop_times_are_declared(self):
        season = pd.DataFrame({"round": range(1, 25)})
        self.assertIn("only 6 of 24 races", _coverage(pd.DataFrame({"n_races": [5, 6]}), season))
        self.assertEqual(_coverage(pd.DataFrame({"n_races": [22, 23]}), season), "")
        self.assertEqual(_coverage(pd.DataFrame({"n_races": []}), season), "")


if __name__ == "__main__":
    unittest.main()
