"""
Capture the README GIF: one smooth scroll through the dashboard and back to Start Race, then the game.
Usage: python scripts/capture_dashboard_gif.py
Output: docs/preview.gif

The camera is a moving crop of high-resolution screenshots, so the page itself is not altered.
Playwright's fake clock and a stepped CSS timeline keep the motion smooth however long each
screenshot takes. The last frames dissolve into the first frame of docs/game.gif, which is then
appended as it is, never re-encoded. Requires gifski and gifsicle on PATH.
"""
import io
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from logging_utils import setup_logging

_log = setup_logging()

REPO = Path(__file__).parent.parent
HTML_PATH = REPO / "data" / "exports" / "dashboard.html"
GAME_PATH = REPO / "docs" / "game.gif"
OUT_PATH = REPO / "docs" / "preview.gif"

VIEWPORT_W, VIEWPORT_H = 1600, 1100  # taller than any shot, to leave room for motion blur
DEVICE_SCALE = 3
FRAME_MS = 40
QUALITY = 80
SEASON = "2026"
BAR_CLEARANCE = 70  # the page's sticky bar, kept out of shot once it scrolls
SHARP_SPEED = 110   # page pixels a frame the eye can still follow: only faster movement is blurred
SHUTTER = 0.5       # share of the movement beyond that which blurs

_BOX = """label => {
  const e = label[0] === '.' ? document.querySelector(label)
    : [...document.querySelectorAll('.chart-label')].find(l => l.textContent === label)?.closest('.chart-section');
  if (!e) return null;
  const b = e.getBoundingClientRect();
  return [b.x, b.y + scrollY, b.width, b.height];
}"""

# CSS animations ignore the fake clock, so they are paused and stepped with it.
_STEP_CSS = """ms => document.getAnimations().forEach(a => {
  a.pause();
  const t = (a.currentTime || 0) + ms, end = a.effect.getComputedTiming().endTime;
  if (t >= end) a.finish(); else a.currentTime = t;
})"""


def _ease(t: float) -> float:
    return t * t * (3 - 2 * t)


def _cruise(t: float, ramp: float = 0.28) -> float:
    """Speed up, hold a steady speed, slow down."""
    if t > 0.5:
        return 1 - _cruise(1 - t, ramp)
    return (t * t / (2 * ramp) if t < ramp else t - ramp / 2) / (1 - ramp)


def encode_gif(frame_dir: Path, out_path: Path, frame_ms: int, width: int, quality: int = 90):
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


def _between(start, end, t):
    """Width changes by a constant ratio, which the eye reads as a steady zoom."""
    width = start[2] * (end[2] / start[2]) ** t
    along = (width - start[2]) / (end[2] - start[2]) if abs(end[2] - start[2]) > 1 else t
    return *(a + (b - a) * along for a, b in zip(start[:2], end[:2])), width


class Camera:
    """A view is (centre x, centre y, width) in page pixels; the height follows the frame's shape."""

    def __init__(self, page, size):
        self.page, self.size, self.view, self.frames = page, size, None, []

    def at(self, label, x, y, width):
        """A view placed by fractions of an element's box, so shots survive layout changes."""
        box = self.page.evaluate(_BOX, label)
        if box is None:
            _log.error("%r not found in the %s view. Update the shots to match the dashboard.", label, SEASON)
            sys.exit(1)
        return box[0] + box[2] * x, box[1] + box[3] * y, width

    def shoot(self, view):
        cx, cy, w = view
        speed = cy - self.view[1] if self.view else 0
        self.view = view
        width, height = self.size
        h, px = w * height / width, w / width
        scroll = self.page.evaluate("y => { scrollTo(0, y); return scrollY; }", max(0, cy - VIEWPORT_H / 2))
        self.page.clock.run_for(FRAME_MS)
        self.page.evaluate(_STEP_CSS, FRAME_MS)
        left = min(max(cx - w / 2, 0), VIEWPORT_W - w)
        top = min(max(cy - scroll - h / 2, 0), VIEWPORT_H - h)

        room = min(top - (BAR_CLEARANCE if scroll else 0), VIEWPORT_H - h - top)
        blur = max(0, int(min((abs(speed) - SHARP_SPEED) * SHUTTER / 2, room) / px))
        top, h = top - blur * px, h + 2 * blur * px
        x, y = int(left), int(top)
        clip = {"x": x, "y": y, "width": min(int(w) + 2, VIEWPORT_W - x), "height": min(int(h) + 2, VIEWPORT_H - y)}
        shot = Image.open(io.BytesIO(self.page.screenshot(clip=clip, type="jpeg", quality=98)))
        area = [(left - x) * DEVICE_SCALE, (top - y) * DEVICE_SCALE]
        area += [min(area[0] + w * DEVICE_SCALE, shot.width), min(area[1] + h * DEVICE_SCALE, shot.height)]
        frame = shot.resize((width, height + 2 * blur), Image.LANCZOS, box=area)
        if blur:
            rows = np.asarray(frame, dtype=float)
            window = sum(rows[k:k + height] for k in range(2 * blur + 1)) / (2 * blur + 1)
            frame = Image.fromarray(window.round().astype("uint8"))
        self.frames.append(frame)

    def move(self, view, frames, ease=_ease):
        start = self.view
        for i in range(1, frames + 1):
            self.shoot(_between(start, view, ease(i / frames)))


def film(page, game_frame):
    cam = Camera(page, game_frame.size)

    cam.view = cam.at(".car-viewer", 0.5, 0.52, 520)
    top = VIEWPORT_W / 2, 350, VIEWPORT_W
    cam.move(top, 38)

    page.select_option("#season", SEASON)
    cam.move(top, 14)

    # The tyre chart's solid red and yellow bars overpower the film, so the scroll stops just above it.
    half_height = VIEWPORT_W * cam.size[1] / cam.size[0] / 2
    _, tyres, _ = cam.at("Tyre strategy", 0.5, 0, VIEWPORT_W)
    bottom = top[0], tyres - 10 - half_height, VIEWPORT_W
    cam.move(bottom, 130, ease=_cruise)
    cam.move(bottom, 8)

    # Back up and into the button as one move: the zoom starts before the climb has finished.
    car, button = cam.at(".car-viewer", 0.5, 0.52, VIEWPORT_W), cam.at(".race-cta", 0.5, 0.5, 330)
    climb, zoom_from, total = 52, 35, 82
    for i in range(1, total + 1):
        x, y, width = _between(car, button, _ease(max(0, i - zoom_from) / (total - zoom_from)))
        cam.shoot((x, y + (bottom[1] - car[1]) * (1 - _ease(min(1, i / climb))), width))

    button = page.locator(".race-cta").bounding_box()
    page.mouse.move(button["x"] + button["width"] / 2, button["y"] + button["height"] / 2)
    cam.move(cam.at(".race-cta", 0.5, 0.5, 300), 6)
    page.mouse.down()  # held, not released: releasing opens the game's menus
    cam.move(cam.at(".race-cta", 0.5, 0.5, 290), 4)

    first = len(cam.frames)
    cam.move(cam.at(".race-cta", 0.5, 0.5, 30), 12, ease=lambda t: t * t)
    for i in range(first, len(cam.frames)):
        t = _ease(max(0, 1.6 * (i - first + 1) / (len(cam.frames) - first + 1) - 0.6))  # zoom first, then dissolve
        cam.frames[i] = Image.blend(cam.frames[i], game_frame, t)
    return cam.frames


def main():
    require_tools()
    if shutil.which("gifsicle") is None:
        _log.error("gifsicle not found on PATH. Install it (e.g. `brew install gifsicle`).")
        sys.exit(1)
    if not GAME_PATH.exists():
        _log.error("%s not found. Run: python scripts/capture_game_gif.py", GAME_PATH)
        sys.exit(1)
    with Image.open(GAME_PATH) as game:
        game_frame = game.convert("RGB")

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": VIEWPORT_W, "height": VIEWPORT_H},
                                device_scale_factor=DEVICE_SCALE)
        page.clock.install(time=0)
        page.goto(HTML_PATH.as_uri(), wait_until="networkidle")
        page.clock.pause_at(60_000)
        page.clock.run_for(2500)
        _log.info("Filming the dashboard")
        frames = film(page, game_frame)
        browser.close()

    with tempfile.TemporaryDirectory(prefix="dashgif_") as tmp:
        tmp = Path(tmp)
        for i, frame in enumerate(frames):
            frame.save(tmp / f"f{i:04d}.png")
        intro = tmp / "intro.gif"
        encode_gif(tmp, intro, FRAME_MS, game_frame.width, QUALITY)
        _log.info("Intro: %d frames, %.1f MB. Joining %s", len(frames), intro.stat().st_size / 1_048_576, GAME_PATH.name)
        subprocess.run(["gifsicle", "--merge", "--loopcount=forever", str(intro), str(GAME_PATH), "-o", str(OUT_PATH)],
                       check=True)

    _log.info("Done. %.1f MB → %s", OUT_PATH.stat().st_size / 1_048_576, OUT_PATH)


if __name__ == "__main__":
    main()
