// import the threejs module, which contains the functions of the ThreeJS library
import * as THREE from "https://cdn.skypack.dev/three@0.145.0/build/three.module.js";
import { OrbitControls } from "https://cdn.skypack.dev/three@0.145.0/examples/jsm/controls/OrbitControls.js";
import { VRButton } from "https://esm.sh/three@0.145.0/examples/jsm/webxr/VRButton.js";
import { LookingGlassWebXRPolyfill, LookingGlassConfig } from "@lookingglass/webxr";

// ============ Display profiles (Looking Glass Portrait vs 27") ============
// The scene *geometry* (targetX/Y/Z, trackballX/Y) is display-independent and lives in
// lgViewConfig below. What changes between a shallow Portrait and the deep 5K landscape
// 27" is the DEPTH BUDGET and framing, expressed here as multipliers applied on top of the
// per-view depthiness / targetDiam / fovy baselines (which are the values hand-tuned on the
// Portrait). @lookingglass/webxr 0.6.0 already reads the connected display's quilt layout,
// resolution and calibration from Looking Glass Bridge automatically — we only re-tune the
// perceptual knobs here.
//
//   portrait          : identity — preserves the exact values tuned on the Portrait.
//   looking_glass_27  : the 27" has ~16" of virtual depth (vs Portrait's shallow volume) and
//                       a 16:9 landscape panel, so we push depth harder and widen the volume.
//                       These multipliers are a sane STARTING POINT — fine-tune on hardware
//                       (bump depthinessMul/targetDiamMul up for more 3D, down if it ghosts).
// The `quilt` field fixes a real bug, not just tuning: webxr 0.6.0 (and even current main)
// picks quilt layout by hardcoded serial-prefix table (LKG-P, LKG-E, ... up to LKG-L). The
// 27" (2025) is NOT in that table, so it falls into the default case: quiltWidth=1,
// quiltHeight=1 → numViews=1 → a single flat 2D view on the display. Setting
// columns/rows/quiltResolution explicitly bypasses the table entirely (the getters check
// _viewControls overrides first). 8×6 @ 7680×4320 is the official 27" landscape quilt spec.
const DISPLAY_PROFILES = {
  portrait:         { label: "Looking Glass Portrait", depthinessMul: 1.0, targetDiamMul: 1.0, fovyMul: 1.0, quilt: null },
  looking_glass_27: { label: 'Looking Glass 27"',      depthinessMul: 1.8, targetDiamMul: 1.4, fovyMul: 1.0,
                      quilt: { resolution: { width: 7680, height: 4320 }, columns: 8, rows: 6 } },
};

// Apply (or clear) the quilt-layout override for the active profile. null restores the
// polyfill's serial-based auto-detection (correct for the Portrait, which IS in its table).
function applyProfileQuilt() {
  const profile = DISPLAY_PROFILES[activeProfileKey] || DISPLAY_PROFILES.portrait;
  const q = profile.quilt;
  LookingGlassConfig.quiltResolution = q ? q.resolution : null;
  LookingGlassConfig.columns         = q ? q.columns    : null;
  LookingGlassConfig.rows            = q ? q.rows       : null;
}

// Pick the active profile from the ?display= URL param so a single deployed page works on
// both devices (e.g. .../lookingglass/?display=27). Defaults to Portrait to keep the
// known-good behaviour. A live selector (createJumpButtons) can switch it at runtime too.
function normalizeProfileKey(raw) {
  const v = String(raw || "").toLowerCase();
  if (v === "27" || v === "lg27" || v === "27inch" || v === "looking_glass_27") return "looking_glass_27";
  return "portrait";
}
let activeProfileKey = normalizeProfileKey(
  new URLSearchParams(window.location.search).get("display")
);

// --- Looking Glass Portrait setup ---
// LG pose math (from polyfill source):
//   translate(target) → rotate(trackballX, Y-axis) → rotate(-trackballY, X-axis) → translate(+Z by focalDist)
// So trackballX = azimuth (orbit around Y), trackballY = elevation (around X).
// Default camera is on +Z side of target looking in -Z direction.
//   trackballX =  π/2   → camera at +X side, looking -X
//   trackballX =  π     → camera at -Z side, looking +Z
//   trackballX = -π/2   → camera at -X side, looking +X   (NOT above — common misconception)
//   trackballY =  π/2   → camera directly above target, looking straight down (true bird's-eye)
// distance formula: focalDistance = (targetDiam/2) / tan(fovy/2)
LookingGlassConfig.targetX   = 1.37;
LookingGlassConfig.targetY   = 0.68;
LookingGlassConfig.targetZ   = -49.68;
LookingGlassConfig.targetDiam = 6;
LookingGlassConfig.fovy      = (60 * Math.PI) / 180;
LookingGlassConfig.depthiness = 0.4;
LookingGlassConfig.trackballX = Math.PI / 2;
LookingGlassConfig.trackballY = 0;
LookingGlassConfig.inlineView = 1;
applyProfileQuilt(); // must run before entering XR so the quilt framebuffer is sized right
new LookingGlassWebXRPolyfill();

// The scene.js will create the scene for rendering
import scene, { mixers, carModel } from "./scene.js";

// ----- Camera
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  2000
);
camera.position.set(0, 80, 200);

// ----- Renderer (explicitly keep depth buffer on)
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  depth: true,   // ensure a depth buffer is created
  alpha: false
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setClearColor(0x202a3a, 1);
document.body.appendChild(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;

// Enable depth test explicitly
const gl = renderer.getContext();
gl.enable(gl.DEPTH_TEST);

// Add the "Enter Looking Glass" button (only appears when a LG device is connected)
document.body.appendChild(VRButton.createButton(renderer));

// ========================= OrbitControls (orbiting camera) =========================
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;      // smooth orbiting
controls.dampingFactor = 0.08;
controls.target.set(0, 10, -20);    // look at scene center
controls.minDistance = 1;
controls.maxDistance = 500;

// Helpers to sample a cubic Bézier for the car path.
function cubicBezier(t, p0, p1, p2, p3) {
  const mt = 1 - t;
  return new THREE.Vector3()
    .copy(p0).multiplyScalar(mt * mt * mt)
    .add(new THREE.Vector3().copy(p1).multiplyScalar(3 * mt * mt * t))
    .add(new THREE.Vector3().copy(p2).multiplyScalar(3 * mt * t * t))
    .add(new THREE.Vector3().copy(p3).multiplyScalar(t * t * t));
}

function cubicBezierTangent(t, p0, p1, p2, p3) {
  const mt = 1 - t;
  return new THREE.Vector3()
    .copy(p1).sub(p0).multiplyScalar(3 * mt * mt)
    .add(new THREE.Vector3().copy(p2).sub(p1).multiplyScalar(6 * mt * t))
    .add(new THREE.Vector3().copy(p3).sub(p2).multiplyScalar(3 * t * t));
}

// Simple car drive animation state with two Bézier segments (via a waypoint).
// All control points sit between start and end for a smooth forward path.
const carDrive = {
  start: new THREE.Vector3(0, 0, 0),
  waypoint: new THREE.Vector3(140, 0, -35),
  end: new THREE.Vector3(280, 0, -70),
  control1a: new THREE.Vector3(60, 0, -10),
  control2a: new THREE.Vector3(120, 0, -25),
  control1b: new THREE.Vector3(160, 0, -45),
  control2b: new THREE.Vector3(240, 0, -60),
  duration: 12, // seconds
  elapsed: 0,
  active: false,
  yawOffset: Math.PI / 2, // rotate model so its front faces travel direction
};
carModel.position.copy(carDrive.start);

// Simple car drive animation state (from car's start to restaurant area).
// Predefined views for quick jumps between key animations.
// Character cameras moved ~2 units forward along their view direction to tighten framing.
const views = {
  character1: {
    position: new THREE.Vector3(2.37, 0.68, -50.18),
    target: new THREE.Vector3(1.37, 0.18, -49.68),
  },
  mapAndCar: {
    position: new THREE.Vector3(-20, 160, -40),
    target: new THREE.Vector3(-20, 0, -60),
  },
  character2: {
    position: new THREE.Vector3(307.22, 4.5, -85.1),
    target: new THREE.Vector3(306.22, 4.5, -84.6),
  },
};

let activeView = "character1";

// Audio clips for view switches.
const ambienceAudio = new Audio(
  new URL("../sound/QuickSounds.mp3", import.meta.url).href
);
ambienceAudio.loop = true;
const carAudio = new Audio(
  new URL("../sound/car-engine-ignition-fail-352768.mp3", import.meta.url).href
);
carAudio.loop = false;

function stopAllAudio() {
  [ambienceAudio, carAudio].forEach((a) => {
    a.pause();
    a.currentTime = 0;
  });
}

function playAudioForView(name) {
  stopAllAudio();
  if (name === "mapAndCar") {
    carAudio.play().catch(() => {});
  } else if (name === "character1" || name === "character2") {
    ambienceAudio.play().catch(() => {});
  }
}

// LG config per view.
// Rotation fix (2026-04-20): character views were showing ~90° to the left and mapAndCar
// ~90° to the right, because:
//   - character views used trackballX=π (camera behind target). Rotating trackballX by -π/2
//     to π/2 puts the camera on the +X side looking -X, which the LG hardware renders with
//     horizontal parallax that matches the character's profile depth.
//   - mapAndCar used trackballX=-π/2 which is actually a SIDE view (camera at -X), not a
//     bird's-eye. True bird's-eye requires the elevation axis: trackballY=π/2 lifts the
//     camera straight up with horizontal baseline preserved.
// targetDiam is also bumped slightly for character views to give visible depth without
// increasing depthiness (which causes ghosting).
const lgViewConfig = {
  character1: { targetX: 1.37, targetY: 0.68, targetZ: -49.68, targetDiam: 6,   fovy: (60 * Math.PI) / 180, depthiness: 0.4,  trackballX: Math.PI / 2, trackballY: 0 },
  mapAndCar:  { targetX: -20,  targetY: 0,    targetZ: -60,    targetDiam: 160, fovy: (40 * Math.PI) / 180, depthiness: 0.35, trackballX: 0,           trackballY: Math.PI / 2 },
  character2: { targetX: 306.22, targetY: 4.5, targetZ: -84.6, targetDiam: 6,   fovy: (60 * Math.PI) / 180, depthiness: 0.4,  trackballX: Math.PI / 2, trackballY: 0 },
};

function applyLGConfig(name) {
  const cfg = lgViewConfig[name];
  if (!cfg) return;
  // Geometry (target/trackball) is display-independent; the depth/framing knobs get scaled
  // by the active display profile. See DISPLAY_PROFILES at the top of this file.
  const profile = DISPLAY_PROFILES[activeProfileKey] || DISPLAY_PROFILES.portrait;
  LookingGlassConfig.targetX    = cfg.targetX;
  LookingGlassConfig.targetY    = cfg.targetY;
  LookingGlassConfig.targetZ    = cfg.targetZ;
  LookingGlassConfig.targetDiam = cfg.targetDiam * profile.targetDiamMul;
  LookingGlassConfig.fovy       = cfg.fovy       * profile.fovyMul;
  LookingGlassConfig.depthiness = cfg.depthiness * profile.depthinessMul;
  LookingGlassConfig.trackballX = cfg.trackballX ?? 0;
  LookingGlassConfig.trackballY = cfg.trackballY ?? 0;
}

function jumpToView(view, name) {
  camera.position.copy(view.position);
  controls.target.copy(view.target);
  controls.update();
  if (name) {
    activeView = name;
    applyLGConfig(name);
    if (name === "mapAndCar") {
      // Start the drive animation when entering Map + Car view.
      carDrive.elapsed = 0;
      carDrive.active = true;
      carModel.position.copy(carDrive.start);
      carModel.rotation.set(0, 0, 0);
    } else {
      // Reset car when leaving this view.
      carDrive.active = false;
      carDrive.elapsed = 0;
      carModel.position.copy(carDrive.start);
      carModel.rotation.set(0, 0, 0);
    }
    playAudioForView(name);
  }
}

// UI buttons to jump between the three camera presets.
function createJumpButtons() {
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.top = "16px";
  container.style.left = "16px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  container.style.gap = "8px";
  container.style.zIndex = "10";

  // Target-display selector. Only affects the holographic (XR) output — the 2D browser
  // preview is identical either way. Mirrors the ?display= URL param.
  const select = document.createElement("select");
  select.style.padding = "8px 10px";
  select.style.border = "none";
  select.style.borderRadius = "6px";
  select.style.background = "#1f2937";
  select.style.color = "#fff";
  select.style.fontWeight = "600";
  select.style.cursor = "pointer";
  select.style.boxShadow = "0 2px 8px rgba(0,0,0,0.25)";
  Object.entries(DISPLAY_PROFILES).forEach(([key, { label }]) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = label;
    select.appendChild(opt);
  });
  select.value = activeProfileKey;
  select.addEventListener("change", () => {
    activeProfileKey = select.value;
    applyLGConfig(activeView);  // re-apply the current view under the new profile
    applyProfileQuilt();        // swap quilt layout; re-enter XR if a session is active
  });
  container.appendChild(select);

const configs = [
    { id: "character1", label: "Character Animation 1", view: views.character1 },
    { id: "mapAndCar", label: "Map + Car", view: views.mapAndCar },
    { id: "character2", label: "Character Animation 2", view: views.character2 },
  ];

  configs.forEach(({ id, label, view }) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.style.padding = "8px 12px";
    btn.style.border = "none";
    btn.style.borderRadius = "6px";
    btn.style.background = "#2f80ed";
    btn.style.color = "#fff";
    btn.style.fontWeight = "600";
    btn.style.cursor = "pointer";
    btn.style.boxShadow = "0 2px 8px rgba(0,0,0,0.25)";
    btn.addEventListener("click", () => jumpToView(view, id));
    container.appendChild(btn);
  });

  document.body.appendChild(container);
}

createJumpButtons();
jumpToView(views.character1, "character1");

// ---- LG diagnostic overlay (bottom-left) ----
// Shows what the polyfill actually got from Bridge + the effective quilt layout, so a
// "flat 2D output" can be diagnosed on sight without DevTools:
//   serial: (none)      → Bridge never reported a device to the legacy holoplay-core
//                         protocol — check Bridge is running / up to date.
//   quilt: 1×1 (1 view) → serial unknown to the polyfill's hardcoded table and no
//                         override active — THIS is what renders as flat 2D.
function createLGDebugOverlay() {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;bottom:8px;left:8px;z-index:10;padding:6px 10px;" +
    "font:11px/1.5 monospace;color:#9fe8a0;background:rgba(0,0,0,0.65);" +
    "border-radius:6px;pointer-events:none;white-space:pre";
  document.body.appendChild(el);
  setInterval(() => {
    let text;
    try {
      const cal = LookingGlassConfig.calibration;
      const serial = cal && cal.serial ? cal.serial : "(none — Bridge reported no device!)";
      const cols = LookingGlassConfig.quiltWidth;
      const rows = LookingGlassConfig.quiltHeight;
      const qr = LookingGlassConfig.quiltResolution;
      const flat = cols * rows <= 1 ? "  ⚠ 1 view = FLAT 2D" : "";
      text =
        `profile: ${activeProfileKey}\n` +
        `serial : ${serial}\n` +
        `screen : ${cal?.screenW?.value ?? "?"}×${cal?.screenH?.value ?? "?"}\n` +
        `quilt  : ${cols}×${rows} (${cols * rows} views) @ ${qr.width}×${qr.height}${flat}`;
    } catch (e) {
      text = "LG debug: " + e.message;
    }
    el.textContent = text;
  }, 1000);
}
createLGDebugOverlay();

// ========================= Resize handling =========================
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ========================= Render loop (drawing) =========================
const clock = new THREE.Clock();

function render() {
  controls.update();                // required when enableDamping = true
  const delta = clock.getDelta();

  // Drive the car toward the restaurant.
  if (carDrive.active) {
    carDrive.elapsed += delta;
    const tLinear = Math.min(carDrive.elapsed / carDrive.duration, 1);
    // Ease in/out: slow start and end, faster mid-section.
    const t = tLinear * tLinear * (3 - 2 * tLinear);
    // Split into two segments: start -> waypoint, waypoint -> end
    const isFirst = t < 0.5;
    const localT = isFirst ? t * 2 : (t - 0.5) * 2;
    const p0 = isFirst ? carDrive.start : carDrive.waypoint;
    const p1 = isFirst ? carDrive.control1a : carDrive.control1b;
    const p2 = isFirst ? carDrive.control2a : carDrive.control2b;
    const p3 = isFirst ? carDrive.waypoint : carDrive.end;

    const pos = cubicBezier(localT, p0, p1, p2, p3);
    carModel.position.copy(pos);

    const tangent = cubicBezierTangent(localT, p0, p1, p2, p3).normalize();
    carModel.rotation.y = Math.atan2(tangent.x, tangent.z) + carDrive.yawOffset;
    if (t >= 1) carDrive.active = false;
  }

  // If in Map + Car view, keep camera and LG target following the car.
  if (activeView === "mapAndCar") {
    const followOffset = new THREE.Vector3(0, 160, 40);
    const lookAt = carModel.position;
    camera.position.copy(lookAt).add(followOffset);
    controls.target.copy(lookAt);
    LookingGlassConfig.targetX = lookAt.x;
    LookingGlassConfig.targetY = lookAt.y;
    LookingGlassConfig.targetZ = lookAt.z;
    // trackballX stays at -Math.PI/2 (set by applyLGConfig), not overridden here
  }

  mixers.forEach((m) => m.update(delta));
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(render);
