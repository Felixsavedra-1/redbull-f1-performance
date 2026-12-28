# Methodology

How every figure on the dashboard is defined, and what it cannot tell you. The code is in
`scripts/analytics.py`; exact-answer tests are in `tests/test_analytics.py`.

## Data

Results, qualifying, pit stops and standings come from [Jolpica-F1](https://github.com/jolpica/jolpica-f1),
for every team, 2015 to 2026. After each load, race and sprint points are added up and must equal the official
constructors' standings for every team and season. The one allowed difference is listed in
`constants.POINTS_DEDUCTIONS`: Racing Point lost 15 points in 2020 without any race result changing.

## Measures

| Measure | Definition |
|---|---|
| Win and podium rate | Grands Prix with at least one car first, or in the top three, over Grands Prix entered. Sprints are not counted |
| Pole position | Starting first on the grid, after penalties. Some sources count the fastest qualifier instead |
| Finish rate | Classified finishes over car starts. Crashes count against it. Cars withdrawn before the start are not starts |
| Qualifying gap | A team's best lap in the session as a percentage off the fastest lap. The season figure is the median over races |
| Team-mate gap | Percentage gap in the last session (Q3, Q2 or Q1) where both drivers set a time within 7% of each other (F1's 107% rule, to skip laps that were not real attempts). The season figure is the median |
| Pit lane time | Pit entry to pit exit, minus the median stop of the same race. Stops outside 15 to 60 s are dropped |
| Non-finishes | Starts that were not classified, grouped by the status in the official results using `constants.DNF_CAUSES` |

## Why pit stops are compared within a race

Pit lanes differ in length and speed limit: in 2024 the average ran from about 20 s in Australia to about 30 s at
Imola. Around 72% of the variation within a season comes from the race itself, so comparing a stop with the season
average mostly measures which races a driver stopped at.

## Uncertainty

- **Medians** (qualifying, team-mates, pit lane) have 95% percentile bootstrap intervals from 2,000 draws. Whole races
  are resampled, not single stops, because stops in one race share conditions. The random seed is fixed.
- **Finish rates** have 95% Wilson intervals, which stay sensible for small counts and for zero.
- A group needs five races to appear. With so few, a bootstrap interval is only a rough guide.
- Ranks have no interval. Where whiskers overlap, treat the order as unsettled.
- Many comparisons are shown at once, so a few will look clear by chance.

## Limits

- **Pit lane time is not the tyre-change time.** It includes the drive through the pit lane, traffic and any penalty
  served. The time standing still is shown separately for seasons with lap data.
- **Recent retirements have no cause.** The source increasingly gives only "Retired". Those are shown as "cause not
  recorded" and never guessed, so mechanical and crash counts are minimums.
- **A recorded cause is a label, not an investigation.** A suspension failure may follow contact.
- **Qualifying pace is not race pace.** It says nothing about tyre wear, fuel or strategy, and rain, traffic and
  yellow flags add noise.
- **Grid against finish is an association** among cars that finished. Fast cars start and finish near the front, so it
  does not show what a better grid slot alone is worth.
- **Finishing position against a team-mate** (in the exported charts) also reflects strategy and luck.
- No public source has the car data a team holds. This is a benchmark from public results, not an engineering tool.

## Lap data

These panels need `--telemetry`, which loads every car's laps from OpenF1 (2023 onwards). Only seasons with lap data show
them.

**Which laps count.** Dry-weather tyres, green flag, no pit entry or exit, not lap 1, and within 107% of the race's
quickest such lap. The track state comes from the race control messages: a lap that overlaps a yellow flag, virtual
safety car, safety car or red flag is left out for every car, even if the yellow was on another part of the track.

**Race pace.** One least-squares regression per race over every car with at least ten clean laps:

`lap time = driver + compound + tyre age (a slope per compound) + lap number`

The lap number term stands for fuel burning off and the track gaining grip. The driver term is the car's pace on equal
tyres and fuel. A team is judged by its quicker car, as a percentage off the quickest car in the race. The season figure
is the median over races. Drivers use different strategies, which is what lets tyre age and fuel be told apart; a race
where they cannot be is skipped. Laps on a tyre used for fewer than ten clean laps in the race are left out.

**Team-mate race pace** is the gap between the two driver terms in each race, then the median.

**Tyre wear** adds a tyre-age slope for each team to the same regression. A team's figure is its slope minus the average
team's, in seconds per lap of tyre age.

**Stationary stop** is the median time standing still, as published from the 2024 United States Grand Prix onwards. A
season where it covers only some races says so. It includes slow stops, repairs and penalties
served in the box, which move a median little.

**Races left out or incomplete, 2023 to 2025.** São Paulo 2024, Australia 2025 and Britain 2025 were mostly wet. At Belgium
2025 no driver had enough clean laps on both tyre types. For Miami 2025 the source has no laps 2 to 24, so its pace rests
on the rest of the race.

What these do not remove:

- **Traffic.** A car stuck behind another looks slower than it is. This hurts cars that start out of position.
- **Pace management.** Drivers save tyres, fuel and engine. A leader who is not pushed looks slower, and a driver who
  saves tyres looks kinder to them.
- **Car damage and upgrades** within a season.
