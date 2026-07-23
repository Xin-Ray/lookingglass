# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Project

No build step required. Serve via the included multi-threaded server (required for concurrent GLTF loading):

```bash
python serve.py
```

Then navigate to `http://localhost:8080`. Chrome only (not Safari). Browser must be in windowed mode, not fullscreen.

## Architecture

A browser-based 3D interactive scene built with Three.js (v0.145.0). No bundler — all modules use ES6 `import` with CDN URLs or relative paths.

**Entry point**: `index.html` → `scripts/main.js`

### CDN / importmap

`index.html` contains an importmap that remaps all `cdn.skypack.dev/three@0.145.0` URLs to `esm.sh/three@0.145.0`. All source files keep the Skypack URL as the import specifier; the importmap handles resolution at runtime. `@lookingglass/webxr` is mapped to `esm.sh/@lookingglass/webxr@0.6.0?bundle` — the `?bundle` flag is critical: it forces esm.sh to inline all dependencies into one file, preventing the `XRSession` class from being defined twice (which breaks the `instanceof` checks inside the polyfill).

### Key modules

- **`scripts/main.js`**: Renderer setup (ACES tone mapping, shadow maps, `outputEncoding = sRGBEncoding`, WebXR enabled), OrbitControls, `VRButton` for Looking Glass, camera at `(0, 80, 200)`, `lgViewConfig` table + `applyLGConfig()` helper, UI buttons for three preset views, and the main render loop. The loop drives: delta-time animation mixer updates, car Bézier animation, camera-follow + LG target-follow logic, and audio switching.

- **`scripts/scene.js`**: Imports all 6 model modules, places them in the scene, calls `armModelForAnimation` / `setStaticPose` to wire up animations after async load, and sets up 5 light sources. Exports `scene` (default), `mixers`, and `carModel` (the `CAR` group).

- **`models/*/index.js`**: One file per model. Each calls `GLTFLoader` + `DRACOLoader` asynchronously and returns a `THREE.Group` immediately. After load completes, the gltf result is stored on `group.userData.gltf`; if `group.userData.onLoaded` is set before load finishes, it is called with the gltf. Models: `anihuman1`, `anihuman2`, `CAR`, `map`, `res1995`, `res2010`.

### Animation system

- **Live animations**: `armModelForAnimation(model)` in `scene.js` wires up all glTF clips via `THREE.AnimationMixer` once the model loads. Used for `anihuman1`, `CAR`, `map`, `res1995`, `res2010`.
- **Static pose**: `setStaticPose(model, gltf, timeFraction)` freezes a model at a specific point in its first animation clip (default 30%). Used for `anihuman2` to avoid the T-pose.
- **Car path**: Two chained cubic Bézier segments (~280 units total, 12 s) with hermite ease-in/out (`3t² - 2t³`). Activated when entering the "Map + Car" view; camera follows with a fixed vertical offset.

### Camera views

Three preset views toggled by on-screen buttons:
| ID | Description |
|----|-------------|
| `character1` | Close-up of `anihuman1` near res1995 |
| `mapAndCar` | Bird's-eye view; starts the car drive animation |
| `character2` | Close-up of `anihuman2` near res2010 |

### Audio

Two `.mp3` files in `sound/`: ambient sound (`QuickSounds.mp3`) and car engine (`car-engine-ignition-fail-352768.mp3`). Active track switches on view change: `mapAndCar` → car engine; character views → ambience.

### Asset pipeline

All 3D assets are glTF 2.0 (`.gltf` + `.bin`) with PBR textures. DRACO compression is used — the decoder is loaded from `https://www.gstatic.com/draco/v1/decoders/`.

---

## Looking Glass Portrait integration

### 使用流程

1. 确保 **Looking Glass Bridge** 已安装并在后台运行。
2. 用 Chrome（窗口模式）打开 `http://localhost:8080`。
3. 点击页面右上角 **"Enter XR"** 按钮。
4. 浏览器弹出一个小的 quilt 预览窗口。
5. 将该窗口**拖到 Looking Glass 显示器**上。
6. **双击**窗口，全息图像即显示。

### 当前状态（2026-04-20）

基本可用：XR 按钮正常，全息窗口可弹出，三个视图均可显示。

**已解决的问题：**
- Three.js r122 → r145 升级（polyfill 需要 r141+）
- `@lookingglass/webxr` CDN 改用 `?bundle` 参数，解决 `XRSession instanceof` 双重定义导致的 `session must be a XRSession` 错误
- `outputEncoding` API：r145 使用 `sRGBEncoding`（不是 r150+ 才有的 `outputColorSpace = SRGBColorSpace`），修复 `glTexSubImage2DRobustANGLE` format mismatch
- `serve.py` 改为多线程，解决 GLTF 并发加载时的 `ERR_SOCKET_NOT_CONNECTED`
- `LookingGlassConfig` 从构造函数参数改为属性赋值方式（官方新 API）
- 每次切换视图时同步更新 `LookingGlassConfig.targetX/Y/Z`、`targetDiam`、`fovy`，mapAndCar 视图在 render loop 里实时跟随小车
- **视角 90° 旋转修复（读源码 `webxr.js` 8477 行确定）**：LG pose 构造为 `translate(target) → rotate(trackballX, Y轴) → rotate(-trackballY, X轴) → translate(+Z)`。原注释 `trackballX=-π/2 → 相机正上方` 是错的，实际是侧面（-X 方向）。mapAndCar 要真正的鸟瞰必须用 `trackballY=π/2` 抬升仰角，`trackballX` 保持 0。character 视角 `trackballX=π` 偏左 90°，改为 `π/2` 让相机在 +X 侧，基线沿 -Z 扫描与人脸前后景深对齐

**仍存在的问题 / 待调优：**
- `WebGL: INVALID_VALUE: uniform1fv: no array` × 1 —— LG quilt shader 的某个 calibration uniform 偶发为 null，暂不影响显示但需排查
- `attempted to assign baselayer twice` —— Three.js r145 的 WebXRManager 和 LG polyfill 各自设置一次 baseLayer，LG 发出警告但目前不影响渲染
- 重影调优：`depthiness = 0.1/0.15`，character 视图 `targetDiam = 1.5`，mapAndCar `targetDiam = 116`。如果 LG 显示器上仍有重影，继续调小 `depthiness` 或调小 `targetDiam`；如果 3D 感不够强，反向调大

### LG 相关参数说明（`scripts/main.js`）

| 参数 | 作用 | 当前值（character 视图） | 当前值（mapAndCar） |
|------|------|------|------|
| `targetX/Y/Z` | LG 相机阵列的焦点，必须匹配 Three.js 相机实际看的位置 | 随视图硬编码 | 实时跟随 `carModel.position` |
| `targetDiam` | 3D 体积直径；越大视差越大，越容易重影 | 6 | 160 |
| `fovy` | 每个子视角的垂直视角 | 60° | 40° |
| `depthiness` | 深度感倍率；< 1 减少重影 | 0.4 | 0.35 |
| `trackballX` | 绕 Y 轴方位角；0=前，π=后，±π/2=左右 | π/2（+X 侧看向人脸） | 0（配合 trackballY 得鸟瞰） |
| `trackballY` | 绕 X 轴仰角（源码取 `-trackballY`）；π/2=正上方 | 0 | π/2（相机正上方看下） |
| `inlineView` | 浏览器主窗口显示内容；1 = 单视角（正常预览） | 1（全局） | 1（全局） |

---

## 多设备支持：Portrait / Looking Glass 27"

### 设备参数差异

| | Portrait | Looking Glass 27" |
|---|---|---|
| 分辨率 | ~1536×2048 | 5K（5120×2880） |
| 方向 | 竖向 3:4 | **横向 16:9** |
| 视角数 | ~48 | 最多 100 |
| 虚拟景深 | 浅 | **~16 英寸（大得多）** |
| 视锥 | ~40–58° | 53° |

### 设计：几何与显示参数分离

`@lookingglass/webxr@0.6.0` 已经支持 Spatial Displays（27" 属于该系列），并且 **quilt 排布、分辨率、校准由 Bridge 从连接的设备自动读取** —— 代码里不硬编码这些，所以换设备时它们会自动适配。

因此 `scripts/main.js` 里只按显示器重新调「感知参数」，做法是把两类参数拆开：

- **场景几何**（`targetX/Y/Z`、`trackballX/Y`）—— 与显示器无关，仍然只放在 `lgViewConfig` 里，两块屏共用。
- **深度/取景参数**（`depthiness`、`targetDiam`、`fovy`）—— 与显示器相关，由 `DISPLAY_PROFILES` 里的乘数缩放。

```js
const DISPLAY_PROFILES = {
  portrait:         { depthinessMul: 1.0, targetDiamMul: 1.0, fovyMul: 1.0 },
  looking_glass_27: { depthinessMul: 1.8, targetDiamMul: 1.4, fovyMul: 1.0 },
};
```

`applyLGConfig()` 计算 `最终值 = lgViewConfig 基准值 × 当前 profile 乘数`。
`portrait` 全部为 1.0，**输出与改动前逐值完全一致，不影响已调好的 Portrait 效果**。

### 切换方式

两种，等价：

1. **URL 参数**：`?display=27`（也接受 `lg27` / `27inch` / `looking_glass_27`）。无参数或无法识别时回落到 `portrait`。
2. **页面左上角下拉框**：运行时实时切换，切换后立即对当前视图重新应用参数。

只影响全息（XR）输出；浏览器里的 2D 预览两种模式下相同。

### 27" 参数仍需真机微调

`depthinessMul: 1.8` / `targetDiamMul: 1.4` 是**基于 27" 更大景深预算推算的起始值，尚未在真机上验证过**。上机后：

- 3D 感不够强 → 调大 `depthinessMul`（先）或 `targetDiamMul`
- 出现重影 → 调小 `depthinessMul`
- 横屏下人物特写左右露出多余背景 → 微调对应视图的 `targetX/targetZ` 重新居中（改 `lgViewConfig`，不要改 profile）

### 已修复：27" 显示 2D 平面图（2026-07-23，读 0.6.0 源码确认）

症状：完整流程走通（Bridge 2.x、Enter XR、拖窗、双击),Studio 全息正常,但我们页面输出一张**平的 2D 画面**。

根因：`@lookingglass/webxr@0.6.0`（2024-07 发布,至今是 npm 最新版,连 GitHub main 分支也一样）的
quilt 布局按**序列号前缀硬编码查表**（`LKG-2K/4K/8K/P/A/B/D/F/E/H/J/K/L`）。27"（2025-04 上市）
不在表里 → `default` 分支返回 **quiltWidth=1, quiltHeight=1 → numViews=1** → 只渲染一个视角 →
显示器上就是平面 2D。Studio 正常是因为它走 Bridge 新 API,不用这张 JS 表。

修复：polyfill 的 getter 会优先读 `_viewControls` 的显式覆盖（`columns`/`rows`/`quiltResolution`,
d.ts 标注 "manual override"）。27" profile 激活时注入官方横屏 quilt 规格 **8列×6行 @ 7680×4320**
（`applyProfileQuilt()`）,portrait profile 则清回 null 走原查表。竖屏 27" 的官方规格是 12×4 @
7680×4320,如需要可再加一个 profile。

诊断：页面左下角有常驻诊断浮层,显示 Bridge 上报的 serial、屏幕分辨率、实际生效的 quilt 布局。
- `serial: (none)` → Bridge 没通过 legacy holoplay-core 协议上报设备（查 Bridge 是否在跑/版本）
- `quilt: 1×1 ⚠ FLAT 2D` → 序列号不在表里且覆盖未生效

### 27" 上机前提

- **Looking Glass Bridge 必须更新到最新版（2.x）**，旧版本认不出 27" 这类 2025 年后的 Spatial Display。这是最容易踩的坑。
- 其余流程与 Portrait 完全一致：Chrome 窗口模式 → Enter XR → 拖窗口到 27" → 双击。

---

## GitHub Pages 部署

线上地址：**https://xin-ray.github.io/lookingglass/?display=27**

可直接静态托管，因为：

- 所有资源路径都用 `new URL("./xxx", import.meta.url).href`，是相对路径，在 `/lookingglass/` 子路径下同样正确解析。
- 没有构建步骤，没有硬编码的 `localhost` 或绝对路径。
- GitHub Pages 走 HTTPS，满足 WebXR 的 secure context 要求；Bridge 的本地端点属于浏览器的 localhost 例外，HTTPS 页面可以访问。
- **本地 `serve.py` 必须多线程的那个理由在 Pages 上不存在** —— Pages 本身就是正常的多连接服务器，GLTF 并发加载不会再出 `ERR_SOCKET_NOT_CONNECTED`。`serve.py` 仍保留给本地开发用。

### 版本兼容性注意事项

- Three.js **r145** 使用旧版 API：`outputEncoding = sRGBEncoding`（不要改成 `outputColorSpace`）
- `@lookingglass/webxr@0.6.0` CDN 加载**必须**用 `?bundle`，否则 `webxr-polyfill` 依赖被拆分，导致 `instanceof` 失败
- LG polyfill 不支持 WebXR 的 `hand-tracking` 和 `layers` 可选 feature，这些警告可忽略

---

## Subdirectory: `looking_glassexample/`

官方参考示例，使用 Three.js 0.145.0 + Parcel 1.x + `@lookingglass/webxr@0.6.0`，与主场景无关联，有独立 `package.json`。如果主场景出现 LG 相关问题，可先跑此示例验证 Bridge 和硬件是否正常。
