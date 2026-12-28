import base64
import json
import logging
import os
import sys
from datetime import datetime, timezone
from typing import NamedTuple

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.offline import get_plotlyjs_version
from sqlalchemy import text
from sqlalchemy.engine import Engine

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from analytics import (
    MIN_RACES, clean_laps, dnf_by_team, dnf_rate_model, pit_lane_by_team, pit_stop_efficiency,
    pit_strategy, points_by_team, qualifying_gap, qualifying_gap_by_race, race_pace,
    race_pace_by_race, race_pace_gap, round_by_round, stationary_stops, teammate_qualifying,
    teammate_qualifying_by_race, teammate_race_pace, tyre_wear_by_team,
)
from constants import DNF_POSITION_ORDER

logger = logging.getLogger("f1_analytics")

_LOGO_PATH = os.path.normpath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "redbullracinglogo.jpg")
)

_BG         = "#000000"
_GRID       = "rgba(255,255,255,0.10)"
_GRID_SOFT  = "rgba(255,255,255,0.05)"
_ZERO_LINE  = "rgba(255,255,255,0.14)"
_TICK       = "#6A7176"
_FONT_COLOR = "#ECE5D5"
_FONT       = "'Inter', 'Helvetica Neue', Arial, sans-serif"
_MONO       = "'Space Mono', 'SFMono-Regular', Menlo, monospace"
_ACCENT     = "#B3122B"
_ACCENT_HI  = "#D6203F"
_ACCENT_DIM = "#3A1A1F"
_NEUTRAL    = "#9DA3A8"
_NEUTRAL_DIM = "#6A7176"
_POSITIVE   = "#1E41FF"
_SPIKE      = "#6A7176"
_TEAM       = "#4C6BFF"

# Palette slots are reused only by drivers who never shared a season, so team-mates
# are always distinguishable (e.g. 2016 Ricciardo/Kvyat/Verstappen, 2019 Gasly/Albon).
_DRIVER_COLORS = {
    "Verstappen": "#B3122B",
    "Ricciardo":  "#ECE5D5",
    "Kvyat":      "#6A7176",
    "Gasly":      "#9DA3A8",
    "Albon":      "#1E41FF",
    "Pérez":      "#ECE5D5",
    "Tsunoda":    "#9DA3A8",
    "Lawson":     "#1E41FF",
    "Hadjar":     "#ECE5D5",
}
_FALLBACK_COLORS = ["#B3122B", "#ECE5D5", "#9DA3A8", "#1E41FF", "#6A7176"]


def _driver_color(name: str, idx: int) -> str:
    for surname, color in _DRIVER_COLORS.items():
        if surname in name:
            return color
    return _FALLBACK_COLORS[idx % len(_FALLBACK_COLORS)]


def _source(*path: str) -> str:
    with open(os.path.join(SCRIPT_DIR, *path), encoding="utf-8") as fh:
        return fh.read()


_HTML_TEMPLATE = (
    _source("dashboard_template.html")
    .replace("GAME_F1FX_JS", _source("game", "f1fx.js"))
    .replace("GAME_MAIN_JS", _source("game", "game.js"))
)


def _axis_2d(title: str = "") -> dict:
    return dict(
        title=dict(text=title, font=dict(color=_TICK, family=_MONO, size=9)),
        gridcolor=_GRID_SOFT,
        griddash="dot",
        zerolinecolor=_ZERO_LINE,
        tickfont=dict(color=_TICK, family=_MONO, size=9),
        ticks="outside",
        ticklen=4,
        tickcolor=_GRID,
        showline=True,
        linecolor=_GRID,
        linewidth=1,
        showgrid=True,
        showspikes=True,
        spikecolor=_SPIKE,
        spikethickness=1,
        spikedash="solid",
        spikemode="across",
    )


def _layout_2d(xaxis_title: str = "", yaxis_title: str = "",
               height: int = 420, hovermode: str = "x unified") -> go.Layout:
    return go.Layout(
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        xaxis=_axis_2d(xaxis_title),
        yaxis=_axis_2d(yaxis_title),
        font=dict(family=_FONT, color=_FONT_COLOR),
        margin=dict(l=52, r=20, t=32, b=44),
        height=height,
        showlegend=True,
        legend=dict(
            orientation="h",
            x=1, xanchor="right",
            y=1.0, yanchor="bottom",
            font=dict(family=_MONO, color=_NEUTRAL, size=10),
            bgcolor="rgba(8,7,6,0)",
            borderwidth=0,
        ),
        hovermode=hovermode,
        hoverdistance=80,
        spikedistance=400,
        hoverlabel=dict(
            bgcolor="rgba(11,10,8,.96)",
            bordercolor=_GRID,
            font=dict(family=_MONO, size=11, color=_FONT_COLOR),
            namelength=-1,
        ),
    )


def _hex_to_rgba(hex_color: str, alpha: float) -> str:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return f"rgba({r},{g},{b},{alpha})"


def _line(x, y, color, *, name=None, width=2.0, shape="spline",
          marker=None, hovertemplate=None) -> go.Scatter:
    return go.Scatter(
        x=x, y=y,
        mode="lines+markers" if marker else "lines",
        name=name, line=dict(color=color, width=width, shape=shape),
        marker=marker,
        hovertemplate=hovertemplate,
        showlegend=name is not None,
    )


def _standings_df(engine: Engine) -> pd.DataFrame:
    """Official end-of-season constructors' standings: year | constructor_ref | team | points | position."""
    sql = """
    SELECT ra.year, c.constructor_ref, c.constructor_name AS team, cs.points,
           CAST(cs.position AS INTEGER) AS position
    FROM constructor_standings cs
    JOIN constructors c ON cs.constructor_id = c.constructor_id
    JOIN races ra       ON cs.race_id        = ra.race_id
    WHERE ra.round = (SELECT MAX(r2.round) FROM races r2
                      JOIN constructor_standings s2 ON s2.race_id = r2.race_id
                      WHERE r2.year = ra.year)
    ORDER BY ra.year, position
    """
    with engine.connect() as conn:
        return pd.read_sql(text(sql), conn)


def _source_note(engine: Engine) -> str:
    sql = """
    SELECT MIN(ra.year), MAX(ra.year), COUNT(DISTINCT ra.race_id),
           MAX(ra.race_date)
    FROM races ra WHERE EXISTS (SELECT 1 FROM results r WHERE r.race_id = ra.race_id)
    """
    with engine.connect() as conn:
        first, last, n, last_date = conn.execute(text(sql)).fetchone()
        last_name = conn.execute(
            text("SELECT race_name FROM races WHERE race_date = :d"), {"d": last_date}
        ).scalar() if last_date else None
        lapped = conn.execute(text(
            "SELECT DISTINCT ra.year FROM laps l JOIN races ra ON l.race_id = ra.race_id ORDER BY ra.year")).scalars().all()
    if not n:
        return "Source: Jolpica-F1"
    when = str(last_date)[:10]
    laps = f" &middot; Laps: OpenF1 {', '.join(map(str, lapped))}" if lapped else ""
    return f"Source: Jolpica-F1 (Ergast) &middot; {first}&ndash;{last} &middot; {n} races &middot; through {last_name} {when}{laps}"


def _fmt_pts(v: float) -> str:
    return f"{v:g}"


def _gp_ticks(fig: go.Figure, df: pd.DataFrame) -> None:
    """Label a single season's round axis with Grand Prix names instead of numbers."""
    names = df.drop_duplicates("round").sort_values("round")
    fig.update_xaxes(
        tickvals=names["round"].tolist(),
        ticktext=[n.replace(" Grand Prix", "") for n in names["race_name"]],
        tickangle=-45, tickfont=dict(size=8), title_text="",
    )


def chart_championship_2d(traj_df: pd.DataFrame) -> go.Figure:
    """Cumulative points per round, latest season, with wins marked."""
    if traj_df.empty:
        return go.Figure(layout=_layout_2d(xaxis_title="ROUND", yaxis_title="POINTS", height=460))

    latest = int(traj_df["year"].max())
    df = traj_df[traj_df["year"] == latest].sort_values("round")
    layout = _layout_2d(
        xaxis_title="ROUND",
        yaxis_title="POINTS",
        height=460,
    )
    fig = go.Figure(layout=layout)

    for i, (driver, g) in enumerate(df.groupby("driver")):
        color = _driver_color(driver, i)
        surname = driver.split()[-1]

        fig.add_trace(go.Scatter(
            x=g["round"], y=g["points"],
            mode="none",
            fill="tozeroy",
            fillgradient=dict(
                type="vertical",
                colorscale=[[0.0, _hex_to_rgba(color, 0.0)],
                            [1.0, _hex_to_rgba(color, 0.16)]],
            ),
            showlegend=False,
            hoverinfo="skip",
        ))
        fig.add_trace(_line(
            g["round"], g["points"], color,
            name=surname,
            marker=dict(size=6, color=color, line=dict(color="#0B0A08", width=1)),
            hovertemplate=f"<b>{surname}</b>  %{{y}} pts<extra></extra>",
        ))

        wins = g[g["position"] == 1]
        if not wins.empty:
            fig.add_trace(go.Scatter(
                x=wins["round"], y=wins["points"],
                mode="markers",
                name=f"{surname} win glow",
                marker=dict(symbol="circle", size=22,
                            color="rgba(255,255,255,0.18)"),
                showlegend=False, hoverinfo="skip",
            ))
            fig.add_trace(go.Scatter(
                x=wins["round"], y=wins["points"],
                mode="markers",
                name=f"{surname} win",
                marker=dict(
                    symbol="star-diamond", size=12,
                    color="#ECE5D5",
                    line=dict(color="#0B0A08", width=1),
                ),
                showlegend=False,
                hovertemplate=f"<b>{surname}</b>  WIN  %{{y}} pts<extra></extra>",
            ))

        last = g.sort_values("round").iloc[-1]
        fig.add_annotation(
            x=last["round"], y=last["points"],
            text=f" {_fmt_pts(last['points'])}",
            font=dict(color=color, family=_FONT, size=10),
            showarrow=False, xanchor="left",
        )

    _gp_ticks(fig, traj_df[traj_df["year"] == latest])
    fig.update_layout(margin=dict(b=70))
    return fig


def chart_positions_bump_2d(traj_df: pd.DataFrame) -> go.Figure:
    """Finishing position per round, latest season."""
    if traj_df.empty:
        layout = _layout_2d(xaxis_title="ROUND", yaxis_title="FINISH", height=420)
        layout.yaxis.update(autorange="reversed", dtick=5)
        return go.Figure(layout=layout)

    latest = int(traj_df["year"].max())
    df = traj_df[(traj_df["year"] == latest) & (traj_df["position"] < DNF_POSITION_ORDER)].sort_values("round")
    layout = _layout_2d(
        xaxis_title="ROUND",
        yaxis_title="FINISH",
        height=420,
    )
    layout.yaxis.update(autorange="reversed", dtick=5)
    fig = go.Figure(layout=layout)

    fig.add_hrect(y0=0.5, y1=1.5, fillcolor="rgba(179,18,43,0.10)", layer="below", line_width=0)
    fig.add_hrect(y0=0.5, y1=3.5, fillcolor="rgba(255,255,255,0.04)", layer="below", line_width=0)

    for i, (driver, g) in enumerate(df.groupby("driver")):
        color = _driver_color(driver, i)
        fig.add_trace(_line(
            g["round"], g["position"], color,
            name=driver.split()[-1], shape="linear",
            marker=dict(size=7, color=color, line=dict(color="#0B0A08", width=1.5)),
            hovertemplate="<b>%{fullData.name}</b>  P%{y}<extra></extra>",
        ))
    _gp_ticks(fig, traj_df[traj_df["year"] == latest])
    fig.update_layout(margin=dict(b=70))
    return fig


def chart_points_gap_2d(traj_df: pd.DataFrame) -> go.Figure:
    """Points gap between the season's top two drivers; positive means the season leader is
    ahead. The line takes the colour of whoever leads at that round."""
    layout = _layout_2d(
        xaxis_title="ROUND",
        yaxis_title="GAP (PTS)",
        height=420,
        hovermode="closest",
    )
    fig = go.Figure(layout=layout)

    if traj_df.empty:
        return fig

    latest = int(traj_df["year"].max())
    df = traj_df[traj_df["year"] == latest].sort_values("round")
    drivers = df["driver"].unique()
    if len(drivers) < 2:
        return fig

    pivot = df.pivot_table(index="round", columns="driver", values="points", aggfunc="last").ffill()
    total_pts = df.groupby("driver")["points"].max()
    sorted_drivers = total_pts.sort_values(ascending=False).index.tolist()
    d_a = next((d for d in sorted_drivers if d in pivot.columns), None)
    remaining = [d for d in sorted_drivers if d in pivot.columns and d != d_a]
    d_b = remaining[0] if remaining else None
    if d_a is None or d_b is None:
        return fig

    both = pivot[[d_a, d_b]].dropna()
    if both.empty:
        return fig
    rounds = both.index.tolist()
    gap = (both[d_a] - both[d_b]).tolist()
    color_a = _POSITIVE
    color_b = _ACCENT
    surname_a = d_a.split()[-1]
    surname_b = d_b.split()[-1]

    fig.add_hline(y=0, line=dict(color=_ZERO_LINE, width=1.5, dash="dot"))

    pos_gap = [g if g >= 0 else 0 for g in gap]
    neg_gap = [g if g < 0 else 0 for g in gap]
    fig.add_trace(go.Scatter(
        x=rounds, y=pos_gap,
        mode="none", fill="tozeroy",
        fillcolor=_hex_to_rgba(color_a, 0.14),
        showlegend=False, hoverinfo="skip",
    ))
    fig.add_trace(go.Scatter(
        x=rounds, y=neg_gap,
        mode="none", fill="tozeroy",
        fillcolor=_hex_to_rgba(color_b, 0.14),
        showlegend=False, hoverinfo="skip",
    ))

    leader_color = color_a if gap[0] >= 0 else color_b
    seg_x: list = [rounds[0]]
    seg_y: list = [gap[0]]
    for i in range(1, len(gap)):
        cur_color = color_a if gap[i] >= 0 else color_b
        if cur_color != leader_color:
            seg_x.append(rounds[i])
            seg_y.append(gap[i])
            fig.add_trace(go.Scatter(
                x=seg_x, y=seg_y,
                mode="lines",
                line=dict(color=leader_color, width=2.5, shape="hv"),
                showlegend=False, hoverinfo="skip",
            ))
            seg_x = [rounds[i - 1], rounds[i]]
            seg_y = [gap[i - 1], gap[i]]
            leader_color = cur_color
        else:
            seg_x.append(rounds[i])
            seg_y.append(gap[i])
    fig.add_trace(go.Scatter(
        x=seg_x, y=seg_y,
        mode="lines",
        line=dict(color=leader_color, width=2.5, shape="hv"),
        showlegend=False, hoverinfo="skip",
    ))

    fig.add_trace(go.Scatter(
        x=rounds, y=gap,
        mode="markers",
        name=f"{surname_a} vs {surname_b}",
        marker=dict(
            size=7,
            color=[color_a if g >= 0 else color_b for g in gap],
            line=dict(color="#0B0A08", width=1),
        ),
        customdata=[[surname_a if g >= 0 else surname_b, _fmt_pts(abs(g))] for g in gap],
        hovertemplate=(
            "<b>R%{x}</b>  %{customdata[0]} leads by %{customdata[1]} pts<extra></extra>"
        ),
    ))

    final_gap = gap[-1]
    final_round = rounds[-1]
    leader_name = surname_a if final_gap >= 0 else surname_b
    leader_col = color_a if final_gap >= 0 else color_b
    fig.add_annotation(
        x=final_round, y=final_gap,
        text=f"  {leader_name} +{_fmt_pts(abs(final_gap))} pts",
        font=dict(color=leader_col, family=_FONT, size=10),
        showarrow=True, arrowcolor=leader_col, arrowwidth=1,
        arrowhead=0, ax=20, ay=-20,
        xanchor="left",
    )

    fig.add_annotation(
        x=0.98, y=0.93, xref="paper", yref="paper",
        text=f"↑ {surname_a} leads",
        font=dict(color=color_a, family=_FONT, size=9),
        showarrow=False, xanchor="right",
    )
    fig.add_annotation(
        x=0.98, y=0.07, xref="paper", yref="paper",
        text=f"↓ {surname_b} leads",
        font=dict(color=color_b, family=_FONT, size=9),
        showarrow=False, xanchor="right",
    )
    _gp_ticks(fig, df)
    fig.update_layout(margin=dict(b=70))
    return fig


def chart_heatmap_2d(traj_df: pd.DataFrame) -> go.Figure:
    """Finish position per driver per Grand Prix. One season: columns are Grand Prix names;
    several: one tick per season. Unclassified finishes are drawn as crimson DNF cells."""
    single = traj_df["year"].nunique() == 1
    layout = _layout_2d(xaxis_title="" if single else "SEASON", height=400, hovermode="closest")
    fig = go.Figure(layout=layout)
    fig.update_layout(yaxis_showgrid=False)
    if traj_df.empty:
        return fig

    df = traj_df.copy()
    df["col"] = df["year"].astype(str) + "·R" + df["round"].astype(str).str.zfill(2)
    cols = sorted(df["col"].unique())
    rows = sorted(df["driver"].unique(), key=lambda d: d.split()[-1])
    gp = dict(zip(df["col"], df["race_name"]))

    def grid(mask, value):
        g = df[mask].pivot_table(index="driver", columns="col", values=value, aggfunc="first")
        return g.reindex(index=rows, columns=cols)

    finished = df["position"] < DNF_POSITION_ORDER
    pos = grid(finished, "position").clip(upper=20)
    dnf = grid(~finished, "position").notna().astype(float).where(lambda m: m > 0)
    hover = [[gp[c] for c in cols] for _ in rows]

    fig.add_trace(go.Heatmap(
        z=pos.values, x=cols, y=rows, customdata=hover,
        colorscale=[[0.00, "#1E41FF"], [0.22, "#9DA3A8"], [0.55, "#6A7176"],
                    [0.80, "#2A2826"], [1.00, "#161412"]],
        zmin=1, zmax=20, showscale=True,
        colorbar=dict(
            title=dict(text="POS", font=dict(family=_FONT, color=_TICK, size=9)),
            tickfont=dict(family=_FONT, color=_TICK, size=8),
            thickness=10, len=0.8,
        ),
        xgap=2, ygap=2,
        hovertemplate="<b>%{y}</b><br>%{customdata}<br>P%{z}<extra></extra>",
    ))
    fig.add_trace(go.Heatmap(
        z=dnf.values, x=cols, y=rows, customdata=hover,
        colorscale=[[0, _ACCENT_HI], [1, _ACCENT_HI]], showscale=False,
        xgap=2, ygap=2,
        hovertemplate="<b>%{y}</b><br>%{customdata}<br>DNF<extra></extra>",
    ))

    fig.update_layout(margin=dict(l=100, r=24, t=20, b=70 if single else 44))
    if single:
        fig.update_xaxes(tickvals=cols, ticktext=[gp[c].replace(" Grand Prix", "") for c in cols],
                         tickangle=-45, tickfont=dict(size=8), showspikes=False)
    else:
        starts = [next(c for c in cols if c.startswith(str(y))) for y in sorted(df["year"].unique())]
        fig.update_xaxes(tickvals=starts, ticktext=[c[:4] for c in starts], tickangle=0, showspikes=False)
    return fig


def chart_grid_finish_2d(df: pd.DataFrame) -> go.Figure:
    """Grid vs finish, coloured by places gained or lost, with one least-squares trend line."""
    layout = _layout_2d(xaxis_title="GRID POSITION", yaxis_title="FINISH POSITION", height=440, hovermode="closest")
    fig = go.Figure(layout=layout)
    if df.empty:
        return fig

    mx = int(max(df["grid"].max(), df["finish"].max())) + 1
    fig.add_trace(go.Scatter(x=[1, mx], y=[1, mx], mode="lines", name="Grid = finish",
                             line=dict(color=_NEUTRAL_DIM, width=1), hoverinfo="skip"))
    delta = df["grid"] - df["finish"]
    for mask, name, color in ((delta > 0, "Gained places", _TEAM), (delta < 0, "Lost places", _ACCENT_HI),
                              (delta == 0, "Held position", _NEUTRAL)):
        g = df[mask]
        fig.add_trace(go.Scatter(
            x=g["grid"], y=g["finish"], mode="markers", name=name,
            marker=dict(size=8, color=color, opacity=0.6),
            customdata=list(zip(g["driver"].map(_surname), g["race_name"], g["year"], delta[mask])),
            hovertemplate=("<b>%{customdata[0]}</b>  %{customdata[1]} %{customdata[2]}<br>"
                           "Grid P%{x} → Finish P%{y}  (%{customdata[3]:+d})<extra></extra>"),
        ))
    if len(df) >= 10 and df["grid"].nunique() > 1:
        slope, intercept = np.polyfit(df["grid"], df["finish"], 1)
        ends = np.array([df["grid"].min(), df["grid"].max()])
        fig.add_trace(go.Scatter(x=ends, y=slope * ends + intercept, mode="lines", name="Trend",
                                 line=dict(color=_FONT_COLOR, width=2), hoverinfo="skip"))
    fig.update_yaxes(range=[mx, 0], zeroline=False)
    fig.update_xaxes(range=[0, mx], zeroline=False)
    return fig


_TEAM_FIELD = "#6A7176"
_RIVAL_COLORS = {"mercedes": "#2E9E8F", "ferrari": "#D6203F", "mclaren": "#C98A2B"}
_CAUSES = [
    ("mechanical", "Mechanical", "#C98A2B"),
    ("crash", "Crash", _ACCENT_HI),
    ("other", "Other", "#2E9E8F"),
    ("unrecorded", "Cause not recorded", _TEAM_FIELD),
]


def _surname(driver: str) -> str:
    return driver.split()[-1]


def _short_team(name: str) -> str:
    return name.replace(" F1 Team", "")


def _ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def _end_labels(fig: go.Figure, items: list[tuple], lo: float, hi: float, reverse: bool = False) -> None:
    """Name lines at their right-hand end, nudged apart where they finish close together.
    items: (x, y, text, bold). Fixes the y range to [lo, hi] so the nudging is exact."""
    margin = fig.layout.margin
    px = (fig.layout.height - margin.t - margin.b) / (hi - lo) * (-1 if reverse else 1)
    last = None
    for x, y, label, bold in sorted(items, key=lambda i: i[1] * px):
        want = y * px
        at = want if last is None else max(want, last + 14)
        last = at
        fig.add_annotation(
            x=x, y=y, yshift=at - want, text=f"<b>{label}</b>" if bold else label,
            font=dict(color=_FONT_COLOR if bold else _NEUTRAL, family=_FONT, size=11 if bold else 10),
            showarrow=False, xanchor="left", xshift=8,
        )
    fig.update_yaxes(range=[hi, lo] if reverse else [lo, hi])


def chart_points_race_2d(points: pd.DataFrame, team_refs: list[str]) -> go.Figure:
    """Every team's running points total for one season, the chosen team highlighted."""
    fig = go.Figure(layout=_layout_2d(yaxis_title="POINTS", height=460, hovermode="closest"))
    fig.update_layout(showlegend=False, margin=dict(r=130, b=70))
    finals = points.groupby("constructor_ref")["points"].max().sort_values(ascending=False)
    named = set(finals.index[:4]) | set(team_refs)
    ends = []
    for ref in finals.index[::-1]:
        g = points[points["constructor_ref"] == ref].sort_values("round")
        ours, name = ref in team_refs, _short_team(g["team"].iloc[0])
        fig.add_trace(_line(
            g["round"], g["points"],
            _TEAM if ours else _RIVAL_COLORS.get(ref, _hex_to_rgba(_NEUTRAL, 0.7 if ref in named else 0.3)),
            name=name, width=3 if ours else 1.5, shape="linear",
            hovertemplate=f"<b>{name}</b>  %{{y:g}} pts<extra></extra>",
        ))
        if ref in named:
            ends.append((g["round"].iloc[-1], g["points"].iloc[-1], f"{name} {finals[ref]:g}", ours))
    _end_labels(fig, ends, 0, max(finals.max(), 1) * 1.06)
    _gp_ticks(fig, points)
    fig.update_xaxes(range=[points["round"].min(), points["round"].max()])
    return fig


def chart_season_points_2d(standings: pd.DataFrame, team_refs: list[str]) -> go.Figure:
    """Official points per season with the championship finish, against the best other team."""
    fig = go.Figure(layout=_layout_2d(xaxis_title="SEASON", yaxis_title="POINTS", height=460, hovermode="closest"))
    ours = standings["constructor_ref"].isin(team_refs)
    cs, rival = standings[ours], standings[~ours].sort_values("position").drop_duplicates("year")
    fig.add_trace(go.Bar(
        x=cs["year"], y=cs["points"], name=_short_team(cs["team"].iloc[-1]), marker=dict(color=_TEAM),
        text=[f"P{p}" for p in cs["position"]], textposition="inside", insidetextanchor="start",
        textfont=dict(family=_MONO, size=11, color="#FFFFFF"), textangle=0, customdata=cs["position"],
        hovertemplate="<b>%{fullData.name}</b>  %{x}<br>%{y:g} pts · P%{customdata}<extra></extra>",
    ))
    fig.add_trace(go.Scatter(
        x=rival["year"], y=rival["points"], name="Best other team", mode="markers",
        marker=dict(symbol="line-ew-open", size=26, color=_FONT_COLOR, line=dict(width=3)),
        customdata=list(zip(rival["team"].map(_short_team), rival["position"])),
        hovertemplate="<b>%{customdata[0]}</b>  %{x}<br>%{y:g} pts · P%{customdata[1]}<extra></extra>",
    ))
    fig.update_xaxes(dtick=1, showspikes=False)
    fig.update_yaxes(showspikes=False)
    fig.update_layout(bargap=0.35)
    return fig


def chart_gap_trend_2d(gap: pd.DataFrame, team_refs: list[str], axis: str) -> go.Figure:
    """Median gap to the fastest car by season for the teams that have been there throughout."""
    fig = go.Figure(layout=_layout_2d(xaxis_title="SEASON", yaxis_title=axis, height=420,
                                      hovermode="closest"))
    fig.update_layout(showlegend=False, margin=dict(r=104))
    latest = gap[gap["year"] == gap["year"].max()].sort_values("rank")
    seasons = gap.groupby("constructor_ref")["year"].nunique()
    always = [r for r in latest["constructor_ref"] if seasons[r] == gap["year"].nunique()]
    shown = [r for r in always if r not in team_refs][:3] + [r for r in team_refs if r in seasons]
    ends = []
    for ref in shown:
        g, ours = gap[gap["constructor_ref"] == ref], ref in team_refs
        name = _short_team(g["team"].iloc[-1])
        if ours:
            fig.add_trace(go.Scatter(
                x=[*g["year"], *g["year"][::-1]], y=[*g["ci_upper"], *g["ci_lower"][::-1]],
                fill="toself", fillcolor=_hex_to_rgba(_TEAM, 0.16), mode="none",
                showlegend=False, hoverinfo="skip",
            ))
        color = _TEAM if ours else _RIVAL_COLORS.get(ref, _NEUTRAL)
        fig.add_trace(go.Scatter(
            x=g["year"], y=g["median"], mode="lines+markers", name=name,
            line=dict(color=color, width=3.5 if ours else 1.5), marker=dict(size=8 if ours else 5, color=color),
            customdata=g[["rank", "teams", "ci_lower", "ci_upper"]].values,
            hovertemplate=(f"<b>{name}</b>  %{{x}}<br>%{{y:.2f}}% off the fastest car<br>"
                           "95% interval %{customdata[2]:.2f} to %{customdata[3]:.2f}<br>"
                           "%{customdata[0]:.0f} of %{customdata[1]:.0f} teams<extra></extra>"),
        ))
        ends.append((g["year"].iloc[-1], g["median"].iloc[-1], name, ours))
    top = max(gap[gap["constructor_ref"].isin(shown)]["median"].max(),
              gap[gap["constructor_ref"].isin(team_refs)]["ci_upper"].max())
    _end_labels(fig, ends, -0.08, top * 1.05, reverse=True)
    fig.update_xaxes(dtick=1, range=[gap["year"].min() - 0.3, gap["year"].max() + 0.1])
    return fig


def chart_gap_race_2d(gaps: pd.DataFrame, team_refs: list[str], axis: str, off: str) -> go.Figure:
    """The team's gap to the fastest car at each Grand Prix of one season."""
    g = gaps[gaps["constructor_ref"].isin(team_refs)]
    fig = go.Figure(layout=_layout_2d(yaxis_title=axis, height=420, hovermode="closest"))
    fig.update_layout(showlegend=False, margin=dict(b=70))
    if g.empty:
        return fig
    mid = g["gap_pct"].median()
    fig.add_hline(y=mid, line=dict(color=_NEUTRAL, width=1), annotation=dict(
        text=f"median {mid:.2f}%", font=dict(size=10, color=_NEUTRAL)), annotation_position="top left")
    fig.add_trace(go.Scatter(
        x=g["round"], y=g["gap_pct"], mode="lines+markers", customdata=g["race_name"],
        line=dict(color=_TEAM, width=2), marker=dict(size=8, color=_TEAM),
        hovertemplate=f"<b>%{{customdata}}</b><br>%{{y:.2f}}% off {off}<extra></extra>",
    ))
    fig.update_yaxes(autorange="reversed")
    _gp_ticks(fig, g)
    return fig


def chart_interval_bars_2d(df: pd.DataFrame, labels: list[str], ours: list[bool], *, axis: str,
                           fmt: str, unit: str, count: str) -> go.Figure:
    """One bar per row at the median with its 95% bootstrap interval, first row on top."""
    fig = go.Figure(layout=_layout_2d(xaxis_title=axis, height=max(240, 34 * len(df) + 100), hovermode="closest"))
    fig.update_layout(showlegend=False, margin=dict(l=10, r=24, t=16), bargap=0.4)
    fig.add_trace(go.Bar(
        x=df["median"], y=labels, orientation="h",
        marker=dict(color=[_TEAM if o else _TEAM_FIELD for o in ours]),
        error_x=dict(type="data", symmetric=False, array=df["ci_upper"] - df["median"],
                     arrayminus=df["median"] - df["ci_lower"], color=_FONT_COLOR, thickness=1.2, width=4),
        customdata=df[["ci_lower", "ci_upper", "n", "n_races"]].values,
        hovertemplate=(f"<b>%{{y}}</b>  %{{x:{fmt}}}{unit}<br>"
                       f"95% interval %{{customdata[0]:{fmt}}} to %{{customdata[1]:{fmt}}}{unit}<br>"
                       f"%{{customdata[2]:.0f}} {count}, %{{customdata[3]:.0f}} races<extra></extra>"),
    ))
    fig.add_vline(x=0, line=dict(color=_NEUTRAL, width=1))
    fig.update_yaxes(
        autorange="reversed", automargin=True, showgrid=False, showspikes=False, tickvals=labels,
        ticktext=[f"<b>{n}</b>" if o else n for n, o in zip(labels, ours)],
        tickfont=dict(family=_FONT, size=11, color=_FONT_COLOR))
    fig.update_xaxes(showspikes=False)
    return fig


def _team_bars(df: pd.DataFrame, team_refs: list[str], **kw) -> go.Figure:
    return chart_interval_bars_2d(df, [_short_team(t) for t in df["team"]],
                                  df["constructor_ref"].isin(team_refs).tolist(), **kw)


def chart_pit_trend_2d(pit: pd.DataFrame, team_refs: list[str]) -> go.Figure:
    """The team's median pit lane time against the field, season by season, with its rank."""
    g = pit[pit["constructor_ref"].isin(team_refs)]
    fig = go.Figure(layout=_layout_2d(xaxis_title="SEASON", yaxis_title="SECONDS VS FIELD", height=360,
                                      hovermode="closest"))
    fig.update_layout(showlegend=False, bargap=0.4)
    fig.add_trace(go.Bar(
        x=g["year"], y=g["median"], marker=dict(color=_TEAM),
        error_y=dict(type="data", symmetric=False, array=g["ci_upper"] - g["median"],
                     arrayminus=g["median"] - g["ci_lower"], color=_FONT_COLOR, thickness=1.2, width=4),
        customdata=g[["rank", "teams", "ci_lower", "ci_upper", "n"]].values,
        hovertemplate=("<b>%{x}</b>  %{y:+.2f} s<br>95% interval %{customdata[2]:+.2f} to %{customdata[3]:+.2f} s<br>"
                       "%{customdata[0]:.0f} of %{customdata[1]:.0f} teams, %{customdata[4]:.0f} stops<extra></extra>"),
    ))
    for row in g.itertuples(index=False):
        fig.add_annotation(x=row.year, y=max(row.ci_upper, 0), text=_ordinal(row.rank), yshift=11, showarrow=False,
                           font=dict(size=10, color=_FONT_COLOR, family=_FONT))
    fig.add_hline(y=0, line=dict(color=_NEUTRAL, width=1))
    fig.update_xaxes(dtick=1, showspikes=False)
    fig.update_yaxes(showspikes=False)
    return fig


def chart_teammate_race_2d(gaps: pd.DataFrame) -> go.Figure:
    """Qualifying gap between the two cars at each Grand Prix; up means the reference was quicker."""
    fig = go.Figure(layout=_layout_2d(yaxis_title="LAP TIME GAP (%)", height=420, hovermode="closest"))
    fig.update_layout(margin=dict(b=70), bargap=0.35)
    ref = gaps["teammate"].iloc[0].split()[-1]
    for ahead, name, color in ((True, f"{ref} quicker", _TEAM), (False, "Team-mate quicker", _ACCENT_HI)):
        g = gaps[(gaps["gap_pct"] >= 0) == ahead]
        fig.add_trace(go.Bar(
            x=g["round"], y=g["gap_pct"], name=name, marker=dict(color=color),
            customdata=list(zip(g["race_name"], g["driver"].str.split().str[-1], g["gap_pct"].abs())),
            hovertemplate=(f"<b>%{{customdata[0]}}</b><br>%{{customdata[1]}} %{{customdata[2]:.2f}}% "
                           f"{'slower' if ahead else 'quicker'} than {ref}<extra></extra>"),
        ))
    fig.add_hline(y=0, line=dict(color=_NEUTRAL, width=1))
    _gp_ticks(fig, gaps)
    fig.update_xaxes(showspikes=False)
    fig.update_yaxes(showspikes=False)
    return fig


def chart_dnf_causes_2d(df: pd.DataFrame, labels: list[str], ours: list[bool]) -> go.Figure:
    """Share of starts not finished, split by cause, with the 95% interval on the total."""
    fig = go.Figure(layout=_layout_2d(xaxis_title="SHARE OF STARTS NOT FINISHED",
                                      height=max(260, 34 * len(df) + 120), hovermode="closest"))
    fig.update_layout(barmode="stack", bargap=0.4, margin=dict(l=10, r=44, t=44))
    for col, name, color in _CAUSES:
        if df[col].sum():
            fig.add_trace(go.Bar(
                x=df[col] / df["races"], y=labels, orientation="h", name=name,
                marker=dict(color=color, line=dict(color="#0B0A08", width=2)), customdata=df[[col, "races"]].values,
                hovertemplate=f"<b>%{{y}}</b>  {name}<br>%{{customdata[0]}} of %{{customdata[1]}} starts<extra></extra>",
            ))
    fig.add_trace(go.Scatter(
        x=df["rate"], y=labels, mode="markers", marker=dict(size=10, color="rgba(0,0,0,0)"), showlegend=False,
        error_x=dict(type="data", symmetric=False, array=df["ci_upper"] - df["rate"],
                     arrayminus=df["rate"] - df["ci_lower"], color=_FONT_COLOR, thickness=1.2, width=4),
        customdata=df[["dnfs", "races", "ci_lower", "ci_upper"]].values,
        hovertemplate=("<b>%{y}</b>  %{customdata[0]:.0f} of %{customdata[1]:.0f} starts (%{x:.0%})<br>"
                       "95% interval %{customdata[2]:.0%} to %{customdata[3]:.0%}<extra></extra>"),
    ))
    for label, row in zip(labels, df.itertuples(index=False)):
        fig.add_annotation(x=row.ci_upper, y=label, text=f"{row.dnfs}/{row.races}", showarrow=False,
                           xanchor="left", xshift=6, font=dict(size=9, color=_NEUTRAL, family=_FONT))
    fig.update_yaxes(
        autorange="reversed", automargin=True, showgrid=False, showspikes=False, tickvals=labels,
        ticktext=[f"<b>{n}</b>" if o else n for n, o in zip(labels, ours)],
        tickfont=dict(family=_FONT, size=11, color=_FONT_COLOR))
    fig.update_xaxes(tickformat=".0%", rangemode="tozero", showspikes=False)
    return fig


_COMPOUND_COLORS = {
    "SOFT":         "#B3122B",
    "MEDIUM":       "#FFD700",
    "HARD":         "#ECE5D5",
    "INTERMEDIATE": "#9DA3A8",
    "WET":          "#6A7176",
}


def chart_pit_strategy_2d(stints: pd.DataFrame, ours: set[str]) -> go.Figure:
    """Every car's stints in one race, winner on top, coloured by tyre."""
    order = stints.drop_duplicates("driver")["driver"]
    fig = go.Figure(layout=_layout_2d(xaxis_title="LAP", height=26 * len(order) + 120, hovermode="closest"))
    fig.update_layout(barmode="overlay", bargap=0.3, margin=dict(l=10, r=24, t=48))
    for compound, color in _COMPOUND_COLORS.items():
        g = stints[stints["compound"] == compound]
        if g.empty:
            continue
        fig.add_trace(go.Bar(
            x=g["end_lap"] - g["start_lap"] + 1, base=g["start_lap"] - 1, y=g["driver"].map(_surname),
            orientation="h", name=compound.capitalize(),
            marker=dict(color=color, line=dict(color=_BG, width=2)),
            customdata=g[["stint", "start_lap", "end_lap"]].values,
            hovertemplate=(f"<b>%{{y}}</b>  stint %{{customdata[0]}}, {compound.lower()}<br>"
                           "Laps %{customdata[1]} to %{customdata[2]}<extra></extra>"),
        ))
    names = [_surname(d) for d in order]
    fig.update_yaxes(
        categoryorder="array", categoryarray=names[::-1], automargin=True, showgrid=False, showspikes=False,
        tickvals=names, ticktext=[f"<b>{n}</b>" if d in ours else n for d, n in zip(order, names)],
        tickfont=dict(family=_FONT, size=11, color=_FONT_COLOR))
    fig.update_xaxes(showspikes=False)
    return fig


_GAUGE_R = 50
_GAUGE_C = 2 * np.pi * _GAUGE_R


def _gauge_svg(pct: float, label: str) -> str:
    """A thin progress ring with a centred percentage. Renders filled so it reads
    correctly without JS; the live script resets it to empty and animates up."""
    pct = max(0.0, min(100.0, float(pct)))
    target_off = _GAUGE_C * (1 - pct / 100.0)
    return (
        '<div class="gauge">'
        '<div class="g-ring">'
        '<svg width="112" height="112" viewBox="0 0 124 124">'
        f'<circle class="g-track" cx="62" cy="62" r="{_GAUGE_R}" stroke-width="5"/>'
        f'<circle class="g-arc" cx="62" cy="62" r="{_GAUGE_R}" stroke-width="5"'
        f' stroke-dasharray="{_GAUGE_C:.2f}" stroke-dashoffset="{target_off:.2f}"'
        f' data-off="{target_off:.2f}" data-c="{_GAUGE_C:.2f}"/>'
        '</svg>'
        f'<div class="g-val" data-count="{pct:.0f}" data-dec="0">{pct:.0f}<small>%</small></div>'
        '</div>'
        f'<div class="g-lbl">{label}</div>'
        '</div>'
    )


def _kpi_cell(target: float, dec: int, unit: str, lbl: str, prefix: str = "") -> str:
    """A KPI tile. Renders the final value (no-JS correct);
    the live script resets to 0 and counts up when scrolled into view."""
    shown = f"{prefix}{target:.{dec}f}"
    return (
        '<div class="kpi"><div class="kpi-top">'
        f'<div class="kpi-val" data-count="{target}" data-dec="{dec}" data-pre="{prefix}">{shown}</div>'
        f'<div class="kpi-unit">{unit}</div></div>'
        f'<div class="kpi-lbl">{lbl}</div></div>'
    )


def chart_season_avg_finish_2d(traj: pd.DataFrame) -> go.Figure:
    """Mean classified finish per driver per season (DNFs excluded, counted in hover)."""
    layout = _layout_2d(xaxis_title="SEASON", yaxis_title="AVG FINISH", height=420, hovermode="closest")
    layout.yaxis.update(autorange="reversed")
    fig = go.Figure(layout=layout)
    if traj.empty:
        return fig
    fin = traj["position"] < DNF_POSITION_ORDER
    agg = (traj.assign(fin_pos=traj["position"].where(fin), dnf=~fin)
           .groupby(["driver", "year"])
           .agg(avg=("fin_pos", "mean"), races=("round", "count"), dnfs=("dnf", "sum"))
           .reset_index().dropna(subset=["avg"]))
    for i, (driver, g) in enumerate(agg.groupby("driver")):
        color = _driver_color(driver, i)
        fig.add_trace(go.Scatter(
            x=g["year"], y=g["avg"], mode="lines+markers", name=driver.split()[-1],
            line=dict(color=color, width=2), marker=dict(size=7, color=color),
            customdata=g[["races", "dnfs"]].values,
            hovertemplate=("<b>%{fullData.name}</b>  %{x}<br>Avg P%{y:.1f}"
                           "  ·  %{customdata[0]} races, %{customdata[1]} DNF<extra></extra>"),
        ))
    fig.update_xaxes(dtick=1)
    return fig


def chart_season_split_2d(traj: pd.DataFrame) -> go.Figure:
    """Points each driver scored for the team per season (race + sprint), stacked."""
    fig = go.Figure(layout=_layout_2d(xaxis_title="SEASON", yaxis_title="POINTS", height=420,
                                      hovermode="closest"))
    if traj.empty:
        return fig
    pts = traj.groupby(["driver", "year"])["race_points"].sum().reset_index()
    for i, (driver, g) in enumerate(pts.groupby("driver")):
        surname = driver.split()[-1]
        fig.add_trace(go.Bar(
            x=g["year"], y=g["race_points"], name=surname,
            marker=dict(color=_driver_color(driver, i), line=dict(color="#000", width=1)),
            hovertemplate=f"<b>{surname}</b>  %{{x}}<br>%{{y:g}} pts<extra></extra>",
        ))
    fig.update_layout(barmode="stack", bargap=0.35)
    fig.update_xaxes(dtick=1, showspikes=False)
    fig.update_yaxes(showspikes=False)
    return fig


def _kpis(traj: pd.DataFrame, cs: pd.DataFrame, year: int | None) -> tuple[str, str, str]:
    """Gauges, KPI tiles and the cluster note for one view. Rates are per Grand Prix
    (races won / races entered), the way teams quote them; points are the official
    constructors' totals (race + sprint). A pole is starting P1 on the grid: the official
    record credits the pole to whoever starts there after grid penalties (e.g. Spa 2023).
    Finish rate is classified finishes per car start, crashes included."""
    races = traj[["year", "round"]].drop_duplicates()
    n_races = len(races)
    best = traj.groupby(["year", "round"])["position"].min()
    races_won = int((best == 1).sum())
    races_podium = int((best <= 3).sum())
    fin = traj["position"] < DNF_POSITION_ORDER
    starts = int((traj["position_text"] != "W").sum())
    pct = (lambda k, n: 100.0 * k / n if n else 0.0)

    points = float(cs["points"].sum()) if not cs.empty else float(traj["race_points"].sum())
    gauges = (_gauge_svg(pct(races_won, n_races), "Win rate")
              + _gauge_svg(pct(races_podium, n_races), "Podium rate")
              + _gauge_svg(pct(int(fin.sum()), starts), "Finish rate"))
    tiles = [
        _kpi_cell(points, 0 if points == int(points) else 1, "PTS", "Constructors' points"),
        _kpi_cell(int((traj["position"] == 1).sum()), 0, "WIN", "Wins"),
        _kpi_cell(int((traj["position"] <= 3).sum()), 0, "POD", "Podiums"),
        _kpi_cell(int((traj["grid"] == 1).sum()), 0, "POL", "Pole positions"),
        _kpi_cell(int((traj["fl_rank"] == 1).sum()), 0, "FL", "Fastest laps"),
        _kpi_cell(float(traj.loc[fin, "position"].mean()) if fin.any() else 0.0, 1, "AVG",
                  "Avg classified finish"),
        _kpi_cell(n_races, 0, "RND", "Grands Prix"),
    ]
    if year is None:
        tiles.append(_kpi_cell(int((cs["position"] == 1).sum()), 0, "WCC", "Constructors' titles"))
        span = f"{races['year'].min()}–{races['year'].max()}" if n_races else ""
        note = f"{span} \xb7 {n_races} Grands Prix"
    else:
        wcc = int(cs["position"].iloc[0]) if not cs.empty else 0
        tiles.append(_kpi_cell(wcc, 0, "WCC", "Constructors' championship", prefix="P"))
        note = f"{year} \xb7 {n_races} Grands Prix" + (f" \xb7 Constructors' P{wcc}" if wcc else "")
    return gauges, "".join(tiles), note


def _fig_json(fig: go.Figure) -> dict:
    return json.loads(fig.to_json())


class _Data(NamedTuple):
    """Every season's data, read once and sliced per view."""
    traj: pd.DataFrame
    standings: pd.DataFrame
    points: pd.DataFrame
    quali: pd.DataFrame
    quali_races: pd.DataFrame
    mates: pd.DataFrame
    pit: pd.DataFrame
    cars: pd.DataFrame
    pace: pd.DataFrame
    pace_races: pd.DataFrame
    wear: pd.DataFrame
    box: pd.DataFrame


def _join(parts: list[str]) -> str:
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def _headline_standing(standings: pd.DataFrame, team_refs: list[str], team: str, year: int | None) -> str:
    ours = standings[standings["constructor_ref"].isin(team_refs)]
    if ours.empty:
        return ""
    last = ours.iloc[-1]
    others = standings[(standings["year"] == last["year"]) & ~standings["constructor_ref"].isin(team_refs)]
    line = f"P{last['position']} with {last['points']:g} points"
    if not others.empty:
        rival = others.sort_values("position").iloc[0]
        margin = last["points"] - rival["points"]
        line += f", {abs(margin):g} {'ahead of' if margin >= 0 else 'behind'} {_short_team(rival['team'])}"
    if year is None:
        titles = int((ours["position"] == 1).sum())
        return f"{titles} constructors' title{'' if titles == 1 else 's'} in {len(ours)} seasons. {last['year']}: {line}."
    return f"{team} {year}: {line}."


def _headline_quali(quali: pd.DataFrame, team_refs: list[str], team: str) -> str:
    ours = quali[quali["constructor_ref"].isin(team_refs)]
    if ours.empty:
        return ""
    last = ours.iloc[-1]
    gap = f"{last['median']:.2f}% off the fastest lap"
    if last["rank"] == 1:
        typical = "typically setting the fastest lap" if last["median"] < 0.005 else f"typically {gap}"
        return f"{team} had the quickest qualifying car in {last['year']}, {typical}."
    return f"{team} typically qualified {gap} in {last['year']}, {_ordinal(last['rank'])} of {last['teams']} teams."


def _off_quickest(median: float) -> str:
    return "typically the quickest" if median < 0.005 else f"typically {median:.2f}% off the quickest"


def _headline_pace(d: _Data, team_refs: list[str], team: str, single: bool) -> str:
    line = _headline_quali(d.quali, team_refs, team)
    ours = d.pace[d.pace["constructor_ref"].isin(team_refs)]
    if ours.empty:
        return line
    first, last = ours.iloc[0], ours.iloc[-1]
    if not single:
        if first["year"] == last["year"]:
            return line
        then, now = (f"{_ordinal(r['rank'])} of {r['teams']} in {r['year']} ({_off_quickest(r['median'])})" for r in (first, last))
        return f"{line} In race pace it was {then} and {now}."
    line += f" In races its quicker car was {_off_quickest(last['median'])}, {_ordinal(last['rank'])} of {last['teams']}"
    level = d.pace[~d.pace["constructor_ref"].isin(team_refs)
                   & (d.pace["ci_lower"] <= last["ci_upper"]) & (d.pace["ci_upper"] >= last["ci_lower"])]
    return line + (f", too close to {_join([_short_team(t) for t in level['team']])} to call." if 0 < len(level) < 4 else ".")


def _headline_mates(mates: pd.DataFrame) -> str:
    if mates.empty:
        return "Too few shared qualifying sessions to compare the drivers."
    clear, level = mates[mates["ci_lower"] > 0], mates[mates["ci_lower"] <= 0]
    pairs = [f"{_surname(a)} and {_surname(b)}" for a, b in zip(level["driver"], level["teammate"])]
    if len(mates) > 3:
        line = f"One driver was clearly quicker in qualifying in {len(clear)} of {len(mates)} pairings."
        return line + (f" Too close to separate: {'; '.join(pairs)}." if pairs else "")
    parts = [f"{_surname(r.driver)} was typically {r.median:.2f}% slower than {_surname(r.teammate)} in qualifying "
             f"({r.n_races} sessions)." for r in clear.itertuples(index=False)]
    parts += [f"{pair} were too close to separate in qualifying ({n} sessions)."
              for pair, n in zip(pairs, level["n_races"])]
    return " ".join(parts)


def _headline_mate_races(paces: pd.DataFrame) -> str:
    return "".join(
        f" In races {_surname(r.driver)} was typically {r.median:.2f}% slower than {_surname(r.teammate)}."
        if r.ci_lower > 0 else f" Race pace between {_surname(r.driver)} and {_surname(r.teammate)} was too close to separate."
        for r in paces.itertuples(index=False))


def _coverage(box: pd.DataFrame, traj: pd.DataFrame) -> str:
    """Says so when stop times were published for only part of the season."""
    seen, held = box["n_races"].max() if len(box) else 0, traj["round"].nunique()
    return f" · published for only {seen} of {held} races" if 0 < seen < 0.8 * held else ""


def _headline_losses(pit: pd.DataFrame, box: pd.DataFrame, dnf: pd.DataFrame, team_refs: list[str], single: bool,
                     box_coverage: str = "") -> str:
    parts = []
    ours = pit[pit["constructor_ref"].isin(team_refs)]
    if not ours.empty:
        last = ours.iloc[-1]
        parts.append(f"Pit lane time in {last['year']} was typically {abs(last['median']):.2f} s "
                     f"{'quicker' if last['median'] <= 0 else 'slower'} than the field, "
                     f"{_ordinal(last['rank'])} of {last['teams']}")
    ours = box[box["constructor_ref"].isin(team_refs)]
    if single and not ours.empty:
        last = ours.iloc[-1]
        tied = ((box["year"] == last["year"]) & (box["rank"] == last["rank"])).sum() > 1
        parts.append(f"The car typically stood still for {last['median']:.1f} s, "
                     f"{'joint ' if tied else ''}{_ordinal(last['rank'])} of {last['teams']}{box_coverage.replace(' · ', ', ')}")
    if not dnf.empty:
        total, starts = int(dnf["dnfs"].sum()), int(dnf["races"].sum())
        words = {"mechanical": "mechanical", "crash": "in crashes", "other": "for other reasons",
                 "unrecorded": "with no recorded cause"}
        causes = [f"{int(dnf[col].sum())} {word}" for col, word in words.items() if dnf[col].sum()]
        when = "" if single else "Across all seasons, "
        parts.append(f"{when}{total} non-finish{'' if total == 1 else 'es'} in {starts} starts"
                     + (f": {_join(causes)}" if causes else ""))
    return ". ".join(parts) + "." if parts else ""


_HOW = {
    "points": "Grand Prix and sprint points added up after each round. They match the official constructors' total "
              "unless the FIA deducted points from a team.",
    "standings": "Official end-of-season constructors' standings. The white line marks the highest-placed other team.",
    "quali": "Each team's best qualifying lap as a percentage off the fastest lap of the session, then the median over "
             "the season. Percentages make short and long circuits comparable. Whiskers and bands are 95% bootstrap "
             "intervals over races: where they overlap, the order is not certain. Rain and yellow flags still add noise.",
    "quali_race": "The team's best lap as a percentage off the fastest lap of each session. 0 means it set the "
                  "fastest lap. Grid penalties do not affect it.",
    "mates": "The lap-time gap in the last session (Q3, Q2 or Q1) where both drivers set a representative time, "
             "so both ran in similar conditions. Laps more than 7% apart are skipped, as in F1's 107% rule. The headline uses the median, which one bad session cannot move much.",
    "pit": "Time from pit entry to pit exit, minus the median stop of the same race. It includes driving "
           "down the pit lane, not only the stop itself. Stops under 15 s or over 60 s are left out (red flags, "
           "errors). Whiskers are 95% bootstrap intervals over races.",
    "race_pace": "One model per race covers every car: lap time depends on the driver, the tyre compound, tyre age and lap "
                 "number (cars get lighter as fuel burns). What is left is each driver's pace on equal terms; a team is "
                 "judged by its quicker car. Only dry, green-flag laps count, without pit laps or lap 1. Time lost in "
                 "traffic and by saving tyres or fuel is not removed.",
    "mates_race": "The difference between the two cars in the race pace model, race by race, then the median. Whiskers "
                  "are 95% bootstrap intervals over races. A car held up in traffic looks slower than it is.",
    "wear": "The same race model, with a separate tyre-age effect for each team. Bars show the extra time lost for every "
            "lap the tyres get older, compared with the average team in that race. Whiskers are 95% bootstrap intervals "
            "over races. Drivers who save their tyres also look kinder to them.",
    "box": "Time the car stands still, as published by F1 timing through OpenF1. The median means a few botched stops or "
           "penalties served at the stop do not decide the order. Whiskers are 95% bootstrap intervals over races.",
    "dnf": "Cars that started but were not classified, grouped by the reason in the official results. Whiskers are 95% "
           "Wilson intervals. In recent seasons the source often gives only \"Retired\", shown as cause not recorded. "
           "Cars withdrawn before the start are not counted.",
    "grid": "Classified finishes only, one point per car per race. This shows an association: fast cars both start and "
            "finish near the front, so it does not say what a better grid slot alone is worth.",
}


def _build_view(engine: Engine, team_refs: list[str], d: _Data, year: int | None) -> dict:
    """Everything one season (or All, year=None) shows. Sections are questions, each with a
    sentence that answers it and the charts behind the answer. Charts without data are left out."""
    single = year is not None
    if single:
        d = _Data(*(df[df["year"] == year] for df in d))
    traj, cs = d.traj, d.standings[d.standings["constructor_ref"].isin(team_refs)]
    team = _short_team(cs["team"].iloc[-1]) if not cs.empty else "The team"
    span = str(year) if single else "all seasons"
    grid = (traj[(traj["grid"] > 0) & (traj["position"] < DNF_POSITION_ORDER)]
            .rename(columns={"position": "finish"}))

    mates = teammate_qualifying(engine, team_refs, year=year)
    stops = pit_stop_efficiency(engine, team_refs, year=year)
    dnf = dnf_rate_model(engine, team_refs, year=year, min_races=1)
    dnf_shown = dnf[dnf["races"] >= (MIN_RACES if single else 10)]
    field = dnf_by_team(engine, year=year)
    if not single:
        seasons = d.points.groupby("constructor_ref")["year"].nunique()
        field = field[field["constructor_ref"].map(seasons) == d.points["year"].nunique()]

    paces = teammate_race_pace(d.cars, team_refs)
    stints = pit_strategy(engine, sorted(d.points["constructor_ref"].unique()), year=year) if single else pd.DataFrame()
    strategy_race = "" if stints.empty else f"Every car's stints at the latest race, the {stints['race_name'].iloc[0]}"

    def panel(label, caption, how, data, draw, wide=False):
        return [] if data.empty else [{
            "label": label, "caption": caption, "how": _HOW.get(how, ""), "wide": wide, "fig": _fig_json(draw())}]

    def pair_bars(df, count):
        return chart_interval_bars_2d(
            df, [f"{_surname(a)} vs {_surname(b)}" for a, b in zip(df["driver"], df["teammate"])],
            [True] * len(df), axis="% SLOWER", fmt=".2f", unit="%", count=count)

    since = "" if single or d.cars.empty else f" · since {d.cars['year'].min()}"
    mates_race = panel("Team-mate race pace gap", f"Slower driver named first, tyres and fuel evened out{since}",
                       "mates_race", paces, lambda: pair_bars(paces, "races"))
    interval = dict(fmt="+.2f", unit=" s", count="stops", axis="SECONDS VS FIELD  (left = quicker)")
    if single:
        stand = panel("Championship race", f"Race + sprint points by round, {year}", "points", d.points,
                      lambda: chart_points_race_2d(d.points, team_refs), wide=True)
        pace = (panel("Qualifying gap by team", "Median gap to the fastest lap", "quali", d.quali,
                      lambda: _team_bars(d.quali, team_refs, axis="% OFF FASTEST LAP", fmt=".2f", unit="%", count="sessions"))
                + panel("Qualifying gap by race", f"{team}'s best lap at each Grand Prix", "quali_race", d.quali_races,
                        lambda: chart_gap_race_2d(d.quali_races, team_refs, "% OFF FASTEST LAP", "the fastest lap"))
                + panel("Race pace gap by team", "Median gap to the quickest car, tyres and fuel evened out", "race_pace", d.pace,
                        lambda: _team_bars(d.pace, team_refs, axis="% OFF QUICKEST CAR", fmt=".2f", unit="%", count="races"))
                + panel("Race pace gap by race", f"{team}'s quicker car at each Grand Prix", "race_pace", d.pace_races,
                        lambda: chart_gap_race_2d(d.pace_races, team_refs, "% OFF QUICKEST CAR", "the quickest car"))
                + panel("Tyre wear by team", "Time lost per lap of tyre age, against the average team", "wear", d.wear,
                        lambda: _team_bars(d.wear, team_refs, axis="SECONDS PER LAP VS AVERAGE TEAM  (left = kinder to tyres)",
                                           fmt="+.3f", unit=" s", count="races")))
        cars = (panel("Team-mate qualifying gap", "Lap-time difference between the two cars", "mates", d.mates,
                      lambda: chart_teammate_race_2d(d.mates))
                + mates_race
                + panel("Points by driver", "Cumulative race + sprint points, wins marked", "", traj,
                        lambda: chart_championship_2d(traj)))
        lost = panel("Pit lane time by team", "Median stop against the same race's field", "pit", d.pit,
                     lambda: _team_bars(d.pit, team_refs, **interval))
        lost += panel("Stationary stop by team", "Median time standing in the pit box" + _coverage(d.box, traj), "box", d.box,
                      lambda: _team_bars(d.box, team_refs, axis="SECONDS", fmt=".2f", unit=" s", count="stops"))
        races = (panel("Performance matrix", "Finish position by Grand Prix · not classified in red", "", traj,
                       lambda: chart_heatmap_2d(traj), wide=True)
                 + panel("Finish positions", "Classified results by race", "", traj, lambda: chart_positions_bump_2d(traj))
                 + panel("Team-mate points gap", "Gap between the top two drivers", "", traj,
                         lambda: chart_points_gap_2d(traj))
                 + panel("Tyre strategy", strategy_race, "", stints,
                         lambda: chart_pit_strategy_2d(
                             stints, set(traj.loc[traj["race_name"] == stints["race_name"].iloc[0], "driver"])), wide=True))
    else:
        stand = panel("Constructors' points", "Official points by season, with the championship finish", "standings", cs,
                      lambda: chart_season_points_2d(d.standings, team_refs), wide=True)
        pace = panel("Qualifying gap by season", f"{team} against its three quickest long-standing rivals of the latest season",
                     "quali", d.quali, lambda: chart_gap_trend_2d(d.quali, team_refs, "% OFF FASTEST LAP"), wide=True)
        if d.pace["year"].nunique() > 1:
            pace += panel("Race pace gap by season", f"Tyres and fuel evened out · lap data starts in {d.pace['year'].min()}",
                          "race_pace", d.pace, lambda: chart_gap_trend_2d(d.pace, team_refs, "% OFF QUICKEST CAR"), wide=True)
        cars = (panel("Team-mate qualifying gap", "Median lap-time gap, slower driver named first", "mates", mates,
                      lambda: pair_bars(mates, "sessions"))
                + mates_race
                + panel("Points by driver", "Points scored for the team, race + sprint", "", traj,
                        lambda: chart_season_split_2d(traj)))
        lost = panel("Pit lane time by season", f"{team}'s median stop against the field, with its rank", "pit", d.pit,
                     lambda: chart_pit_trend_2d(d.pit, team_refs))
        races = (panel("Performance matrix", "Finish position every Grand Prix · not classified in red", "", traj,
                       lambda: chart_heatmap_2d(traj), wide=True)
                 + panel("Average finish", "Mean classified finish by season", "", traj,
                         lambda: chart_season_avg_finish_2d(traj), wide=True))

    lost += (
        panel("Non-finishes by team", "Share of starts, by cause" + ("" if single else " · teams present every season"),
              "dnf", field, lambda: chart_dnf_causes_2d(
                  field, [_short_team(t) for t in field["team"]], field["constructor_ref"].isin(team_refs).tolist()))
        + panel("Pit lane time by driver", "Median stop against the same race's field", "pit", stops,
                lambda: chart_interval_bars_2d(stops, [_surname(n) for n in stops["driver"]], [True] * len(stops), **interval))
        + panel("Non-finishes by driver", "Share of starts, by cause", "dnf", dnf_shown,
                lambda: chart_dnf_causes_2d(dnf_shown, [_surname(n) for n in dnf_shown["driver"]], [False] * len(dnf_shown)))
        + panel("Grid vs finish", "Above the diagonal = positions gained", "grid", grid,
                lambda: chart_grid_finish_2d(grid), wide=True))

    sections = [
        (f"Where does {team} stand?", _headline_standing(d.standings, team_refs, team, year), stand),
        ("How fast is the car?", _headline_pace(d, team_refs, team, single), pace),
        ("Are both cars delivering?", _headline_mates(mates) + _headline_mate_races(paces if single else paces.iloc[:0]), cars),
        ("Where are points being lost?", _headline_losses(d.pit, d.box, dnf, team_refs, single, _coverage(d.box, traj)), lost),
        ("Race by race", "", races),
    ]
    for _, _, panels in sections:
        alone = False
        for i, p in enumerate(panels):  # a half-width panel with no neighbour fills its row
            alone = not p["wide"] and not alone
            if alone and (i + 1 == len(panels) or panels[i + 1]["wide"]):
                p["wide"], alone = True, False

    gauges, kpis, note = _kpis(traj, cs, year)
    years = f"{traj['year'].min()}–{traj['year'].max()}" if not traj.empty else ""
    return {
        "sections": [{"title": t, "headline": h, "panels": p} for t, h, p in sections if p],
        "gauges": gauges, "kpis": kpis, "note": note,
        "scope": f"Showing the {year} season" if single else f"Showing all seasons \xb7 {years}",
        "perf": f"Performance \xb7 {span}",
    }


def generate_dashboard(
    engine: Engine,
    team_refs: list[str],
    team_name: str,
    output_path: str,
) -> None:
    traj = round_by_round(engine, team_refs)
    if traj.empty:
        logger.warning("round_by_round returned no data — dashboard charts will be blank")
    laps = clean_laps(engine)
    cars = race_pace(laps)
    data = _Data(traj, _standings_df(engine), points_by_team(engine), qualifying_gap(engine),
                 qualifying_gap_by_race(engine), teammate_qualifying_by_race(engine, team_refs),
                 pit_lane_by_team(engine), cars, race_pace_gap(cars), race_pace_by_race(cars),
                 tyre_wear_by_team(laps), stationary_stops(engine))

    years = sorted(int(y) for y in traj["year"].unique())
    views = {"All": _build_view(engine, team_refs, data, None)}
    for y in years:
        views[str(y)] = _build_view(engine, team_refs, data, y)
    default = views["All"]

    year_range = f"{years[0]}–{years[-1]}" if years else ""
    subtitle = f"Data covers {year_range} \xb7 pick a season top left" if year_range else ""
    options = '<option value="All">All seasons</option>' + "".join(
        f'<option value="{y}">{y}</option>' for y in reversed(years))
    views_json = json.dumps(views, separators=(",", ":")).replace("</", "<\\/")

    logo_html = ""
    if os.path.exists(_LOGO_PATH):
        with open(_LOGO_PATH, "rb") as fh:
            b64 = base64.b64encode(fh.read()).decode()
        logo_html = f'<img src="data:image/jpeg;base64,{b64}" class="logo-img" alt="Red Bull Racing">'

    html = (
        _HTML_TEMPLATE
        .replace("PLACEHOLDER_TITLE",          team_name)
        .replace("PLACEHOLDER_PLOTLYJS",       get_plotlyjs_version())
        .replace("PLACEHOLDER_SEASON_OPTIONS", options)
        .replace("PLACEHOLDER_SUBTITLE",       subtitle)
        .replace("PLACEHOLDER_SCOPE",          default["scope"])
        .replace("PLACEHOLDER_PERF_TITLE",     default["perf"])
        .replace("PLACEHOLDER_LOGO",           logo_html)
        .replace("PLACEHOLDER_GAUGES",         default["gauges"])
        .replace("PLACEHOLDER_KPIS",           default["kpis"])
        .replace("PLACEHOLDER_CLUSTER_NOTE",   default["note"])
        .replace("PLACEHOLDER_BUILD",          f"RBR-{datetime.now(timezone.utc):%Y%m%d}")
        .replace("PLACEHOLDER_SOURCE",         _source_note(engine))
        .replace("PLACEHOLDER_TS",             datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"))
    )
    html = html.replace("PLACEHOLDER_VIEWS", views_json)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as fh:
        fh.write(html)
    logger.info("Dashboard: %s views, %.1f MB", len(views), len(html) / 1e6)
