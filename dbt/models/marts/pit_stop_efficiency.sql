-- Pit lane time depends mostly on the circuit, so each stop is compared with its own race.
-- The 15-60 s window mirrors PIT_STOP_MIN_MS and PIT_STOP_MAX_MS in scripts/analytics.py.
with valid as (
    select
        race_id,
        driver_id,
        milliseconds,
        milliseconds - median(milliseconds) over (partition by race_id) as vs_field_ms
    from {{ ref('stg_pit_stops') }}
    where milliseconds between 15000 and 60000
)
select
    r.season,
    d.driver_name,
    count(*)                             as total_stops,
    min(v.milliseconds)                  as fastest_ms,
    round(avg(v.milliseconds), 0)        as avg_ms,
    round(median(v.vs_field_ms), 0)      as median_vs_field_ms,
    round(stddev(v.vs_field_ms), 0)      as stddev_vs_field_ms
from valid v
join {{ ref('stg_races') }}     r   on v.race_id  = r.race_id
join {{ ref('stg_drivers') }}   d   on v.driver_id = d.driver_id
join {{ source('f1_raw', 'results') }} res
    on v.race_id = res.race_id and v.driver_id = res.driver_id
where res.constructor_id in (
    select constructor_id from {{ source('f1_raw', 'constructors') }}
    where constructor_ref = '{{ var('team_ref') }}'
)
group by r.season, d.driver_id, d.driver_name
order by r.season desc, median_vs_field_ms
