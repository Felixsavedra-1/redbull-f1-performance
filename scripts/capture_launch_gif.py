"""
Capture the README launch button: the studio car in the Japan livery, cut out and spinning.
Usage: python scripts/capture_launch_gif.py
Output: docs/launch.gif (dark pages), docs/launch-light.gif (light pages)

GIF pixels are either solid or clear, so the car is masked with a flat-colour render and
given a thin outline in the page colour. One full turn, so the loop has no seam.
Requires gifski on PATH.
"""
import base64
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from capture_dashboard_gif import HTML_PATH, encode_gif, require_tools
from logging_utils import setup_logging

_log = setup_logging()

DOCS = Path(__file__).parent.parent / "docs"
FPS = 15
FRAMES = 6 * FPS
WIDTH, HEIGHT = 440, 200

LIVERY = "JPN"  # a key of LIVERIES in scripts/game/f1fx.js

# rim is the back light that draws the car's edge
THEMES = {
    "launch.gif": {"outline": [13, 17, 23], "exposure": 1.0, "rim": 1.0},
    "launch-light.gif": {"outline": [150, 154, 162], "exposure": 0.95, "rim": 0.6},
}

SETUP = """([theme, livery, W, H]) => {
  const {renderer, camera, car: stock, studioCar} = window._f1Showcase, scene = stock.parent;
  const car = studioCar(livery); scene.remove(stock);
  window.requestAnimationFrame = () => 0;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.setClearColor(0, 0);
  renderer.toneMappingExposure = theme.exposure;
  const rim = new THREE.DirectionalLight(0x9db8e8, theme.rim);
  rim.position.set(-6, 5, -6); scene.add(rim);

  car.rotation.y = 0; car.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(car), mid = box.getCenter(new THREE.Vector3());
  const pivot = new THREE.Group();  // the model's origin is not its middle
  pivot.position.copy(mid); car.position.sub(mid); pivot.add(car); scene.add(pivot);
  camera.aspect = W / H; camera.fov = 9.8;
  camera.position.set(mid.x, mid.y + 5.2, mid.z + 16.5);
  camera.lookAt(mid); camera.updateProjectionMatrix();

  const out = document.createElement('canvas'), ctx = out.getContext('2d', {willReadFrequently: true});
  out.width = W; out.height = H;
  const flat = new THREE.MeshBasicMaterial({color: 0xffffff, side: THREE.DoubleSide});
  const grab = () => {
    ctx.clearRect(0, 0, W, H); renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, 0); return ctx.getImageData(0, 0, W, H);
  };
  window._pose = x => {
    pivot.rotation.y = 2 * Math.PI * x;
    const image = grab(), px = image.data;
    scene.overrideMaterial = flat; const hull = grab().data; scene.overrideMaterial = null;
    const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && hull[4 * (y * W + x) + 3] > 127;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = 4 * (y * W + x), inside = solid(x, y);
      const edge = !inside && (solid(x-1, y) || solid(x+1, y) || solid(x, y-1) || solid(x, y+1));
      if (edge) for (let c = 0; c < 3; c++) px[i + c] = theme.outline[c];
      px[i + 3] = inside || edge ? 255 : 0;
    }
    ctx.putImageData(image, 0, 0);
    return out.toDataURL('image/png').split(',')[1];
  };
}"""


def capture(name: str):
    with sync_playwright() as p, tempfile.TemporaryDirectory(prefix="launchgif_") as tmp:
        browser = p.chromium.launch(args=["--use-gl=angle", "--ignore-gpu-blocklist"])
        page = browser.new_page()
        page.goto(HTML_PATH.as_uri(), wait_until="networkidle")
        page.evaluate(SETUP, [THEMES[name], LIVERY, WIDTH, HEIGHT])
        for i in range(FRAMES):
            png = page.evaluate("x => _pose(x)", i / FRAMES)
            (Path(tmp) / f"f{i:04d}.png").write_bytes(base64.b64decode(png))
        browser.close()
        encode_gif(Path(tmp), DOCS / name, 1000 / FPS, WIDTH)
    _log.info("Done. %.1f MB → %s", (DOCS / name).stat().st_size / 1_048_576, DOCS / name)


def main():
    require_tools()
    with ThreadPoolExecutor() as pool:
        list(pool.map(capture, THEMES))


if __name__ == "__main__":
    main()
