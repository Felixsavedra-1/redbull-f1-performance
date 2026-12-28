# Red Bull Racing F1 Analytics

<p align="center">
  <img src="docs/dashboard.gif" width="100%" alt="The analytics dashboard, switching from all seasons to 2026, then the championship, qualifying, race pace, team-mate, pit stop and tyre strategy charts">
  <img src="docs/game.gif" width="100%" alt="The race game: lights out on the grid, the hairpin, a chase through Tokyo at night and the cockpit">
</p>

<p align="center">
  <a href="https://github.com/Felixsavedra-1/redbullracing-performance/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Felixsavedra-1/redbullracing-performance/ci.yml?branch=main&style=flat-square&label=tests&labelColor=0A0A0B" alt="Test status"></a>
  <a href="requirements.txt"><img src="https://img.shields.io/badge/Python_3.11-0A0A0B?style=flat-square&logo=python" alt="Python 3.11"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0A0A0B?style=flat-square&labelColor=0A0A0B" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://felixsavedra-1.github.io/redbullracing-performance/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/launch.gif"><img src="docs/launch-light.gif" width="220" alt="Launch the live dashboard and game"></picture><br>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/launch-text.svg"><img src="docs/launch-text-light.svg" width="220" alt="click to launch"></picture></a><br>
  <sub>game mode is desktop only</sub>
</p>

- **Analysis:** qualifying and race pace, team-mates, tyre wear, pit stops and reliability.
- **Evidence:** 95% intervals, [documented methods](docs/METHODOLOGY.md), and points checked against the official standings.
- **Game:** five laps of a Tokyo street circuit at night, against 19 rivals.

## Quick start

Open the [live page](https://felixsavedra-1.github.io/redbullracing-performance/), or build it yourself:

```bash
git clone https://github.com/Felixsavedra-1/redbullracing-performance.git
cd redbullracing-performance
pip install -r requirements.txt
cp scripts/config.example.py scripts/config.py

python scripts/run_pipeline.py            # download, clean, load and check the data
python scripts/run_analysis.py --export   # build the charts and dashboard
open data/exports/dashboard.html          # needs an internet connection
```

## Details

<details>
<summary><b>Game controls</b></summary>

<br>

| Key | Gamepad | Action |
|---|---|---|
| `←` `→` or `A` `D` | Left stick | Steer |
| `↑` or `W` | Right trigger | Throttle |
| `↓` or `S` | Left trigger | Brake |
| `Shift` | `A` | DRS, when available |
| `P` | `B` | Call or cancel a pit stop |
| `1` `2` `3` | | Choose tyres |
| `C` | `Y` | Chase or cockpit camera |
| `M` | | Sound on or off |
| `Esc` | | Pause |

Gamepad buttons use Xbox names.

</details>

<details>
<summary><b>Pipeline</b></summary>

<br>

| Step | Script | Output |
|---|---|---|
| Extract | `extract_data.py` | Raw CSV files, resumes if interrupted |
| Transform | `transform_data.py` | Clean tables with integer keys |
| Load | `load_data.py` | DuckDB, SQLite or MySQL, checked against a schema |
| Check | `data_quality.py` | Warnings locally, a failed build in CI |
| Lap data | `extract_telemetry.py` | Lap times and tyres, only with `--telemetry` |
| dbt | `dbt/` | Staging views and four summary tables (DuckDB only) |

| Flag for `run_pipeline.py` | Effect |
|---|---|
| `--fast` | 2021 to 2025 only, without pit stops |
| `--start-year N` `--end-year N` | Choose the seasons |
| `--telemetry` | Add lap data from 2023 (about 5 minutes a season the first time) |
| `--incremental` | Update the database instead of rebuilding it |

Run the tests with `python -m unittest discover -s tests`. The design and data model are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

</details>

<details>
<summary><b>Methods</b></summary>

<br>

| Question | Method |
|---|---|
| How fast is the car? | Median qualifying gap to the fastest lap |
| How fast is it in races? * | One regression per race over every car, with tyres and fuel evened out |
| Which team-mate is quicker? | Median gap in the last qualifying session both drivers set a time in |
| Who is kinder to the tyres? * | Time lost per lap of tyre age, against the average team |
| How quick are the pit stops? | Pit lane time against the same race's median |
| How often does a car fail to finish? | Share of starts, by recorded cause |

\* Needs lap data. Each figure has a 95% interval. Formulas are in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

</details>

<details>
<summary><b>Data and limits</b></summary>

<br>

- Results, qualifying, pit stops and standings come from [Jolpica-F1](https://github.com/jolpica/jolpica-f1). Lap data comes from [OpenF1](https://openf1.org), for non-commercial use.
- The live page is a snapshot, up to the Abu Dhabi Grand Prix on 6 December 2026.
- Lap data starts in 2023, and stationary stop times at the 2024 United States Grand Prix.
- Race pace does not remove time lost in traffic.
- The source often gives no cause for recent retirements. They are shown as not recorded.
- The game's circuit is invented and its physics are simplified.
- Unofficial project, not affiliated with Red Bull Racing or Formula 1.

</details>

---

<p align="center">
  <img src="VRcompany.png" width="250" alt="Vedra Research">
</p>
