"""
Capture a cinematic GIF of the race sim, shot like a TV broadcast with the HUD hidden.
Usage: python scripts/capture_game_gif.py
Output: docs/game.gif

Four shots of one scripted race in headless Chromium: the grid at lights out, a trackside
pan, a low chase and the cockpit. Playwright's fake clock steps the game a fixed frame at a
time, so the GIF is smooth however slowly WebGL renders headless, and a seeded Math.random
makes every run identical. A small autopilot drives the player car with smooth analog
steering and the arrow keys for throttle and brake. Requires gifski on PATH.
"""
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from capture_dashboard_gif import HTML_PATH, encode_gif, require_tools
from logging_utils import setup_logging

_log = setup_logging()

REPO = Path(__file__).parent.parent
OUT_PATH = REPO / "docs" / "game.gif"

VIEWPORT_W, VIEWPORT_H = 1280, 560
TARGET_W = 720
FRAME_MS = 100
CONTROL_MS = 50  # the autopilot runs at 20 Hz; the game clamps longer steps
SEED = 7
GRID_HOLD = 10        # frames of the grid kept before lights out
TRACKSIDE_WP = 300    # waypoint of the trackside camera: apex of the hairpin
TRACKSIDE_SIDE = -1   # right-hand barrier, on the inside
TRACKSIDE_GAP = 50    # metres out: the car has just cleared the inside fence

# Drives the racing line with pure pursuit steering and the game's own speed profile, easing off
# behind a car on the same line. Contact damage is wiped so the car stays clean for the camera.
AUTOPILOT = """window._cap={steer:null,drive:function(){
  var k=keys;P.damage=P.dmgFront=P.dmgRear=0;
  if(gameState!=='RACING'||P.pitState!=='NONE'){_cap.steer=null;k.ArrowDown=false;k.ArrowUp=true;return [gameState,P.pitState];}
  var t=trackProj(P.x,P.z,P.tIdx),ah=t.s+4+P.speed*0.16,q=trackAt(ah),L=lineLat(ah),tx=q.x+q.px*L-P.x,tz=q.z+q.pz*L-P.z;
  var a=Math.atan2(tx,tz)-P.heading;a=Math.atan2(Math.sin(a),Math.cos(a));
  var ay=CAR.mu*weather.gripMul*(9.81+CAR.down*P.speed*P.speed/CAR.m),base=CAR.a+CAR.b;
  var lim=Math.min(CAR.steerMax,base*ay/Math.max(P.speed*P.speed,40)+0.03);
  _cap.steer=Math.max(-1,Math.min(1,Math.atan(2*Math.sin(a)/Math.hypot(tx,tz)*base)/lim*1.05));
  var vt=LINE_V[(P.tIdx+2+Math.round(P.speed*0.03))%N]*0.93;
  AI.forEach(function(o){var g=((o._s-t.s)%N+N)%N;
    if(!o.dnf&&!inPit(o)&&g<20&&Math.abs(o._lat-t.lat)<2.4) vt=Math.min(vt,o.speed+(g*WPD-9-P.speed*0.05)*1.3);});
  k.ArrowUp=P.speed<vt;k.ArrowDown=P.speed>vt+1.5;return [gameState,P.pitState];
}};
"""

# Broadcast cameras. Each runs right after the game's own camera and overrides it for the frame.
# along/lat/up are metres in the track's frame; lat is positive to the driver's left.
CAMERAS = """
_cap.place=function(s,lat,up,to,fov){var t=trackAt(s);
  gameCam.position.set(t.x+t.px*lat,t.y+up,t.z+t.pz*lat);gameCam.lookAt(to.x,to.y+RIDE_H+0.35,to.z);
  gameCam.fov=fov;gameCam.updateProjectionMatrix();};
_cap.gap=function(){return ((_cap.at-trackProj(P.x,P.z,P.tIdx).s)%N+N)%N*WPD;};
_cap.shots={
  grid:function(){var c=gridSlot(4),t=trackAt(c.ti);_cap.t=(_cap.t||0)+1;
    _cap.place(GRID_FRONT+(11-_cap.t*0.025)/WPD,-TW*0.5+0.6,0.75,{x:t.x,y:t.y,z:t.z},30);},
  trackside:function(){var g=_cap.gap(),d=Math.min(g,N*WPD-g);
    _cap.place(_cap.at,_cap.side*(wallAt(_cap.at,_cap.side)-0.8),1.5,P,Math.max(16,Math.min(46,1100/Math.max(d,1))));},
  chase:function(){var h=P.heading-0.16,fx=Math.sin(h),fz=Math.cos(h);
    gameCam.position.set(P.x-fx*6.2,P.y+RIDE_H+0.75,P.z-fz*6.2);gameCam.lookAt(P.x+fx*8,P.y+RIDE_H+0.75,P.z+fz*8);
    gameCam.fov=58;gameCam.updateProjectionMatrix();}
};
"""

HIDE_OVERLAYS = """#hud,#lights-bar,#go-flash,#grid-msg,#game-overlay>div:not(#map-select):not(#livery-select):not(#tire-select)
{opacity:0!important;visibility:hidden!important}"""

# Hooks the autopilot into the game's scope without changing the shipped page. Keyboard steering
# is all-or-nothing; a smooth driver needs a dial.
PATCHES = [
    ("window._qaGame=function(){", AUTOPILOT + CAMERAS + "window._qaGame=function(){"),
    ("  P.steerSm+=Math.max(-sr,Math.min(sr,si-P.steerSm));",
     "  if(_cap.steer!=null) si=_cap.steer;P.steerSm+=Math.max(-sr,Math.min(sr,si-P.steerSm));"),
    ("  updateCamera(dt);\n",
     "  updateCamera(dt);aiLabels.forEach(function(l){l.visible=false;});if(_cap.shot) _cap.shots[_cap.shot]();\n"),
]

SEED_RANDOM = """(function(){var a=%d;Math.random=function(){a|=0;a=a+0x6D2B79F5|0;
var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};})();"""


class Recorder:
    def __init__(self, page, frame_dir: Path):
        self.page, self.frame_dir, self.frames = page, frame_dir, 0

    def step(self, capture: bool):
        for _ in range(FRAME_MS // CONTROL_MS):
            self.page.clock.run_for(CONTROL_MS)
            state = self.page.evaluate("_cap.drive()")
        if capture:
            self.page.screenshot(path=str(self.frame_dir / f"f{self.frames:04d}.png"))
            self.frames += 1
        return state

    def run(self, ms: int, capture: bool = True):
        for _ in range(ms // FRAME_MS):
            state = self.step(capture)
        return state

    def until(self, done, capture: bool, limit_ms: int = 240_000):
        for _ in range(limit_ms // FRAME_MS):
            state = self.step(capture)
            if done(*state):
                return state
        raise RuntimeError(f"Timed out waiting for game state (last: {state})")


def main():
    require_tools()
    html = HTML_PATH.read_text()
    for anchor, patch in PATCHES:
        if html.count(anchor) != 1:
            _log.error("Game hook anchor %r not found exactly once in %s; update PATCHES.", anchor, HTML_PATH)
            sys.exit(1)
        html = html.replace(anchor, patch)

    with tempfile.TemporaryDirectory(prefix="gamegif_") as tmp:
        tmp = Path(tmp)
        game_html = tmp / "game.html"
        game_html.write_text(html)
        frame_dir = tmp / "frames"
        frame_dir.mkdir()

        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--use-gl=angle", "--ignore-gpu-blocklist"])
            page = browser.new_page(viewport={"width": VIEWPORT_W, "height": VIEWPORT_H})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(SEED_RANDOM % SEED)
            page.clock.install(time=0)
            page.goto(game_html.as_uri())
            page.clock.pause_at(60_000)  # otherwise real time leaks in between steps
            page.clock.run_for(2500)

            page.click("#f1car", force=True)
            page.clock.run_for(2500)
            page.keyboard.press("Digit1")
            page.clock.run_for(1600)
            page.keyboard.press("Digit1")
            page.clock.run_for(1600)
            page.keyboard.press("Digit1")
            rec = Recorder(page, frame_dir)

            page.add_style_tag(content=HIDE_OVERLAYS)

            def shot(name):
                page.evaluate("n => { _cap.shot = n; }", name)

            _log.info("Shot 1: lights out")
            shot("grid")
            rec.until(lambda gs, _: gs == "RACING", capture=True)
            for f in sorted(frame_dir.glob("f*.png"))[:-GRID_HOLD]:
                f.unlink()
            rec.run(3300)

            _log.info("Shot 2: trackside")
            shot(None)
            page.evaluate("([at, side]) => { _cap.at = at; _cap.side = side; }", [TRACKSIDE_WP, TRACKSIDE_SIDE])
            rec.until(lambda *_: page.evaluate("_cap.gap()") < TRACKSIDE_GAP, capture=False)
            shot("trackside")
            rec.run(2300)

            _log.info("Shot 3: chase")
            shot("chase")
            rec.run(2500, capture=False)
            rec.run(3000)

            _log.info("Shot 4: cockpit")
            shot(None)
            page.keyboard.press("KeyC")
            rec.run(1500, capture=False)
            rec.run(2600)

            browser.close()
            if errors:
                _log.error("Page errors during capture: %s", errors)
                sys.exit(1)

        _log.info("Encoding %d frames → %s", len(list(frame_dir.glob("f*.png"))), OUT_PATH)
        encode_gif(frame_dir, OUT_PATH, FRAME_MS, TARGET_W, quality=75)

    _log.info("Done. %.1f MB → %s", OUT_PATH.stat().st_size / 1_048_576, OUT_PATH)


if __name__ == "__main__":
    main()
