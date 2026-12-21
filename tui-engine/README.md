# world.execute(me) · TUI 动画引擎

独立 Vite + TypeScript 单页工程。用 HTML Canvas 2D 绘制 16 秒的本地 CLI Agent 演示，逻辑尺寸 1920×1080，按 60 fps 采样。可使用同分支的音轨和歌词检查整首歌。尚未编排全曲剧情，终端代码与 Docker 界面均为动画内容，不会执行命令。

## 运行

使用 Node.js 22.12+ 或 24 LTS 和 npm。从仓库根目录进入此目录。

```sh
cd tui-engine
npm ci
npm run dev
```

打开 Vite 打印的地址。默认暂停在第 6 秒的四窗画面。访问 `/?t=0` 从开头预览，`/?hud=0&scale=2&t=6` 打开干净的 4K 画面。用 `npm run build` 进行类型检查和构建，`npm run preview` 预览本目录下的 `dist/`。

- 拖动底部标尺定位并暂停。空格播放或暂停，左右方向键步进一帧，H 隐藏或恢复 HUD，点击干净画面也可恢复。时码为 `分:秒:帧`。
- 1080p / 4K 切换原生像素尺寸。Canvas 始终按 16:9 适配视口，预览大小不改变导出尺寸。字体通过 npm 依赖打包，运行时不请求外部字体。
- FX 可调主题、顶栏徽章、容器层数、扫描线、辉光、暗角、色散、屏震、反色和透视旋转。
- 将本地 MP3 拖入页面，或点击 browse。音频只在浏览器内解码，加载后回到零秒，时间轴长度随音频变化。启动时自动解码 `public/bgm.mp3`（如存在），按播放键后才出声。拖入音频优先于自动加载。使用 `/?bgm=0` 跳过自动加载。播放长音轨时，16 秒演示结束后恢复四窗，方便继续检查歌词和频谱，节拍事件不自动跟随歌曲 BPM。
- 未加载音频时展示有种子的节拍频谱。加载后将音频解码到 48 kHz，按声道平均，以当前采样点为中心取 4096 点 Hann 窗，边界补零，实时计算 2048 个线性频点。频谱面板按对数频带取峰值，低频也会调制甜甜圈管径。

## 歌词与主题

`src/data/lyrics.json` 使用按时间升序排列的 JSON 数组，单位为秒。保留原有的 `time`、`end`、`scene`、`text` 字段。下方为格式示例，修改后需重新构建离线导出版本。

```json
[
  { "time": 0, "end": 2, "scene": 1, "text": "A cursor blinks in the dark." },
  { "time": 2.5, "end": 5, "scene": 1, "text": "I sketch an orbit out of light." }
]
```

`pv.lyricAt(t)` 返回匹配 `time <= t < end` 的句子和从零开始的 `index`。未命中任何条目的时间间隙返回 `null`，字幕栏保留，旧句清空。有时间标记的间奏说明照常显示。加载时拒绝逆序、重叠或空时段。歌词栏占画布底部 78 个逻辑像素，文字和句内进度由 `t` 直接决定。所有平铺窗、外层容器、自由浮窗都在它上方裁切。隐藏 HUD 时字幕仍在，整屏后期会作用于含字幕的最终画面。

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
- FX 的 Reset 恢复默认主题、状态、后期和时间轴层数，保留脚本创建的浮窗。调用 `pv.layoutAt(t)` 可检查 `layers`、`depth`、`windows`、`floating` 和 `lyricY`。

## 逐帧导出

首次使用 Playwright 安装 Chromium，或设置环境变量 `CHROMIUM_PATH` 指向已有的 Chromium 可执行文件。导出脚本读取最近一次构建，改动源码后请重新构建。

```sh
npx playwright install chromium
npm run build
npm run frames -- --scale 2 --start 0 --count 960 --out frames/4k
ffmpeg -framerate 60 -i frames/4k/%06d.png -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart demo.mp4
```

`--scale 1` 为 1080p。先用 `--start 360 --count 3 --out frames/check` 测试第 6 秒的三帧。帧号从零开始，时间取 `n / 60`，第 0 到 959 帧覆盖半开区间 `[0,16)`。脚本不会覆盖已存在的 PNG，请给不同批次选择独立目录。完整 4K 序列需要数 GB 磁盘空间。预览可能跳帧，离线脚本会等待每张 PNG 写完。

脚本会自动读取构建时存在的 `public/bgm.mp3`。Vite 会将 public 目录内容复制到 dist，请勿公开含未授权音频的构建。可用 `--audio "/path/to/local.mp3"` 指定优先使用的音频。该参数只影响画面。合成带声音的视频时，另给 FFmpeg 传入有使用权的音轨。

## 浏览器 API

脚本等待 `window.pv` 出现后即可调用，此时字体、首帧和可选的自动音频加载流程都已就绪。调用 `render`、`renderFrame` 或 `seek` 会暂停预览。返回值是同一张 Canvas，下次绘制前请读取或保存当前帧。

```ts
// 在浏览器内执行。Playwright 可先 await page.waitForFunction(() => !!window.pv)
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
| `render(t, fftData?)` | 非负秒数，允许任意顺序。省略 FFT 始终使用演示信号。输入建议为 `Uint8Array(2048)`，0 至 255 对应 −60 至 0 dB，频率从 DC 到 24 kHz 之前。传全零数组得到静音频谱。 |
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
├── public/               bgm.mp3 自动加载，gpt.png 尚未接入
├── src/
│   ├── main.ts / style.css
│   ├── data/lyrics.json  歌词时间区间
│   ├── engine/
│   │   ├── renderer.ts   画布、分辨率、后期合成
│   │   ├── grid.ts       字符网格和文本
│   │   ├── wm.ts         BSP 树和弹簧轨道
│   │   ├── lyrics.ts     歌词校验和时间查询
│   │   ├── theme.ts      五套色板和明暗渐变
│   │   ├── floating.ts   独立浮窗运动轨迹
│   │   ├── audio.ts      PCM 解码、FFT
│   │   └── math.ts       帧率、时码、PRNG、解析弹簧
│   └── demo/
│       ├── timeline.ts   时间事件和频带
│       ├── scene.ts      状态栏、边框、窗口合成
│       ├── panes.ts      代码打字、日志、频谱、浮窗
│       └── torus.ts      三维圆环距离场、法线光照、ASCII 映射
└── tests/
    ├── browser.spec.ts
    └── wm.spec.ts
```

演示固定为 120 BPM。0 秒单窗，2 秒左右分裂，4 秒两侧同时上下分裂，8 秒显示浮窗，9.5 秒关闭，10 秒甜甜圈全屏，11.5 秒恢复，12 秒拉远露出 Docker 外框，13 秒露出 Hypervisor，14 秒关闭两个下窗，15 秒回到单窗，长音轨在 16 秒后回到四窗。

在 `src/demo/timeline.ts` 按时间顺序编排事件，允许同一时刻多次操作。新增窗口需要在 `src/demo/scene.ts` 注册标题和内容绘制函数。以下为最小布局示例。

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

`split` 的比例属于原窗口，新窗在右侧或下方。关闭叶子会将兄弟子树提升一级，至少保留一个平铺窗口。动画将每次目标位置变化视为阶跃，叠加解析弹簧响应。中途再次改变目标可以保留连续的速度。采样不会修改轨道。新增效果时按时间或帧号派生独立 PRNG 种子，禁止依赖上一次渲染。

## 验证和边界

`npm test` 先构建，再从本地生产预览地址运行 Playwright，并执行 BSP 单测。需要 Chromium、FFmpeg 和 libmp3lame。音频测试即时生成 10 秒双频 MP3，模拟自动加载地址并通过文件拖放加载，比较两条路径的输出帧和频谱柱峰值，临时文件在已忽略的测试目录中。若存在 `public/bgm.mp3`，还会用生产入口实际加载并再次拖入该文件，比较同一时刻的像素。

两种尺寸各取 10 个时间点，覆盖弹簧过渡、浮窗、全屏、Docker 框和关窗。测试比较顺序、打乱顺序和反向渲染的完整 RGBA SHA-256，检查重载、HUD 隐藏、PNG 尺寸、频谱输入变化、FX 开关、播放和时间轴操作。另检查五套主题、状态徽章、反色像素、双向透视、歌词边界、三层嵌套和自由浮窗。控制台出现应用错误或警告会让测试失败。

像素一致性的前提是相同的浏览器版本、字体、渲染环境、代码、分辨率、后期参数、时间与 FFT 输入。建议离线批次固定 Chromium 版本和依赖锁文件。中文优先使用系统的 Noto Sans Mono CJK SC 或微软雅黑。不同系统的字体光栅化、Canvas 滤镜和音频解码可能有差异。60 fps 是采样和编码规格，实际预览速度取决于设备。
