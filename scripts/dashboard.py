import base64
import json
import logging
import os
import sys
from datetime import datetime, timezone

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
    dnf_rate_model, pit_stop_efficiency, pit_strategy, ref_params, round_by_round, sector_deltas, tyre_degradation,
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


def _constructor_final_df(engine: Engine, team_refs: list[str]) -> pd.DataFrame:
    """Official end-of-season constructors' standing: year | points | position."""
    placeholders, params = ref_params(team_refs)
    sql = f"""
    SELECT ra.year, cs.points, CAST(cs.position AS INTEGER) AS position
    FROM constructor_standings cs
    JOIN constructors c ON cs.constructor_id = c.constructor_id
    JOIN races ra       ON cs.race_id        = ra.race_id
    WHERE c.constructor_ref IN ({placeholders})
      AND ra.round = (SELECT MAX(r2.round) FROM races r2
                      JOIN constructor_standings s2 ON s2.race_id = r2.race_id
                      WHERE r2.year = ra.year)
    ORDER BY ra.year
    """
    with engine.connect() as conn:
        return pd.read_sql(text(sql), conn, params=params)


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
    if not n:
        return "Source: Jolpica-F1"
    when = str(last_date)[:10]
    return f"Source: Jolpica-F1 (Ergast) &middot; {first}&ndash;{last} &middot; {n} races &middot; through {last_name} {when}"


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
    """Grid vs finish scatter with per-driver OLS regression lines — all seasons."""
    layout = _layout_2d(
        xaxis_title="GRID POSITION",
        yaxis_title="FINISH POSITION",
        height=440,
        hovermode="closest",
    )
    fig = go.Figure(layout=layout)
    if df.empty:
        return fig

    mx = int(max(df["grid"].max(), df["finish"].max())) + 1
    fig.add_trace(go.Scatter(
        x=[1, mx], y=[1, mx],
        mode="lines",
        line=dict(color=_ZERO_LINE, width=1.5, dash="dash"),
        showlegend=False,
        hoverinfo="skip",
        name="grid = finish",
    ))
    fig.add_annotation(
        x=mx * 0.72, y=mx * 0.72,
        text="grid = finish",
        font=dict(color=_TICK, family=_FONT, size=8),
        showarrow=False, xanchor="left", yanchor="bottom",
        textangle=-45,
    )
    fig.update_yaxes(autorange="reversed")

    years = sorted(df["year"].unique())
    year_norm = {y: i / max(len(years) - 1, 1) for i, y in enumerate(years)}

    for i, (driver, g) in enumerate(df.groupby("driver")):
        delta = g["grid"] - g["finish"]
        point_colors = [
            _hex_to_rgba(_POSITIVE if d > 0 else _ACCENT if d < 0 else _NEUTRAL,
                         0.4 + 0.55 * year_norm[y])
            for d, y in zip(delta, g["year"])
        ]
        fig.add_trace(go.Scatter(
            x=g["grid"], y=g["finish"],
            mode="markers",
            name=driver.split()[-1],
            customdata=list(zip(g["year"], delta)),
            marker=dict(
                size=7, color=point_colors,
                line=dict(color="#0B0A08", width=0.5),
            ),
            hovertemplate=(
                "<b>%{fullData.name}</b>  %{customdata[0]}<br>"
                "Grid P%{x} → Finish P%{y}<br>"
                "%{customdata[1]:+d} positions<extra></extra>"
            ),
        ))

        if len(g) >= 3:
            m, b = np.polyfit(g["grid"], g["finish"], 1)
            x_r = np.linspace(g["grid"].min(), g["grid"].max(), 40)
            ols_line = dict(
                color=_NEUTRAL,
                width=1.5, dash="dot",
            )
            fig.add_trace(go.Scatter(
                x=x_r, y=m * x_r + b,
                mode="lines",
                line=ols_line,
                showlegend=False,
                hoverinfo="skip",
            ))

    return fig


def chart_pit_efficiency_2d(df: pd.DataFrame) -> go.Figure:
    """Mean pit stop z-score per driver, blue (fast) to crimson (slow). Error bars are the SEM."""
    layout = _layout_2d(
        xaxis_title="← faster than field  ·  Z-SCORE (σ)  ·  slower →",
        height=280,
        hovermode="closest",
    )
    layout.margin.update(dict(l=90, r=60, t=48, b=48))
    layout.update(showlegend=False)
    fig = go.Figure(layout=layout)
    if df.empty:
        return _no_data_fig("PIT STOP EFFICIENCY · Z-SCORE",
                            "pit stop data not loaded")

    sem = (df["std_z"] / np.sqrt(df["n_stops"])).fillna(0)

    z_min, z_max = df["mean_z"].min(), df["mean_z"].max()
    z_range = max(z_max - z_min, 1e-9)
    norm = ((df["mean_z"] - z_min) / z_range).tolist()
    _blue, _crim = (30, 65, 255), (179, 18, 43)
    bar_colors = [
        f"rgba({int(_blue[0] + (_crim[0] - _blue[0]) * v)},"
        f"{int(_blue[1] + (_crim[1] - _blue[1]) * v)},"
        f"{int(_blue[2] + (_crim[2] - _blue[2]) * v)},0.92)"
        for v in norm
    ]

    surnames = df["driver"].apply(lambda d: d.split()[-1])
    fig.add_trace(go.Bar(
        x=df["mean_z"],
        y=surnames,
        orientation="h",
        marker=dict(color=bar_colors),
        error_x=dict(
            type="data", array=sem.tolist(), visible=True,
            color="#ECE5D5", thickness=1.8, width=5,
        ),
        customdata=list(zip(df["n_stops"], df["std_z"].fillna(0))),
        hovertemplate=(
            "<b>%{y}</b>  z = %{x:.3f}σ<br>"
            "SEM ±%{error_x.array:.3f}σ<br>"
            "n = %{customdata[0]} stops<extra></extra>"
        ),
    ))

    fig.add_vline(x=0, line=dict(color=_ACCENT_DIM, width=1.5, dash="dot"))

    x_offset = (z_max - z_min) * 0.04 + 0.02
    for _, row in df.iterrows():
        fig.add_annotation(
            x=max(row["mean_z"], 0) + x_offset,
            y=row["driver"].split()[-1],
            text=f"n={int(row['n_stops'])}",
            font=dict(color=_TICK, family=_FONT, size=8),
            showarrow=False, xanchor="left", yanchor="middle",
        )
    return fig


def chart_dnf_reliability_2d(df: pd.DataFrame) -> go.Figure:
    """DNF rate per driver with its 95% Poisson interval."""
    layout = _layout_2d(
        xaxis_title="DNF RATE  (95% Poisson CI)",
        height=280,
        hovermode="closest",
    )
    layout.margin.update(dict(l=90, r=72, t=48, b=36))
    layout.xaxis.update(tickformat=".0%")
    layout.update(showlegend=False)
    fig = go.Figure(layout=layout)
    if df.empty:
        return _no_data_fig("RELIABILITY MODEL · DNF RATE",
                            "no race results loaded")

    surnames = df["driver"].apply(lambda d: d.split()[-1])
    err_upper = (df["ci_upper"] - df["rate"]).clip(lower=0)
    err_lower = (df["rate"] - df["ci_lower"]).clip(lower=0)

    max_rate = max(df["rate"].max(), 1e-9)
    dot_colors = [
        (lambda t: f"rgba({int(179 - 69 * t)},{int(18 + 86 * t)},{int(43 + 49 * t)},0.95)")(r / max_rate)
        for r in df["rate"]
    ]

    fig.add_trace(go.Scatter(
        x=df["rate"],
        y=surnames,
        mode="markers",
        marker=dict(
            size=11,
            color=dot_colors,
            line=dict(color="#0B0A08", width=1.5),
        ),
        error_x=dict(
            type="data", symmetric=False,
            array=err_upper.tolist(),
            arrayminus=err_lower.tolist(),
            visible=True,
            color="rgba(236,229,213,0.55)",
            thickness=2.5, width=5,
        ),
        customdata=list(zip(df["ci_lower"], df["ci_upper"], df["races"], df["dnfs"])),
        hovertemplate=(
            "<b>%{y}</b>  %{x:.1%} DNF rate<br>"
            "95% CI [%{customdata[0]:.1%}, %{customdata[1]:.1%}]<br>"
            "%{customdata[3]:.0f} DNFs / %{customdata[2]:.0f} races<extra></extra>"
        ),
    ))

    for _, row in df.iterrows():
        fig.add_annotation(
            x=row["ci_upper"],
            y=row["driver"].split()[-1],
            text=f"  {int(row['dnfs'])}/{int(row['races'])}",
            font=dict(color=_TICK, family=_FONT, size=8),
            showarrow=False, xanchor="left", yanchor="middle",
        )
    return fig


def chart_sector_delta_2d(df: pd.DataFrame) -> go.Figure:
    """Seconds slower than the fastest driver in each sector."""
    n_drivers = max(len(df), 1)
    chart_height = max(280, n_drivers * 72)
    layout = _layout_2d(
        xaxis_title="SECONDS SLOWER THAN BEST",
        height=chart_height,
        hovermode="closest",
    )
    layout.margin.update(dict(l=90, r=48, t=48, b=48))
    layout.update(barmode="group")
    layout.xaxis.update(tickformat=".2f")
    fig = go.Figure(layout=layout)
    if df.empty:
        return _no_data_fig("SECTOR DELTA · Δ FROM BEST (s)",
                            "no green-flag lap telemetry")

    surnames = df["driver"].apply(lambda d: d.split()[-1]).tolist()
    sector_cfg = [
        ("s1_mean", "S1", _ACCENT),
        ("s2_mean", "S2", _FONT_COLOR),
        ("s3_mean", "S3", _NEUTRAL),
    ]
    for col, label, color in sector_cfg:
        if col not in df.columns:
            continue
        best = df[col].min()
        delta = (df[col] - best).tolist()
        fig.add_trace(go.Bar(
            x=delta,
            y=surnames,
            orientation="h",
            name=label,
            marker=dict(color=color, opacity=0.88),
            customdata=list(zip(df[col], df["n"])),
            hovertemplate=(
                f"<b>%{{y}}</b>  {label}: %{{customdata[0]:.3f}}s"
                f"  (+%{{x:.2f}}s vs best)"
                f"  (n=%{{customdata[1]}} laps)<extra></extra>"
            ),
        ))
        best_idx = int(df[col].idxmin())
        best_surname = df.loc[best_idx, "driver"].split()[-1]
        fig.add_annotation(
            x=0, y=best_surname,
            text=f"★ {label} best",
            font=dict(color=_POSITIVE, family=_FONT, size=7),
            showarrow=False, xanchor="right", xshift=-4, yanchor="middle",
        )
    return fig


_COMPOUND_COLORS = {
    "SOFT":         "#B3122B",
    "MEDIUM":       "#FFD700",
    "HARD":         "#ECE5D5",
    "INTERMEDIATE": "#9DA3A8",
    "WET":          "#6A7176",
}


def _no_data_fig(title: str, note: str = "Run pipeline with --telemetry to load lap data") -> go.Figure:
    fig = go.Figure()
    fig.add_annotation(
        text=f"NO SIGNAL — {note.upper()}", xref="paper", yref="paper", x=0.5, y=0.5,
        showarrow=False, font=dict(color=_TICK, family=_MONO, size=10),
    )
    fig.update_layout(
        title=dict(text=title, font=dict(family=_MONO, size=10, color=_TICK), x=0),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        height=240, margin=dict(l=12, r=12, t=36, b=12),
        font=dict(family=_FONT, color=_FONT_COLOR),
        xaxis=dict(visible=False), yaxis=dict(visible=False),
    )
    return fig


def chart_tyre_degradation_2d(deg_df: pd.DataFrame) -> go.Figure:
    if deg_df.empty:
        return _no_data_fig("Tyre Degradation · Rate by Compound")

    compounds = [c for c in ("SOFT", "MEDIUM", "HARD") if c in deg_df["compound"].unique()]
    drivers_sorted = (
        deg_df.groupby("driver")["deg_rate_s"].mean()
        .sort_values().index.tolist()
    )
    surnames = [d.split()[-1] for d in drivers_sorted]

    fig = go.Figure()
    for compound in compounds:
        cdf = deg_df[deg_df["compound"] == compound].set_index("driver")
        y_vals = [
            float(cdf.loc[d, "deg_rate_s"]) if d in cdf.index else None
            for d in drivers_sorted
        ]
        r2_vals = [
            f"{float(cdf.loc[d,'r2']):.3f}" if d in cdf.index else "—"
            for d in drivers_sorted
        ]
        n_vals = [
            str(int(cdf.loc[d, "n"])) if d in cdf.index else "—"
            for d in drivers_sorted
        ]
        fig.add_trace(go.Bar(
            x=surnames, y=y_vals,
            name=compound,
            marker=dict(color=_COMPOUND_COLORS.get(compound, "#888888"), opacity=0.88),
            customdata=list(zip(r2_vals, n_vals)),
            hovertemplate=(
                "<b>%{x}</b> — " + compound +
                "<br>Rate: %{y:+.4f} s/lap"
                "<br>R²: %{customdata[0]}  n=%{customdata[1]}"
                "<extra></extra>"
            ),
        ))

    fig.add_hline(y=0, line=dict(color=_ZERO_LINE, width=1, dash="dot"))
    fig.update_layout(
        barmode="group",
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        height=300,
        margin=dict(l=48, r=16, t=40, b=40),
        font=dict(family=_FONT, color=_FONT_COLOR, size=9),
        legend=dict(bgcolor="rgba(0,0,0,0)", font=dict(size=8)),
        xaxis=dict(gridcolor=_GRID, tickfont=dict(size=9, color=_TICK)),
        yaxis=dict(
            title=dict(text="s / lap", font=dict(size=9, color=_TICK)),
            gridcolor=_GRID, tickfont=dict(size=9, color=_TICK), zeroline=False,
        ),
        hovermode="closest",
    )
    return fig


def chart_pit_strategy_2d(strategy_df: pd.DataFrame) -> go.Figure:
    if strategy_df.empty:
        return _no_data_fig("Race Strategy · Stint Structure")

    race_name = strategy_df["race_name"].iloc[0]
    year = int(strategy_df["year"].iloc[0])

    finish_order = (
        strategy_df.groupby("driver")["finish_pos"].min()
        .sort_values().index.tolist()
    )
    surnames_ordered = [d.split()[-1] for d in finish_order]

    fig = go.Figure()
    seen: set[str] = set()

    for _, row in strategy_df.iterrows():
        compound = str(row["compound"]).upper()
        color = _COMPOUND_COLORS.get(compound, "#888888")
        surname = row["driver"].split()[-1]
        show_legend = compound not in seen
        seen.add(compound)
        width = int(row["end_lap"]) - int(row["start_lap"]) + 1

        fig.add_trace(go.Bar(
            x=[width],
            y=[surname],
            base=int(row["start_lap"]) - 1,
            orientation="h",
            name=compound,
            marker=dict(color=color, opacity=0.88, line=dict(color=_BG, width=0.8)),
            showlegend=show_legend,
            hovertemplate=(
                f"<b>{surname}</b> — Stint {int(row['stint'])}<br>"
                f"{compound}<br>"
                f"Laps {int(row['start_lap'])}–{int(row['end_lap'])} "
                f"({int(row['stint_laps'])} laps)<extra></extra>"
            ),
        ))

    n_drivers = max(len(finish_order), 1)
    fig.update_layout(
        barmode="stack",
        title=dict(
            text=f"Race Strategy · {race_name} {year}",
            font=dict(family=_MONO, size=10, color=_TICK), x=0,
        ),
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        height=max(220, n_drivers * 52 + 80),
        margin=dict(l=60, r=16, t=40, b=36),
        font=dict(family=_FONT, color=_FONT_COLOR, size=9),
        legend=dict(bgcolor="rgba(0,0,0,0)", font=dict(size=8)),
        xaxis=dict(
            title=dict(text="Lap", font=dict(size=9, color=_TICK)),
            gridcolor=_GRID, tickfont=dict(size=9, color=_TICK), zeroline=False,
        ),
        yaxis=dict(
            categoryorder="array",
            categoryarray=surnames_ordered[::-1],
            tickfont=dict(size=9, color=_TICK), gridcolor=_GRID,
        ),
        hovermode="closest",
    )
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


def chart_season_points_2d(cs: pd.DataFrame) -> go.Figure:
    """Official constructors' points per season, labelled with the championship finish."""
    fig = go.Figure(layout=_layout_2d(xaxis_title="SEASON", yaxis_title="POINTS", height=460,
                                      hovermode="closest"))
    if cs.empty:
        return fig
    fig.add_trace(go.Bar(
        x=cs["year"], y=cs["points"],
        marker=dict(color=[_POSITIVE if p == 1 else _NEUTRAL_DIM for p in cs["position"]],
                    line=dict(width=0)),
        text=[f"P{p}" for p in cs["position"]], textposition="outside",
        textfont=dict(family=_MONO, size=10, color=_FONT_COLOR), cliponaxis=False,
        customdata=cs["position"],
        hovertemplate="<b>%{x}</b>  %{y:g} pts<br>Constructors' P%{customdata}<extra></extra>",
        showlegend=False,
    ))
    fig.update_xaxes(dtick=1, showspikes=False)
    fig.update_yaxes(showspikes=False)
    fig.update_layout(bargap=0.35)
    return fig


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
    record credits the pole to whoever starts there after grid penalties (e.g. Spa 2023)."""
    races = traj[["year", "round"]].drop_duplicates()
    n_races = len(races)
    best = traj.groupby(["year", "round"])["position"].min()
    races_won = int((best == 1).sum())
    races_podium = int((best <= 3).sum())
    fin = traj["position"] < DNF_POSITION_ORDER
    starts = len(traj)
    pct = (lambda k, n: 100.0 * k / n if n else 0.0)

    points = float(cs["points"].sum()) if not cs.empty else float(traj["race_points"].sum())
    gauges = (_gauge_svg(pct(races_won, n_races), "Win rate")
              + _gauge_svg(pct(races_podium, n_races), "Podium rate")
              + _gauge_svg(pct(int(fin.sum()), starts), "Reliability"))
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


def _build_view(engine: Engine, team_refs: list[str], traj: pd.DataFrame,
                cs: pd.DataFrame, year: int | None) -> dict:
    """Everything one season (or All, year=None) shows: 5 main charts with their labels,
    optional analytics sections (only panels with data), gauges, KPI tiles and note."""
    gf = (traj[(traj["grid"] > 0) & (traj["position"] < DNF_POSITION_ORDER)]
          .rename(columns={"position": "finish"}))

    def safe(fn, **kw):
        try:
            return fn(engine, team_refs, **kw)
        except Exception:
            logger.exception("%s failed", fn.__name__)
            return pd.DataFrame()

    if year is None:
        figs = [chart_season_points_2d(cs), chart_season_avg_finish_2d(traj), chart_season_split_2d(traj),
                chart_heatmap_2d(traj), chart_grid_finish_2d(gf)]
        labels = [
            ("Constructors' points", "Official points by season, labelled with the championship finish"),
            ("Average finish", "Mean classified finish by season, DNFs excluded"),
            ("Points by driver", "Each driver's points for the team per season, race + sprint"),
            ("Performance matrix", "Finish position every Grand Prix \xb7 DNF in red"),
            ("Grid vs finish", "Above the diagonal = positions gained \xb7 classified finishes"),
        ]
    else:
        figs = [chart_championship_2d(traj), chart_positions_bump_2d(traj), chart_points_gap_2d(traj),
                chart_heatmap_2d(traj), chart_grid_finish_2d(gf)]
        for f in figs[:3]:
            _gp_ticks(f, traj)
        labels = [
            ("Championship points", f"Cumulative race + sprint points, {year}"),
            ("Finish positions", f"Race-by-race classified result, {year}"),
            ("Team-mate gap", f"Points gap between the top two drivers, {year}"),
            ("Performance matrix", f"Finish position by Grand Prix, {year} \xb7 DNF in red"),
            ("Grid vs finish", f"Above the diagonal = positions gained, {year}"),
        ]

    single = year is not None
    analytics = [
        ("Pit stop efficiency \xb7 z-score", chart_pit_efficiency_2d,
         safe(pit_stop_efficiency, year=year, min_stops=3 if single else 5)),
        ("Reliability \xb7 DNF rate", chart_dnf_reliability_2d,
         safe(dnf_rate_model, year=year, min_races=3 if single else 10)),
    ]
    laps = []
    if not single:
        analytics.append(("Sector delta \xb7 green-flag laps", chart_sector_delta_2d, safe(sector_deltas)))
        laps = [("Tyre degradation \xb7 rate by compound", chart_tyre_degradation_2d, safe(tyre_degradation)),
                ("Race strategy \xb7 stint structure", chart_pit_strategy_2d, safe(pit_strategy))]
    sections = []
    for label, caption, panels in (
        ("Advanced analytics", "Pit stops and reliability" + ("" if single else ", sector pace"), analytics),
        ("Lap analysis", "FastF1 lap telemetry", laps),
    ):
        shown = [{"label": lbl, "fig": _fig_json(fn(df))} for lbl, fn, df in panels if not df.empty]
        if shown:
            sections.append({"label": label, "caption": caption, "panels": shown})

    gauges, kpis, note = _kpis(traj, cs, year)
    if year is None:
        span = f"{traj['year'].min()}–{traj['year'].max()}" if not traj.empty else ""
        scope = f"Showing all seasons \xb7 {span}"
    else:
        scope = f"Showing the {year} season"
    return {
        "figs": {f"c{i}": _fig_json(f) for i, f in enumerate(figs, 1)},
        "labels": {f"c{i}": list(lbl) for i, lbl in enumerate(labels, 1)},
        "sections": sections, "gauges": gauges, "kpis": kpis, "note": note,
        "scope": scope, "perf": "Performance \xb7 " + ("all seasons" if year is None else str(year)),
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
    cs = _constructor_final_df(engine, team_refs)

    years = sorted(int(y) for y in traj["year"].unique())
    views = {"All": _build_view(engine, team_refs, traj, cs, None)}
    for y in years:
        views[str(y)] = _build_view(engine, team_refs, traj[traj["year"] == y], cs[cs["year"] == y], y)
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
    for i in range(1, 6):
        lbl, cap = default["labels"][f"c{i}"]
        html = html.replace(f"PLACEHOLDER_L{i}A", lbl).replace(f"PLACEHOLDER_L{i}B", cap)
    html = html.replace("PLACEHOLDER_VIEWS", views_json)

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as fh:
        fh.write(html)
    logger.info("Dashboard: %s views, %.1f MB", len(views), len(html) / 1e6)
