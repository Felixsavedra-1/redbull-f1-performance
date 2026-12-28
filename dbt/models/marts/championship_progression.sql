with scored as (
    select race_id, constructor_id, points from {{ source('f1_raw', 'results') }}
    union all
    select race_id, constructor_id, points from {{ source('f1_raw', 'sprint_results') }}
),
by_round as (
    select r.race_id, r.season, r.round, r.race_name, s.constructor_id, sum(s.points) as points_gained
    from scored s
    join {{ ref('stg_races') }} r on s.race_id = r.race_id
    join {{ source('f1_raw', 'constructors') }} con on s.constructor_id = con.constructor_id
    where con.constructor_ref = '{{ var('team_ref') }}'
    group by all
)
select
    b.season,
    b.round,
    b.race_name,
    b.points_gained,
    sum(b.points_gained) over (partition by b.season order by b.round) as points_accumulated,
    cs.position as final_position
from by_round b
left join {{ ref('stg_constructor_standings') }} cs
    on cs.race_id = b.race_id and cs.constructor_id = b.constructor_id
order by b.season desc, b.round
