"""
Capture a widescreen GIF of the dashboard.
Usage: python scripts/capture_dashboard_gif.py
Output: docs/dashboard.gif

The GIF opens on the all-seasons view, switches the season filter to one year, then
glides from chart to chart in a 2.39:1 frame, pausing on each stop in STOPS long enough
to read it. Frames are captured at 2x device scale for crisp text, then encoded with
gifski. Requires gifski on PATH.
"""
import shutil
import subprocess
import sys
import tempfile
from itertools import count
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from logging_utils import setup_logging

_log = setup_logging()

REPO = Path(__file__).parent.parent
HTML_PATH = REPO / "data" / "exports" / "dashboard.html"
OUT_PATH = REPO / "docs" / "dashboard.gif"

VIEWPORT_W = 1780
VIEWPORT_H = 745
DEVICE_SCALE = 2

OPEN_FRAMES = 14
SWITCH_FRAMES = 20
GLIDE_FRAMES = 12
STOP_FRAMES = 25
SHOWCASE_SEASON = "2026"
FRAME_MS = 60
TARGET_W = 1200
QUALITY = 80

# (section heading or None, first panel): a stop shows from the heading, or else the panel, to the chart's end.
STOPS = [
    ("Where does Red Bull stand?", "Championship race"),
    ("How fast is the car?", "Qualifying gap by team"),
    (None, "Race pace gap by team"),
    ("Are both cars delivering?", "Team-mate qualifying gap"),
    ("Where are points being lost?", "Pit lane time by team"),
    (None, "Tyre strategy"),
]
BAR_CLEARANCE = 78
EDGE_GAP = 4

_STOP_BOUNDS = """([heading, label]) => {
  const byText = (sel, text) => [...document.querySelectorAll(sel)].find(e => e.textContent === text);
  const panel = byText('.chart-label', label)?.closest('.chart-section');
  const top = heading ? byText('.question h2', heading) : panel;
  if (!panel || !top) return null;
  return [top.getBoundingClientRect().top + scrollY,
          panel.querySelector('.plot').getBoundingClientRect().bottom + scrollY];
}"""


def _ease(t: float) -> float:
    return t * t * (3 - 2 * t)


def stop_scroll(page, heading, label):
    """Scroll positions at the start and end of a stop. They differ only when it is taller than the frame."""
    bounds = page.evaluate(_STOP_BOUNDS, [heading, label])
    if bounds is None:
        _log.error("%r not found in the %s view. Update STOPS to match the dashboard.", label, SHOWCASE_SEASON)
        sys.exit(1)
    top, bottom = bounds
    start = top - BAR_CLEARANCE
    return start, max(start, bottom + EDGE_GAP - VIEWPORT_H)


def encode_gif(frame_dir: Path, out_path: Path = OUT_PATH, frame_ms: int = FRAME_MS,
               width: int = TARGET_W, quality: int = 90):
    """gifski picks per-frame palettes with temporal dithering: far smaller than an
    ffmpeg palettegen encode at the same quality."""
    frames = sorted(str(f) for f in frame_dir.glob("f*.png"))
    subprocess.run(
        ["gifski", "--fps", f"{1000 / frame_ms:g}", "--width", str(width),
         "--quality", str(quality), "-o", str(out_path), *frames],
        check=True, capture_output=True,
    )


def require_tools():
    if not HTML_PATH.exists():
        _log.error("%s not found. Run: python scripts/run_analysis.py --export", HTML_PATH)
        sys.exit(1)
    if shutil.which("gifski") is None:
        _log.error("gifski not found on PATH. Install it (e.g. `brew install gifski`).")
        sys.exit(1)


def main():
    require_tools()

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    url = HTML_PATH.as_uri()

    _log.info("Launching browser → %s", url)

    with tempfile.TemporaryDirectory(prefix="dashgif_") as tmp:
        frame_dir = Path(tmp)

        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--use-gl=angle", "--ignore-gpu-blocklist"])
            page = browser.new_page(
                viewport={"width": VIEWPORT_W, "height": VIEWPORT_H},
                device_scale_factor=DEVICE_SCALE,
            )

            page.goto(url, wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(2500)

            frame = count()

            def shoot(wait_ms=FRAME_MS):
                page.wait_for_timeout(wait_ms)
                page.screenshot(path=str(frame_dir / f"f{next(frame):04d}.png"))

            def scroll(start, end, frames):
                for i in range(1, frames + 1):
                    page.evaluate("y => window.scrollTo(0, y)", start + (end - start) * _ease(i / frames))
                    shoot(18)

            for _ in range(OPEN_FRAMES):
                shoot()
            page.select_option("#season", SHOWCASE_SEASON)
            for _ in range(SWITCH_FRAMES):
                shoot()
            position = 0
            for heading, label in STOPS:
                start, end = stop_scroll(page, heading, label)
                scroll(position, start, GLIDE_FRAMES)
                scroll(start, end, STOP_FRAMES)
                position = end
            total = next(frame)
            _log.info("Captured %d frames", total)

            browser.close()

        _log.info("Encoding GIF (gifski, %dms/frame, %dpx wide) → %s", FRAME_MS, TARGET_W, OUT_PATH)
        encode_gif(frame_dir, quality=QUALITY)

    size_mb = OUT_PATH.stat().st_size / 1_048_576
    _log.info("Done. %d frames · %.1f MB → %s", total, size_mb, OUT_PATH)


if __name__ == "__main__":
    main()
