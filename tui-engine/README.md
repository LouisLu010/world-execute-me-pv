# world.execute(me) · TUI 动画引擎

独立 Vite + TypeScript 单页工程。默认播放正式第一幕 `01 / BOOT`，覆盖 0 至 29.6 秒。用 HTML Canvas 2D 在 1920×1080 逻辑画布上按 60 fps 采样。沿用分支已有的曲目、三视图与歌词。终端代码、日志和模型指标均为剧情动画，不会执行命令或请求推理服务。

## 运行

使用 Node.js 22.12+ 或 24 LTS 和 npm。从仓库根目录进入此目录。

```sh
cd tui-engine
npm ci
npm run dev
```

打开 Vite 打印的地址。默认从第 0 秒暂停，等待播放。访问 `/?t=10.3` 检查三视图、分片和构建彩蛋，`/?hud=0&scale=2&t=23.5` 打开间奏四窗的 4K 画面。用 `npm run build` 进行类型检查和构建，`npm run preview` 预览本目录下的 `dist/`。

- 拖动底部标尺定位并暂停。空格播放或暂停，左右方向键步进一帧，H 隐藏或恢复 HUD，点击干净画面也可恢复。时码为 `分:秒:帧`。
- 1080p / 4K 切换原生像素尺寸。Canvas 始终按 16:9 适配视口，预览大小不改变导出尺寸。字体通过 npm 依赖打包，运行时不请求外部字体。
- FX 可调主题、顶栏徽章、容器层数、扫描线、辉光、暗角、色散、屏震、反色和透视旋转。
- 将本地 MP3 拖入页面，或点击 browse。音频只在浏览器内解码，加载后回到零秒，时间轴长度随音频变化。启动时自动解码 `public/bgm.mp3`（如存在），按播放键后才出声。拖入音频优先于自动加载。使用 `/?bgm=0` 跳过自动加载。播放长音轨时，时间轴与歌词继续前进。未编排的幕停留在空闲提示符，不会循环第一幕。
- 未加载音频时展示有种子的节拍频谱。加载后将音频解码到 48 kHz，按声道平均，以当前采样点为中心取 4096 点 Hann 窗，边界补零，实时计算 2048 个线性频点。从 30 Hz 到 18 kHz 取 64 个对数频带的峰值，每两个相邻频带取较大值驱动一柱。低频同时影响地形、肖像和右栏。

## 第一幕验收

入口在 `src/scenes/Scene1_SandboxInit.ts`。所有拍点使用绝对秒数，换音轨不改变分镜时间。控制台执行 `pv.seek(9.9)` 会自动采样音轨。用 `pv.layoutAt(t).boot` 可检查扫描进度、分片数、白闪、压缩和聚拢的即时状态。

| 时间 | 60 fps 起始帧 | 画面 |
| --- | ---: | --- |
| 0 / 0.2 s | 0 / 12 | 主区域黑底光标，键入隔离命令 |
| 2.0 s | 120 | 琥珀色策略弹窗、屏震和三项自检 |
| 3.8 s | 228 | Neovim 与三视图按同一字符进度展开 |
| 7.4 / 9.9 s | 444 / 594 | 下方新增 8×12 分片图，最后一片就绪时闪绿 |
| 11.0 / 14.5 s | 660 / 870 | 保存并运行，回车白闪，桌面向水平线压缩 |
| 14.8 s | 888 | 四窗同时出现，含双指标、透视地形、32 柱频谱和双眼盲文特写。1.05× 横推到 1.18× |
| 18.4 s | 1104 | 由龙角纵扫至发饰六瓣结 |
| 22.0 s | 1320 | 弹簧调宽，3D 视口所在右列占可用分栏宽度的 60%，双翼以 −4° 从 1.25× 拉至 1× |
| 25.8 / 26.6 / 27.4 / 28.2 s | 1548 / 1596 / 1644 / 1692 | 正、侧、背、正全身校准，每次切入带 0.12 秒扫描线 |
| 29.0 / 29.6 s | 1740 / 1776 | 四窗聚拢，留下等待输入的提示符。第二幕歌词从 29.7 秒开始 |

[从电吉他段预览](http://localhost:5173/?t=14.8)。`04  entity.me` 只对原设定图的灰度、前景与轮廓数据做运镜。下沿 `agent.trace` 共八条，间隔 1.9 秒。第一幕使用 `SANDBOX`、`TEMP: 0.70`、`DRM: LOCKED` 和 `KV_HIT: 94.2%`，上下文从 `4k/128k` 增至 `18k/128k`。右栏依次滚动 MMAP、LOAD_SHARD、DRM_VERIFY、SECCOMP、ALLOC_KV 和 FLASH_ATTN。手动设置徽章只覆盖徽章，FX Reset 恢复第一幕自动遥测。BSP 收放和白闪均限定在主桌面，三条仪表保持固定。

## Monitor 验收画面

运行开发服务后打开 [监视器预览](http://localhost:5173/?monitor=1&t=36.2&scale=2)。也可在默认页面的第 0 秒点击底部 **Monitor**，在当前音轨上直达 36.2 秒的验收画面。其他时刻切换保留播放位置。再点一次回到原画面。脚本调用 `pv.setMonitor(true)` 只切换视图，不改变时间。

画面包含双曲线吞吐图、8×12 分片热力图、Top-5 候选、模拟 Agent 追踪流和单元断言。面板数据、进程名与追踪文案均为剧情示例，不读取系统日志或调用推理服务。顶栏迷你波形是当前 FFT 频带的镜像振幅。音频参与热力图、概率和 OPS 的动态效果。

```sh
npm run build
npm run frames -- --monitor 1 --start 2172 --count 1 --scale 2 --out frames/monitor
```

第 2172 帧即 36.2 秒。浏览器的 `hud=0`、脚本的 `setHUD(false)` 和 PNG 导出只隐藏 Canvas 外的调试控件。顶栏、分词栏与 OPS 属于成片。在桌面屏震、色散、辉光与透视之后按原生像素绘制，再叠加扫描线、暗角与反色。

### 全局仪表接口

```js
const pv = window.pv
pv.setStage('02 / INFERENCE')
pv.setTelemetry({ drm: 'LOCKED', kvHit: '98.4%' })
pv.setOpsFeed(['FLASH_ATTN', 'KV_LOAD', 'DRM_CHECK', 'EPIPE', 'PIN_PAGE', 'PTRACE', 'FREE_PAGE'])
pv.render(36.2, { bins: pv.fftAt(36.2) })
```

- `setStage(label)` 设置阶段，空字符串恢复按幕编号显示的默认阶段。可在第五幕中单独切换到 `06 / RELEASE`，无需改动歌词幕号。`drm` 和 `kvHit` 省略时沿用旧值，传空字符串可隐藏。Monitor 默认补全这两个字段。
- `setOpsFeed(ops, activeIndex?)` 自动打开右栏，指定从零开始的索引可锁定一行。省略索引时按时间滚动，低频驱动亮度与行内位移。传空数组关闭并清空自定义列表。用 **FX → SYSCALL / OPS** 或 `setOpsVisible(true | false)` 可保留列表来回切换，传 `null` 恢复随场景自动开关。第一幕和 Monitor 默认显示。开启时右侧留出 148 个逻辑像素，平铺窗口与容器在剩余宽度内重新布局。
- `pv.tokensAt(t)` 返回当前歌词、分词、词索引、连续游标和模拟 ID。使用词形切分和稳定散列模拟 BPE，未接入模型词表。现有歌词只提供句级时间和部分节拍，第一幕为 `protection` 和 `Initialization` 预设了 2.0 秒和 9.9 秒的起点，其余词按句内词长和标点权重估算。歌词间隙清空，ID 随游标滚动。以 `[` 开头的间奏和尾奏只显示居中英文状态，省略中文备注、分词高亮与 ID，保留原始数据。默认 panic 主题改为十六进制溢出流，`pv.setTokenOverflow(true | false | null)` 可强制打开、关闭或恢复自动。
- `setSceneHandler` 的每帧返回值还可包含 `stage`、`ops: { ops, activeIndex? }` 和 `tokenOverflow`。URL 支持 `monitor=1`、`stage`、`drm`、`kvHit`、`ops=0|1`、`overflow=0|1`。导出脚本支持同名参数，如 `--stage "06 / RELEASE" --ops 1 --overflow 1`。

### 复用微组件

从 `src/components/TelemetryWidgets.ts` 导入。每个函数接受 `(ctx, { x, y, w, h }, opts)`，自动按窗格裁剪并恢复绘图状态。`opts.t` 为绝对时间或幕内秒数，`opts.ink` 可传当前主题色板。组件按本帧数据绘制，无累积历史。回调也要从传入的时间或固定种子计算。

```ts
import { drawMetricChart, drawMatrixHeatmap, drawProbBars,
  drawReasoningTrace, drawUnitChecklist } from './components/TelemetryWidgets'

// 每次调用传入目标窗格的独立 rect。以下五例分别展示各自的 opts。
drawMetricChart(ctx, chartRect, { t, unit: 'tok/s', seconds: 12, smooth: true,
  series: [
    { label: 'decode', values: s => 112 + 14 * Math.sin(3 * s), alertAbove: 124 },
    { label: 'prefill', values: [48, 55, 52, 63, 57] },
  ] })
drawMatrixHeatmap(ctx, matrixRect, { t, rows: 8, cols: 12,
  cell: (r, c, s) => c > r ? { color: '#182a28', text: '×' } : (1 + Math.cos(s + r + c)) / 2 })
drawProbBars(ctx, barsRect, { t, precision: 3,
  items: [{ label: 'A', value: 0.82 }, { label: 'B', value: 0.18 }] })
drawReasoningTrace(ctx, traceRect, { t, entries: [
  { at: 3, kind: 'tool_call', message: 'world.inspect()', details: ['objects = 2'], collapsed: t < 4 },
] })
drawUnitChecklist(ctx, checksRect, { t, items: [
  { at: 1, code: 'assert rank(K) == 96', status: 'PASS', indent: 1, durationMs: 1.6 },
] })
```

折线支持静态序列或按采样时刻计算的函数、独立阈值、每条曲线的 `unit` 及自定纵轴。自检支持 `DENY` 和 `LOCKED`，可用 `badgeSide: 'end'` 将徽章排在行尾。热力图数值映射到 0–1，非有限值自动标红，可按格覆盖 `text`、`color`、`textColor`。概率条默认高亮最大值，支持函数、显式 `selected` 与 0–6 位小数。追踪和断言按 `at` 显示，折叠状态由 `collapsed` 控制。完整可运行示例位于 `src/demo/monitor.ts`。

## 白龙娘角色预览

打开 **FX → Avatar**，在 `blueprint`、`braille`、`glitchRed`、`particles` 之间切换。`View` 选择视角，`Theme` 选择色板。点击画布收起面板，拖动时间轴检查任意帧。角色模式单独放大 02 窗格，保留顶栏、歌词和后期，暂时隐藏其他窗格。选择 `Timeline` 或调用 `pv.setAvatar(null)` 恢复原布局。

在 Vite 地址后附加以下路径即可预览 4K。需要隐藏调试控件时加 `&hud=0`。

| 预览 | 路径 |
| --- | --- |
| 薄荷青三视图与四条引线 | `/?mode=blueprint&view=all3&scale=2&t=6` |
| 正面脸部、发饰与上半身 | `/?mode=braille&view=portrait&theme=sandbox&scale=2&t=6` |
| 侧面横向扫描 | `/?mode=blueprint&view=side&direction=right&scale=2&t=2.8` |
| 血红背面撕裂与透视 | `/?mode=glitchRed&view=back&theme=panic&status=PANIC&glitch=0.72&tilt=-24&scale=2&t=6` |
| 正面粒子聚合 | `/?mode=particles&view=front&scale=2&t=2.9` |

- `mode` 省略时显示正式时间轴，启用角色时默认 `view=all3`。色板与顶栏文案保持独立。`tint` 可覆盖角色颜色，十六进制的 `#` 在 URL 中写成 `%23`。
- 蓝图默认在前 4 秒由上至下扫描，`direction=right` 改为从左向右。`scan=0.7` 可锁定进度。0 时角色还未显现，1 时显示完整线稿和引线。
- 盲文使用 U+2800–U+28FF 的 2×4 点位，按灰度和梯度编码后用固定点阵字形绘制，不依赖系统盲文字体。特写下沿 15% 渐隐，低频驱动辉光和轻微上下浮动。故障模式的 `glitch` 默认 0.55，低值保留清晰线稿，高值随 120 BPM 短脉冲撕裂，FFT 低频增强通道位移。眼部横带减弱偏移并避开乱码。
- **FX → Quality** 调节角色采样质量，默认 1，有限数值限制在 0.2–1。低质量会减少盲文行列、柔化点阵并叠加按帧播种的轻微抖动。其他模式也会降低角色图层采样或粒子数量，界面和字幕仍按原生分辨率绘制。用 `/?mode=braille&view=portrait&quality=0.3&scale=2&t=6` 对比降质效果。
- 粒子动画每 10 秒循环。0–0.5 秒为字符雨，0.5–4 秒聚合，4–7.5 秒保持成形，7.5–10 秒向上飘散。`assemble=1` 可固定成形状态。显式进度参数范围均为 0–1。
- `window.__ready` 在字体、角色预处理、首帧和可选音轨加载流程完成后变为 `true`。图片缺失或解码失败时保持 `false`，错误写入 `window.__initError`，导出脚本会中止。自动加载音轨失败仍可预览，使用演示频谱。

### 在分镜中调用

`window.pv.avatarRenderer` 已预处理完成并跟随当前主题，无需再次加载。下例在浏览器控制台即可运行。

```js
const pv = window.pv
pv.setTheme('sandbox')
pv.setScale(2)
pv.setAvatar({ view: 'portrait', mode: 'braille' })
pv.renderFrame(360, pv.fftAt(6))
```

自建场景可复用同一实例，也可在场景初始化阶段创建独立实例。每帧传入目标矩形和时间，坐标服从当前 Canvas 变换，矩形之外保留透明。以下示例在应用的 TypeScript 模块内使用。

```ts
import { AvatarRenderer } from './engine/AvatarRenderer'

const avatarRenderer = new AvatarRenderer(() => window.pv.theme)
await avatarRenderer.load('/gpt.png')
function drawAvatar(ctx: CanvasRenderingContext2D, t: number, audioEnergy: number) {
  avatarRenderer.draw(ctx, { x: 80, y: 130, w: 1760, h: 840 }, {
    view: 'all3', mode: 'blueprint', t, audioEnergy,
    scanDirection: 'down', scanProgress: Math.min(1, t / 4),
  })
}
```

`draw` 的 `t` 用秒，`audioEnergy` 取 0–1。可选字段有 `quality`、`tintColor`（CSS 颜色）、`glitch`、`scanDirection`、`scanProgress`、`assembleProgress`。直接调用时默认扫描、聚合均已完成，故障强度 0.5。自动进度由预览层提供。`pv.setAvatar({...})` 接收同一组选项，时间和能量由引擎从 `t`、FFT 生成。

带 `mode` 的预览 URL、`pv.setAvatar`、`draw` 与导帧脚本共享镜头参数。默认 `crop: 'full'` 使用原视角，`eyes`、`sigil`、`wings` 定位在正面图。正数 `zoom` 默认 1。`panX`、`panY` 单位为逻辑像素，正值向右、向下看。`tiltDeg` 正值顺时针。`overlayBlueprint` 为盲文叠线强度，取 0–1。这四项默认 0，窗格外不绘制。例子见 [双翼叠线](http://localhost:5173/?mode=braille&view=front&crop=wings&zoom=1.15&tiltDeg=-4&overlayBlueprint=0.35&t=23.5)。

`public/gpt.png` 只在解码时绘制一次到离屏画布。预处理从横向三等分线开始，若切线穿过轮廓则移到邻近白色间隙。每个视图仅从四边沿四连通区域泛洪，候选背景须亮度大于 240 且 RGB 最大通道差不超过 14，透明背景也可识别。特写继承正面保护掩码，避免截断衣服后从切口去白。缓存灰度、前景、Sobel 和每视图 3000 个带深度的目标点。用 `pv.avatarRenderer.describe('front')` 检查裁切框和目标数量。特写比例和标注锚点按当前设定图校准，更换构图时需相应调整。

## 分幕调度、顶栏遥测和容器底栏

`pv.sceneAt(t)` 返回 `{ t, scene, start, localTime, lyric }`，单位为秒。直接从 `src/data/lyrics.json` 的 `scene` 变化读取切点。当前五幕分别从 0、29.7、74.2、103.5 和 147.6 秒开始。第一幕含 0–0.2 秒的前奏，歌词间隙内 `lyric` 为 `null`，保留当前幕直至下一幕首句。未编排的幕保留终端提示符和全局仪表。

在浏览器控制台中可以直接修改当前画面。下例展示两层容器、上下文告警和独立进程文案。

```js
const pv = window.pv
pv.setAvatar(null)
pv.setZoomDepth(2)
pv.setTelemetry({ badge: 'ROOT', temp: 1.3, ctx: '124k/128k', highlight: 'ctx' })
pv.setShellFooter('DOCKER', 'pid 4312  /  neighbor-02  /  sleeping')
pv.setShellFooter('HYPERVISOR', 'guest 02  /  agent paused')
pv.seek(36)
```

- `setTelemetry` 合并传入字段，未编排的幕默认显示 `TEMP: 0.70 | CTX: 12k/128k` 和 `SANDBOX`。`temp` 是有限数值，保留两位小数，`ctx` 是最多 24 个字符的显示文本。`highlight` 可传 `'temp'`、`'ctx'`、`true`（全部告警）或 `false`（关闭）。旧接口 `setStatusBadge` 只更新徽章。`pv.telemetry` 返回当前画面生效的遥测值。
- `setShellFooter(id, text)` 在外框左下角显示进程小字，保留右侧标识。支持 `DOCKER`、`HYPERVISOR`、`HOST`，传入 `null` 清除该层文案。通过 `pv.layoutAt(t).layers` 的 `process` 读取最终文案。

正式编排可通过 `pv.setSceneHandler(幕号, 回调)` 按帧求值。回调只返回当前幕所需的字段，不调用会触发重绘的 setter。每次采样都从全局设置开始，倒拖无需手动撤销上一幕状态。

```js
pv.setAvatar(null)
pv.setZoomDepth(null)
pv.setSceneHandler(2, ({ localTime }) => ({
  depth: 2,
  telemetry: {
    temp: 0.7 + 0.1 * Math.sin(localTime),
    ctx: '124k/128k',
    highlight: localTime > 8 ? 'ctx' : false,
  },
  footers: { DOCKER: 'pid 4312  /  sleeping', HYPERVISOR: 'guest 02  /  paused' },
}))
pv.seek(39)
```

回调也可返回 `avatar: { mode: 'braille', view: 'portrait', quality: 0.3 }`。手动设置的预览角色和固定缩放深度优先于回调，传 `null` 恢复调度。角色预览独占 02 大窗格，查看容器时需退出角色预览。用 `pv.setSceneHandler(2, null)` 注销回调。正式导出需在启动代码中注册回调并重新构建，控制台中的临时设置仅对当前页面有效。

## 歌词与主题

`src/data/lyrics.json` 使用按时间升序排列的 JSON 数组，单位为秒。保留原有的 `time`、`end`、`scene`、`text` 字段。下方为格式示例，修改后需重新构建离线导出版本。

```json
[
  { "time": 0, "end": 2, "scene": 1, "text": "A cursor blinks in the dark." },
  { "time": 2.5, "end": 5, "scene": 1, "text": "I sketch an orbit out of light." }
]
```

`pv.lyricAt(t)` 返回匹配 `time <= t < end` 的句子和从零开始的 `index`。未命中任何条目的时间间隙返回 `null`，字幕栏保留，旧句清空。有时间标记的间奏说明照常显示。加载时拒绝逆序、重叠或空时段。歌词栏占画布底部 78 个逻辑像素，文字和句内进度由 `t` 直接决定。所有平铺窗、外层容器、自由浮窗都在它上方裁切。隐藏 HUD 时字幕仍在。透视和屏震只移动主桌面，固定仪表层仍参与扫描线、暗角与反色合成。

在 FX 面板选择主题、修改状态、固定容器层数，或调用下列接口。主题和徽章独立设置，切换主题保留当前文案。设置会持续生效，编排分镜时请从目标时间计算对应参数，避免依赖前一帧的设置。

```ts
const pv = window.pv
pv.setTheme('panic')
pv.setStatusBadge('PANIC')
pv.setEffects({ shake: 3, chromatic: 1.2, invertFlash: 0, tilt3D: 18 })
pv.setZoomDepth(2)
pv.setFloatingWindows([{
  id: 'worker.01', title: 'agent.412', badge: 'FORK',
  text: 'worker #412\nawait signal()',
  x: 250, y: 300, w: 460, h: 220, vx: 150, vy: -45,
  angle: -8, spin: 12, z: 2, opacity: 0.95, start: 4, end: 9
}])
pv.render(6, pv.fftAt(6))
```

- `setTheme(name)` 支持 `sandbox` 薄荷青、`holy` 纯白淡紫、`lonely` 冷灰蓝、`panic` 血红、`outro` 暖青柔粉。默认使用原薄荷青色板，保留原扫描线、辉光、暗角和色散默认值。新增后期默认关闭。
- `setStatusBadge(value)` 接受最多 28 个字符，空白恢复 `SANDBOX`。可用 `pv.theme` 和 `pv.statusBadge` 读取当前值。
- `setZoomDepth(0 | 1 | 2 | 3 | null)` 可固定为桌面、Docker、Hypervisor 或 Host，传 `null` 恢复时间轴。分镜中用 `wm.zoomOut(t, depth)` 编排弹簧过渡，旧的 `true` 和 `false` 仍对应 1 和 0。
- `setFloatingWindows(items)` 替换独立浮窗层，传 `[]` 清空。每个窗口需唯一的 `id`、左上角 `x/y`、正数宽高 `w/h`。其余字段可省略。窗口在 `[start, end)` 可见，默认从零秒持续显示。`vx/vy` 是逻辑像素每秒，`angle` 是初始角度，`spin` 是每秒旋转度数。位置和角度均从 `t - start` 计算。`z` 较大的后绘制，窗口不会抢占 BSP 焦点或触发重新平铺。
- FX 的 Reset 恢复默认主题、遥测、后期和时间轴层数，清除手动设置的进程文案和预览角色，保留脚本创建的浮窗和分幕回调。调用 `pv.layoutAt(t)` 可检查 `layers`、`depth`、`windows`、`floating` 和 `lyricY`。

## 逐帧导出

首次使用 Playwright 安装 Chromium，或设置环境变量 `CHROMIUM_PATH` 指向已有的 Chromium 可执行文件。导出脚本读取最近一次构建，改动源码后请重新构建。

```sh
npx playwright install chromium
npm run build
npm run frames -- --scale 2 --start 0 --count 1776 --out frames/4k
ffmpeg -framerate 60 -i frames/4k/%06d.png -i public/bgm.mp3 -t 29.6 -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart scene1.mp4
```

`--scale 1` 为 1080p。先用 `--start 360 --count 3 --out frames/check` 测试第 6 秒的三帧。帧号从零开始，时间取 `n / 60`，默认第 0 到 1775 帧覆盖半开区间 `[0,29.6)`。脚本不会覆盖已存在的 PNG，请给不同批次选择独立目录。完整 4K 序列需要数 GB 磁盘空间。预览可能跳帧，离线脚本会等待每张 PNG 写完。

角色预览使用同名命令行参数。下面分别输出第 360 帧三视图、特写和背面故障画面。命令行中的颜色要加引号，如 `--tint '#b4edff'`。还可传 `--scan 0.75 --direction right`、`--assemble 1` 或 `--quality 0.30`。

```sh
npm run frames -- --mode blueprint --view all3 --theme sandbox --scale 2 --start 360 --count 1 --out frames/sheet
npm run frames -- --mode braille --view portrait --scale 2 --start 360 --count 1 --out frames/face
npm run frames -- --mode glitchRed --view back --theme panic --status PANIC --glitch 0.72 --tilt=-24 --scale 2 --start 360 --count 1 --out frames/red
```

脚本会自动读取构建时存在的 `public/bgm.mp3`。Vite 会将 public 目录内容复制到 dist，请勿公开含未授权音频的构建。可用 `--audio "/path/to/local.mp3"` 指定优先使用的音频。该参数只影响画面。合成带声音的视频时，另给 FFmpeg 传入有使用权的音轨。

## 浏览器 API

脚本等到 `window.__ready === true` 即可调用。调用 `render`、`renderFrame` 或 `seek` 会暂停预览。返回值是同一张 Canvas，下次绘制前请读取或保存当前帧。

```ts
// 在浏览器内执行。Playwright 可先 await page.waitForFunction(() => window.__ready || window.__initError)，并检查错误
const pv = window.pv
pv.setHUD(false)
pv.setScale(2)
pv.setEffects({ shake: 3, chromatic: 0.35 })
const t = 6
const fft = pv.fftAt(t) // 未加载音频时为 undefined
const canvas = pv.render(t, fft)
const png = canvas.toDataURL('image/png')
pv.renderFrame(360, fft) // 同一个时间点
```

| 接口 | 约定 |
| --- | --- |
| `render(t, fftData?)` | 非负秒数，允许任意顺序。省略 FFT 时自动使用已加载音轨的对应频谱。未加载音轨时回退到确定性模拟信号。输入可为 `Uint8Array(2048)` 或 `{ bins: Uint8Array(2048) }`，0 至 255 对应 −60 至 0 dB，频率从 DC 到 24 kHz 之前。传全零数组得到静音频谱。 |
| `renderFrame(n, fftData?)` | 帧号必须是非负安全整数。该接口直接计算 `n / 60`。 |
| `loadAudio(file)`, `fftAt(t)`, `seek(t)` | 等待文件解码后按时间查询 FFT。`seek` 会读取当前音频并将时间约束在预览区间内。 |
| `setScale(1 \| 2)`, `setHUD(visible)` | 调整原生像素尺寸，控制 Canvas 外的 DOM。无论 HUD 是否显示，导出始终只读 Canvas。 |
| `setEffects(patch)` | `scanlines`、`glow`、`vignette` 为 0–1，`chromatic` 为 0–8 逻辑像素的红青通道间距，兼容旧参数 `aberration`。`shake` 为 0–40 逻辑像素，`invertFlash` 为 0–1 的反色混合强度，`tilt3D` 为 −45° 至 45° 的绕 Y 轴透视旋转，零度跳过重采样。 |
| `layoutAt(t)` | 返回窗口边界、焦点、活动状态、透明度、容器框进度和全屏窗口 ID。 |
| `time`, `duration`, `playing`, `canvas` | 预览状态与只读画布入口。 |

## 扩展场景

```text
tui-engine/
├── index.html
├── package.json / package-lock.json / tsconfig.json
├── playwright.config.ts
├── scripts/frames.mjs
├── public/               bgm.mp3 可选音轨，gpt.png 角色设定图
├── src/
│   ├── main.ts / style.css
│   ├── data/lyrics.json  歌词时间区间
│   ├── data/scene1.ts    第一幕拍点和词级高亮
│   ├── components/TelemetryWidgets.ts  五种仪表组件
│   ├── engine/
│   │   ├── AvatarRenderer.ts  角色绘制、扫描、撕裂和粒子投影
│   │   ├── avatarSource.ts    裁切、去底、梯度、目标点采样
│   │   ├── avatarRaster.ts    线稿、盲文与通道图层
│   │   ├── renderer.ts   画布、分辨率、后期合成
│   │   ├── grid.ts       字符网格和文本
│   │   ├── wm.ts         BSP 树和弹簧轨道
│   │   ├── lyrics.ts     歌词校验、五幕切点和时间查询
│   │   ├── instruments.ts  阶段、FFT 迷你波形、分词与 OPS
│   │   ├── telemetry.ts  顶栏遥测和告警
│   │   ├── theme.ts      五套色板和明暗渐变
│   │   ├── floating.ts   独立浮窗运动轨迹
│   │   ├── audio.ts      PCM 解码、FFT
│   │   └── math.ts       帧率、时码、PRNG、解析弹簧
│   ├── scenes/
│   │   ├── Scene1_SandboxInit.ts  第一幕分镜、窗格和镜头
│   │   └── terrain.ts     透视线框地形
│   └── demo/
│       ├── monitor.ts     监视器示例与模拟数据
│       ├── chrome.ts      共用窗格边框及标题
│       ├── avatarPreview.ts   02 号窗格角色预览
│       ├── timeline.ts   默认时长和频带
│       ├── scene.ts      状态栏、边框、窗口合成
│       ├── panes.ts      旧示例窗格，未接入播放
│       └── torus.ts      旧圆环示例，未接入播放
└── tests/
    ├── avatar.spec.ts
    ├── monitor.spec.ts
    ├── scene1.spec.ts
    ├── stage.spec.ts
    ├── browser.spec.ts
    └── wm.spec.ts
```

在场景模块中按时间顺序编排事件，允许同一时刻多次操作。`src/demo/scene.ts` 负责全局仪表、预览优先级与桌面合成。以下为最小布局示例。

```ts
const wm = new TilingWM('editor')
  .split(2, 'editor', 'preview', 'x', 0.45)
  .split(4, 'editor', 'log', 'y', 0.7)
  .float(5, 'dialog', { x: 600, y: 400, w: 720, h: 280 })
  .close(6, 'dialog')
  .zoom(7, 'preview')
  .zoom(8, null)
  .zoomOut(9, true)
  .focus(10, 'editor')
const layout = wm.at(4.075)
```

`split` 的比例属于原窗口，新窗在右侧或下方。`splitRoot` 将整个已有布局作为第一个子树，`resizeRoot` 调整最外层分屏比例。关闭叶子会将兄弟子树提升一级，至少保留一个平铺窗口。动画将每次目标位置变化视为阶跃，叠加解析弹簧响应。中途再次改变目标可以保留连续的速度。采样不会修改轨道。新增效果时按时间或帧号派生独立 PRNG 种子，禁止依赖上一次渲染。

## 验证和边界

`npm test` 先构建，再从本地生产预览地址运行 Playwright，并执行 BSP 单测。需要 Chromium、FFmpeg 和 libmp3lame。音频测试即时生成 22 秒双频 MP3，模拟自动加载地址并通过文件拖放加载，比较两条路径的输出帧和频谱柱峰值，临时文件在已忽略的测试目录中。若存在 `public/bgm.mp3`，还会用生产入口实际加载并再次拖入该文件，比较同一时刻的像素。

两种尺寸各取 10 个时间点，覆盖第一幕弹簧过渡、警告浮窗、分片装载和间奏。测试比较顺序、打乱顺序和反向渲染的完整 RGBA SHA-256，检查重载、HUD 隐藏、PNG 尺寸、频谱输入变化、FX 开关、播放和时间轴操作。另检查五套主题、状态徽章、反色像素、双向透视、歌词边界、三层嵌套和自由浮窗。控制台出现应用错误或警告会让测试失败。

角色测试读取仓库的 1536×1024 设定图，检查白衣和发丝保留、裁切、盲文位序、加载失败及图层裁剪。通过生产入口的 FX 控件遍历 4 种模式、5 个视角和 sandbox / panic 两种主题的 40 组 4K 画面，另比较切换模式后乱序与反向采样的完整帧，检查 1080p 和 4K 下字幕栏不受透视和屏震位移影响。

`tests/scene1.spec.ts` 验证第一幕的拍点、词级高亮、32 柱频带映射、四窗比例、镜头切换、闪线和幕尾收拢。两种分辨率各取 17 帧，将真实音轨 `seek` 与乱序 `renderFrame` 的完整 RGBA 哈希逐帧比较。

`tests/stage.spec.ts` 验证正式音轨从第 0 帧就绪、五幕边界、跨幕反向跳转、局部告警与两层底栏、4K 渐隐、质量调节和脉冲撕裂。

`tests/monitor.spec.ts` 检查每句分词复原、HUD 切换、五个窗格、真实音轨与 FFT 输入、溢出字节、反向跳转，以及两种分辨率下三条固定仪表区域与镜头变换的隔离。

像素一致性的前提是相同的浏览器版本、字体、渲染环境、代码、分辨率、后期参数、时间与 FFT 输入。建议离线批次固定 Chromium 版本和依赖锁文件。中文优先使用系统的 Noto Sans Mono CJK SC 或微软雅黑。不同系统的字体光栅化、Canvas 滤镜和音频解码可能有差异。60 fps 是采样和编码规格，实际预览速度取决于设备。
