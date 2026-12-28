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

- **Twelve seasons of results:** every Red Bull race from 2015 to 2026, 256 Grands Prix, filterable by season.
- **Statistics, not just totals:** grid against finish, pit stops, and team-mate gaps and reliability with 95% confidence intervals.
- **A race you can drive:** five laps of a Tokyo street circuit at night, against 19 rivals.
- **Checked on every load:** data quality checks look for missing races, duplicates and broken links between tables.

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
| Lap telemetry | `extract_telemetry.py` | `laps` table, only with `--telemetry` |
| dbt | `dbt/` | Staging views and four summary tables (DuckDB only) |

| Flag | Effect |
|---|---|
| `--fast` | 2021 to 2025 only, without pit stops |
| `--start-year N` `--end-year N` | Choose the seasons |
| `--telemetry` | Add FastF1 lap times, tyres and stints |
| `--incremental` | Update the database instead of rebuilding it |
| `--skip-extract` `--skip-transform` `--skip-load` | Skip a step |

Query the database with `python scripts/run_queries.py --list`. The full design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

</details>

<details>
<summary><b>Statistical models</b></summary>

<br>

| Question | Method |
|---|---|
| How did the championship build up? | Cumulative race and sprint points by driver and round |
| Which team-mate finishes ahead? | Mean position gap, 95% t-interval and p-value |
| How much does grid position matter? | Linear regression of finish on grid |
| How quick are the pit stops? | Z-score against the whole field that season |
| How often does the car fail to finish? | Poisson rate with an exact 95% interval |
| How fast do tyres wear? * | Linear regression of lap time on tyre age |
| Where is lap time won? * | Sector time differences on green-flag laps |
| What was the race strategy? * | Stint lengths and tyres by driver |

\* Needs lap data from `--telemetry`.

</details>

<details>
<summary><b>Data model and sources</b></summary>

<br>

A star schema: `circuits`, `seasons`, `constructors` and `drivers` describe the facts in `races`, `results`, `sprint_results`, `qualifying`, `pit_stops`, `laps` and the two standings tables. The table definitions are in `database/schema/`.

| Data | Source |
|---|---|
| Results, qualifying, pit stops, standings | [Jolpica-F1](https://github.com/jolpica/jolpica-f1), the successor to the Ergast API |
| Lap times, sectors, tyres | [FastF1](https://github.com/theOehrly/Fast-F1) |

</details>

<details>
<summary><b>Accuracy and limits</b></summary>

<br>

- The live page is a snapshot, up to the Abu Dhabi Grand Prix on 6 December 2026.
- It has no lap telemetry, so the tyre, sector and strategy charts are left out.
- Points include sprints. Win and podium rates count Grands Prix only.
- A pole is a start from first on the grid, after penalties.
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
