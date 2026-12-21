# world.execute(me) · TUI 动画引擎

独立 Vite + TypeScript 单页工程。用 HTML Canvas 2D 绘制 16 秒的本地 CLI Agent 演示，逻辑尺寸 1920×1080，按 60 fps 采样。没有全曲剧情、曲目文件或联网推理。终端代码与 Docker 界面均为动画内容，不会执行命令。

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
- FX 可调扫描线、辉光、暗角、全局红青色散和屏幕震动。Reset 恢复默认参数。震动默认关闭。
- 将本地 MP3 拖入页面，或点击 browse。音频只在浏览器内解码，加载后回到零秒，时间轴长度随音频变化。重新加载页面可回到无音频演示。16 秒之后保留最后的场景，节拍事件不自动跟随歌曲 BPM。
- 未加载音频时展示有种子的节拍频谱。加载后将音频解码到 48 kHz，按声道平均，以当前采样点为中心取 4096 点 Hann 窗，边界补零，实时计算 2048 个线性频点。频谱面板按对数频带取峰值，低频也会调制甜甜圈管径。

## 逐帧导出

首次使用 Playwright 安装 Chromium，或设置环境变量 `CHROMIUM_PATH` 指向已有的 Chromium 可执行文件。导出脚本读取最近一次构建，改动源码后请重新构建。

```sh
npx playwright install chromium
npm run build
npm run frames -- --scale 2 --start 0 --count 960 --out frames/4k
ffmpeg -framerate 60 -i frames/4k/%06d.png -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart demo.mp4
```

`--scale 1` 为 1080p。先用 `--start 360 --count 3 --out frames/check` 测试第 6 秒的三帧。帧号从零开始，时间取 `n / 60`，第 0 到 959 帧覆盖半开区间 `[0,16)`。脚本不会覆盖已存在的 PNG，请给不同批次选择独立目录。完整 4K 序列需要数 GB 磁盘空间。预览可能跳帧，离线脚本会等待每张 PNG 写完。

如需由自己的音频驱动频谱，可传入 `--audio "/path/to/local.mp3"`。该参数只影响画面。合成带声音的视频时，另给 FFmpeg 传入有使用权的音轨。

## 浏览器 API

脚本等待 `window.pv` 出现后即可调用，此时两种字重和首帧已就绪。调用 `render`、`renderFrame` 或 `seek` 会暂停预览。返回值是同一张 Canvas，下次绘制前请读取或保存当前帧。

```ts
// 在浏览器内执行。Playwright 可先 await page.waitForFunction(() => !!window.pv)
const pv = window.pv
pv.setHUD(false)
pv.setScale(2)
pv.setEffects({ shake: 3, aberration: 0.35 })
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
| `setEffects(patch)` | `scanlines`、`glow`、`vignette` 为 0–1，`aberration` 为 0–8 逻辑像素，`shake` 为 0–40 逻辑像素。 |
| `layoutAt(t)` | 返回窗口边界、焦点、活动状态、透明度、容器框进度和全屏窗口 ID。 |
| `time`, `duration`, `playing`, `canvas` | 预览状态与只读画布入口。 |

## 扩展场景

```text
tui-engine/
├── index.html
├── package.json / package-lock.json / tsconfig.json
├── playwright.config.ts
├── scripts/frames.mjs
├── src/
│   ├── main.ts / style.css
│   ├── engine/
│   │   ├── renderer.ts   画布、分辨率、后期合成
│   │   ├── grid.ts       字符网格和文本
│   │   ├── wm.ts         BSP 树和弹簧轨道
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

演示固定为 120 BPM。0 秒单窗，2 秒左右分裂，4 秒两侧同时上下分裂，8 秒显示浮窗，9.5 秒关闭，10 秒甜甜圈全屏，11.5 秒恢复，12 秒拉远露出 Docker 外框，14 秒关闭两个下窗，15 秒回到单窗。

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

`npm test` 先构建，再从本地生产预览地址运行 Playwright，并执行 BSP 单测。需要 Chromium、FFmpeg 和 libmp3lame。音频测试即时生成 10 秒双频 MP3 并通过文件拖放加载，临时文件在已忽略的测试目录中。

两种尺寸各取 10 个时间点，覆盖弹簧过渡、浮窗、全屏、Docker 框和关窗。测试比较顺序、打乱顺序和反向渲染的完整 RGBA SHA-256，检查重载、HUD 隐藏、PNG 尺寸、频谱输入变化、FX 开关、播放和时间轴操作。控制台出现应用错误或警告会让测试失败。

像素一致性的前提是相同的浏览器版本、字体、渲染环境、代码、分辨率、后期参数、时间与 FFT 输入。建议离线批次固定 Chromium 版本和依赖锁文件。不同系统的字体光栅化、Canvas 滤镜和音频解码可能有差异。60 fps 是采样和编码规格，实际预览速度取决于设备。
