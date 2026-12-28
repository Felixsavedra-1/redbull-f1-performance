# Red Bull Racing F1 Performance Analytics with playable sim

<p align="center">
  <img src="docs/dashboard.gif" width="100%" alt="The analytics dashboard, switching from all seasons to 2023 and scrolling through the charts">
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

- **Twelve seasons against the whole grid:** 256 Grands Prix from 2015 to 2026, Red Bull compared with every rival, filterable by season.
- **Built around questions:** where the team stands, how fast the car is, whether both cars deliver, and where points are lost. Each has a one-line answer.
- **Honest statistics:** 95% intervals on the key comparisons, and [every method and limit written down](docs/METHODOLOGY.md).
- **A race you can drive:** five laps of a Tokyo street circuit at night, against 19 rivals.
- **Checked on every load:** every team's points must add up to the official standings, with no missing races, duplicates or broken links.

## Quick start

The [live page](https://felixsavedra-1.github.io/redbullracing-performance/) needs no install. The game needs a keyboard or gamepad.

To build it yourself:

```bash
git clone https://github.com/Felixsavedra-1/redbullracing-performance.git
cd redbullracing-performance
pip install -r requirements.txt
cp scripts/config.example.py scripts/config.py

python scripts/run_pipeline.py            # download, clean, load and check the data
python scripts/run_analysis.py --export   # build the charts and dashboard
open data/exports/dashboard.html
```

The dashboard is one HTML file. It needs an internet connection to load Plotly, Three.js and its fonts.

## Details

<details>
<summary><b>Using the dashboard and game</b></summary>

<br>

Pick a season at the top left, or leave it on all seasons. Click the car or **Start race** to play, then choose the circuit and your tyres.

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
| Extract | `extract_data.py` | `data/raw/*.csv`, resumes if interrupted |
| Transform | `transform_data.py` | Clean tables with integer keys |
| Load | `load_data.py` | DuckDB, SQLite or MySQL, checked against a schema |
| Quality | `data_quality.py` | Warnings locally, a failed build in CI |
| Lap data | `extract_telemetry.py` | `laps` table, only with `--telemetry` |
| dbt | `dbt/` | Staging views and four summary tables (DuckDB only) |

| Flag | Effect |
|---|---|
| `--fast` | 2021 to 2025 only, without pit stops |
| `--start-year N` `--end-year N` | Choose the seasons |
| `--telemetry` | Add OpenF1 lap times, tyres and pit stops, 2023 onwards (about 5 minutes a season the first time) |
| `--incremental` | Update the database instead of rebuilding it |
| `--skip-extract` `--skip-transform` `--skip-load` | Skip a step |

Query the database with `python scripts/run_queries.py --list`. The full design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

</details>

<details>
<summary><b>Statistical models</b></summary>

<br>

| Question | Method |
|---|---|
| How did the championship build up? | Cumulative race and sprint points, every team |
| How fast is the car? | Median qualifying gap to the fastest lap, 95% bootstrap interval |
| Which team-mate is quicker? | Median gap in the last shared qualifying session, 95% bootstrap interval |
| Which team-mate finishes ahead? | Mean position gap, 95% t-interval and p-value (exported chart) |
| How quick are the pit stops? | Pit lane time against the same race's field median, 95% bootstrap interval |
| How often does a car fail to finish, and why? | Share of starts by recorded cause, 95% Wilson interval |
| How does grid position relate to finish? | Linear regression, classified finishers only |
| How fast is the car in races? * | One regression per race over every car, with tyres and fuel evened out |
| Who is kinder to the tyres? * | Each team's tyre-age slope against the average team in the same race |
| How long does the car stand still? * | Median stationary time, 95% bootstrap interval |
| What was the race strategy? * | Every car's stints and tyres |

\* Needs lap data from `--telemetry`.

Definitions, formulas and limits are in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

</details>

<details>
<summary><b>Data model and sources</b></summary>

<br>

A star schema: `circuits`, `seasons`, `constructors` and `drivers` describe the facts in `races`, `results`, `sprint_results`, `qualifying`, `pit_stops`, `laps` and the two standings tables. The table definitions are in `database/schema/`.

| Data | Source |
|---|---|
| Results, qualifying, pit stops, standings | [Jolpica-F1](https://github.com/jolpica/jolpica-f1), the successor to the Ergast API |
| Lap times, tyres, stationary pit times | [OpenF1](https://openf1.org), for non-commercial use |

</details>

<details>
<summary><b>Accuracy and limits</b></summary>

<br>

- The live page is a snapshot, up to the Abu Dhabi Grand Prix on 6 December 2026.
- Lap data starts in 2023, so earlier seasons have no race pace, tyre wear or strategy. Stationary stop times start at the 2024 United States Grand Prix.
- Race pace evens out tyres and fuel, but not time lost in traffic.
- Points include sprints. Win and podium rates count Grands Prix only.
- A pole is a start from first on the grid, after penalties.
- "Pit lane time" is the full trip through the pit lane. "Stationary stop" is the time standing still.
- The source often gives no cause for recent retirements. They are shown as not recorded.
- The game has no touch controls. Its circuit is invented, and its car physics are simplified.
- This is an unofficial project, not affiliated with Red Bull Racing or Formula 1.

</details>

<details>
<summary><b>Tests</b></summary>

<br>

```bash
python -m unittest discover -s tests
```

The tests cover the full pipeline on sample data, the schema and quality checks, and the statistical models. CI also lints the code and compiles the dbt models.

</details>

---

<table align="center" width="100%">
<tr>
<td width="50%" align="center" valign="middle">
  <img src="VRcompany.png" width="92%" alt="Vedra Research" />
</td>
<td width="50%" align="center" valign="middle">
  <img src="VR-04.gif" width="92%" alt="VR-04 — animated racing visual: neon cars circulating a track with trailing light streaks, evoking F1 lap telemetry" />
</td>
</tr>
</table>
