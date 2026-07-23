# Looking Glass 3D Interactive Scene

A browser-based interactive 3D scene built with [Three.js](https://threejs.org/) (r145), rendered holographically on [Looking Glass](https://lookingglassfactory.com/) light field displays via WebXR.

**Live demo:** https://xin-ray.github.io/lookingglass/

| Display | Link |
|---------|------|
| Looking Glass Portrait | https://xin-ray.github.io/lookingglass/ |
| Looking Glass 27" | https://xin-ray.github.io/lookingglass/?display=27 |

## Viewing in 3D

Requires a Looking Glass display.

1. Install and run **Looking Glass Bridge** (2.x — older versions won't detect the 27").
2. Open the link above in **Chrome**, in **windowed mode** (not fullscreen).
3. Click **Enter XR**. A small quilt preview window appears.
4. Drag that window onto the Looking Glass display.
5. **Double-click** it — the hologram appears.

Without a Looking Glass connected, the page still runs as a normal 3D scene you can orbit with the mouse.

## The scene

Three camera presets, switchable from the on-screen buttons:

- **Character Animation 1** — close-up near the 1995 restaurant
- **Map + Car** — bird's-eye view; triggers a 12-second Bézier car drive with camera follow
- **Character Animation 2** — close-up near the 2010 restaurant

Ambient audio plays on the character views; an engine sound plays during the car drive.

## Multi-display support

Scene geometry (camera targets, orbit angles) is display-independent. The depth and framing
knobs (`depthiness`, `targetDiam`, `fovy`) are scaled per display by `DISPLAY_PROFILES` in
`scripts/main.js`, since the 27" has a far larger depth budget (~16") than the Portrait.

Select a profile via the `?display=` URL parameter (`27` / `portrait`) or the dropdown in the
top-left corner. The Portrait profile uses identity multipliers, so its tuning is unchanged.

Quilt layout, resolution and calibration are **not** hardcoded — `@lookingglass/webxr` 0.6.0
reads them from Bridge for whichever display is connected.

> The 27" multipliers are a calculated starting point and have not yet been validated on
> hardware. See `CLAUDE.md` for tuning guidance.

## Running locally

No build step. Serve with the included multi-threaded server (needed locally so concurrent
GLTF loads don't drop connections):

```bash
python serve.py
```

Then open http://localhost:8080.

## Tech notes

- Three.js **r145** via ESM + importmap — no bundler. Uses the r145-era `outputEncoding = sRGBEncoding` API.
- `@lookingglass/webxr@0.6.0` loaded with the `?bundle` flag, which is required: without it the
  polyfill's dependencies split across modules and `XRSession instanceof` checks fail.
- Assets are glTF 2.0 with DRACO compression and PBR textures.

## Credits

3D models and audio are third-party assets used for this demo scene.
