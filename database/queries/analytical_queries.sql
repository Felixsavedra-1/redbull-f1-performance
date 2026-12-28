-- The queries in analytical_queries.yaml with the team filled in, for direct use in a SQL client.

-- driver_summary
SELECT
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver,
    GROUP_CONCAT(DISTINCT con.constructor_name) AS team,
    COUNT(DISTINCT r.year) AS seasons,
    COUNT(*) AS races,
    SUM(res.points) AS points,
    COUNT(CASE WHEN res.position = 1  THEN 1 END) AS wins,
    COUNT(CASE WHEN res.position <= 3 THEN 1 END) AS podiums,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 1) AS avg_finish,
    COUNT(CASE WHEN res.position_order = 999 AND res.position_text <> 'W' THEN 1 END) AS dnfs,
    MIN(r.year) AS from_yr,
    MAX(r.year) AS to_yr
FROM results res
JOIN races        r   ON res.race_id        = r.race_id
JOIN drivers      d   ON res.driver_id      = d.driver_id
JOIN constructors con ON res.constructor_id = con.constructor_id
WHERE con.constructor_ref IN ('red_bull')
GROUP BY d.driver_id, d.forename, d.surname
ORDER BY points DESC;

-- team_performance_overview
SELECT
    r.year AS season,
    SUM(res.points) AS total_points,
    COUNT(CASE WHEN res.position = 1  THEN 1 END) AS wins,
    COUNT(CASE WHEN res.position <= 3 THEN 1 END) AS podiums,
    COUNT(DISTINCT res.race_id) AS total_races,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 2) AS avg_finish_position,
    ROUND(COUNT(CASE WHEN res.position = 1 THEN 1 END) * 100.0 / COUNT(DISTINCT res.race_id), 2) AS win_percentage
FROM results res
JOIN races r ON res.race_id = r.race_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY r.year
ORDER BY r.year DESC;

-- driver_performance_comparison
SELECT
    r.year AS season,
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    COUNT(*) AS races,
    SUM(res.points) AS total_points,
    COUNT(CASE WHEN res.position = 1   THEN 1 END) AS wins,
    COUNT(CASE WHEN res.position <= 3  THEN 1 END) AS podiums,
    COUNT(CASE WHEN res.position <= 10 THEN 1 END) AS points_finishes,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 2) AS avg_finish,
    COUNT(CASE WHEN res.position_order = 999 AND res.position_text <> 'W' THEN 1 END) AS dnfs
FROM results res
JOIN races   r ON res.race_id  = r.race_id
JOIN drivers d ON res.driver_id = d.driver_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY r.year, d.driver_id, d.forename, d.surname
ORDER BY r.year DESC, total_points DESC;

-- qualifying_vs_race_performance
SELECT
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    r.year,
    COUNT(*) AS races_started,
    COUNT(q.position) AS races_with_qualifying,
    ROUND(AVG(q.position), 2) AS avg_qual_position,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 2) AS avg_race_position,
    ROUND(AVG(CASE WHEN res.position_order < 999
                   THEN CAST(res.grid AS INTEGER) - CAST(res.position_order AS INTEGER) END), 2) AS avg_positions_gained,
    COUNT(CASE WHEN res.position_order < res.grid AND res.position_order < 999 THEN 1 END) AS races_gained_positions
FROM results res
JOIN races      r ON res.race_id  = r.race_id
JOIN drivers    d ON res.driver_id = d.driver_id
LEFT JOIN qualifying q ON res.race_id = q.race_id AND res.driver_id = q.driver_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY d.driver_id, d.forename, d.surname, r.year
ORDER BY r.year DESC, avg_race_position;

-- circuit_performance_analysis
SELECT
    c.circuit_name,
    c.country,
    COUNT(DISTINCT res.race_id) AS races_held,
    COUNT(CASE WHEN res.position = 1  THEN 1 END) AS wins,
    COUNT(CASE WHEN res.position <= 3 THEN 1 END) AS podiums,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 2) AS avg_finish,
    SUM(res.points) AS total_points,
    ROUND(SUM(res.points) / COUNT(DISTINCT res.race_id), 2) AS avg_points_per_race,
    ROUND(COUNT(CASE WHEN res.position = 1 THEN 1 END) * 100.0 / COUNT(DISTINCT res.race_id), 2) AS win_rate
FROM results res
JOIN races    r ON res.race_id  = r.race_id
JOIN circuits c ON r.circuit_id = c.circuit_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY c.circuit_id, c.circuit_name, c.country
HAVING COUNT(DISTINCT res.race_id) >= 3
ORDER BY avg_points_per_race DESC
LIMIT 15;

-- pit_stop_efficiency
WITH valid AS (
    SELECT race_id, driver_id, milliseconds
    FROM pit_stops
    WHERE milliseconds BETWEEN 15000 AND 60000
),
field AS (
    SELECT race_id, AVG(milliseconds) AS field_ms FROM valid GROUP BY race_id
)
SELECT
    r.year AS season,
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    COUNT(*) AS total_stops,
    MIN(v.milliseconds) AS fastest_ms,
    ROUND(AVG(v.milliseconds), 0) AS avg_ms,
    ROUND(AVG(v.milliseconds - f.field_ms), 0) AS avg_vs_race_field_ms
FROM valid v
JOIN field   f   ON v.race_id  = f.race_id
JOIN races   r   ON v.race_id  = r.race_id
JOIN drivers d   ON v.driver_id = d.driver_id
JOIN results res ON v.race_id  = res.race_id AND v.driver_id = res.driver_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY r.year, d.driver_id, d.forename, d.surname
ORDER BY r.year DESC, avg_vs_race_field_ms;

-- fastest_pit_stops
SELECT
    r.year,
    r.race_name,
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    ps.stop AS stop_number,
    ps.lap,
    ps.duration,
    ps.milliseconds
FROM pit_stops ps
JOIN races   r   ON ps.race_id  = r.race_id
JOIN drivers d   ON ps.driver_id = d.driver_id
JOIN results res ON ps.race_id  = res.race_id AND ps.driver_id = res.driver_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
ORDER BY ps.milliseconds
LIMIT 10;

-- championship_progression
WITH scored AS (
    SELECT race_id, constructor_id, points FROM results
    UNION ALL
    SELECT race_id, constructor_id, points FROM sprint_results
),
by_round AS (
    SELECT r.race_id, r.year, r.round, r.race_name, s.constructor_id, SUM(s.points) AS points_gained
    FROM scored s
    JOIN races r ON s.race_id = r.race_id
    WHERE s.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
    GROUP BY r.race_id, r.year, r.round, r.race_name, s.constructor_id
)
SELECT
    b.race_id, b.year, b.round, b.race_name, b.points_gained,
    SUM(b.points_gained) OVER (PARTITION BY b.constructor_id, b.year ORDER BY b.round) AS points_accumulated,
    cs.position AS final_position
FROM by_round b
LEFT JOIN constructor_standings cs ON cs.race_id = b.race_id AND cs.constructor_id = b.constructor_id
ORDER BY b.year DESC, b.round;

-- driver_championship_battle
WITH scored AS (
    SELECT race_id, driver_id, constructor_id, points FROM results
    UNION ALL
    SELECT race_id, driver_id, constructor_id, points FROM sprint_results
),
by_round AS (
    SELECT r.race_id, r.year, r.round, r.race_name, s.driver_id, SUM(s.points) AS points_gained
    FROM scored s
    JOIN races r ON s.race_id = r.race_id
    WHERE s.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
    GROUP BY r.race_id, r.year, r.round, r.race_name, s.driver_id
)
SELECT
    b.race_id, b.year, b.round, b.race_name,
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    b.points_gained,
    SUM(b.points_gained) OVER (PARTITION BY b.driver_id, b.year ORDER BY b.round) AS points_accumulated,
    ds.position AS final_position
FROM by_round b
JOIN drivers d ON b.driver_id = d.driver_id
LEFT JOIN driver_standings ds ON ds.race_id = b.race_id AND ds.driver_id = b.driver_id
ORDER BY b.year DESC, b.round, points_accumulated DESC;

-- fastest_laps_analysis
SELECT
    r.year AS season,
    COALESCE(d.forename, '') || ' ' || COALESCE(d.surname, '') AS driver_name,
    COUNT(CASE WHEN res.fastest_lap_rank = 1 THEN 1 END) AS fastest_laps,
    COUNT(*) AS total_races,
    ROUND(COUNT(CASE WHEN res.fastest_lap_rank = 1 THEN 1 END) * 100.0 / COUNT(*), 2) AS fastest_lap_percentage
FROM results res
JOIN races   r ON res.race_id  = r.race_id
JOIN drivers d ON res.driver_id = d.driver_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY r.year, d.driver_id, d.forename, d.surname
HAVING COUNT(CASE WHEN res.fastest_lap_rank = 1 THEN 1 END) > 0
ORDER BY r.year DESC, fastest_laps DESC;

-- reliability_analysis
SELECT
    r.year AS season,
    COUNT(DISTINCT res.race_id) AS total_races,
    COUNT(*) AS entries,
    COUNT(CASE WHEN res.position_order = 999 AND res.position_text <> 'W' THEN 1 END) AS dnfs,
    ROUND(COUNT(CASE WHEN res.position_order = 999 AND res.position_text <> 'W' THEN 1 END) * 100.0 / COUNT(*), 2) AS dnf_percentage,
    COUNT(CASE WHEN res.position_order < 999 THEN 1 END) AS finishes,
    ROUND(COUNT(CASE WHEN res.position_order < 999 THEN 1 END) * 100.0 / COUNT(*), 2) AS finish_rate
FROM results res
JOIN races r ON res.race_id = r.race_id
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
  AND res.position_text <> 'W'
GROUP BY r.year
ORDER BY r.year DESC;

-- failure_modes
SELECT
    res.status,
    COUNT(*) AS occurrences,
    ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 2) AS percentage
FROM results res
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
GROUP BY res.status
ORDER BY occurrences DESC
LIMIT 10;

-- race_start_analysis
SELECT
    res.grid AS starting_position,
    COUNT(*) AS races_started,
    ROUND(AVG(CASE WHEN res.position_order < 999 THEN res.position_order END), 2) AS avg_finish_position,
    COUNT(CASE WHEN res.position = 1  THEN 1 END) AS wins,
    COUNT(CASE WHEN res.position <= 3 THEN 1 END) AS podiums,
    ROUND(AVG(CASE WHEN res.position_order < 999
                   THEN CAST(res.grid AS INTEGER) - CAST(res.position_order AS INTEGER) END), 2) AS avg_positions_gained
FROM results res
WHERE res.constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
  AND res.grid > 0
  AND res.position IS NOT NULL
GROUP BY res.grid
ORDER BY res.grid;

-- key_performance_indicators
WITH entries AS (
    SELECT race_id, position, position_order, position_text, points
    FROM results
    WHERE constructor_id IN (SELECT constructor_id FROM constructors WHERE constructor_ref IN ('red_bull'))
)
SELECT 'Total Races' AS metric, COUNT(DISTINCT race_id) AS value FROM entries
UNION ALL
SELECT 'Total Wins', COUNT(*) FROM entries WHERE position = 1
UNION ALL
SELECT 'Total Podiums', COUNT(*) FROM entries WHERE position <= 3
UNION ALL
SELECT 'Total Points', SUM(points) FROM entries
UNION ALL
SELECT 'Average Finish Position', ROUND(AVG(CASE WHEN position_order < 999 THEN position_order END), 2) FROM entries
UNION ALL
SELECT 'Win Rate %', ROUND(COUNT(CASE WHEN position = 1 THEN 1 END) * 100.0 / COUNT(DISTINCT race_id), 2) FROM entries
UNION ALL
SELECT 'DNF Rate %', ROUND(COUNT(CASE WHEN position_order = 999 AND position_text <> 'W' THEN 1 END) * 100.0
             / COUNT(CASE WHEN position_text <> 'W' THEN 1 END), 2) FROM entries;
