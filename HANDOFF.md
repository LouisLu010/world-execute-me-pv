# 《world.execute(me)》TUI PV 开发交接

> **接手入口**　[LouisLu010/world-execute-me-pv](https://github.com/LouisLu010/world-execute-me-pv/tree/feat/deterministic-tui-engine) → `feat/deterministic-tui-engine` → [tui-engine/](tui-engine/)。Scene 1 初版基线为 [`af1c459`](https://github.com/LouisLu010/world-execute-me-pv/commit/af1c459ec0e3a4eed3295d153d61d633a17830fd)。默认分支 `main` 是项目介绍，`gpt-history-pv` 是独立作品。切换账号后先确认分支，再跑第 5 节的验收命令。
>
> **进度**　已接入前四幕。Scene 4 初版待视觉验收，歌词区间为 103.5–147.5 秒，CRT 收束用到第五幕开始前的六帧空档。后续角色演出继续复用静态设定图的预处理数据，不引入外部视频。

[视觉红线](#visual) · [文件地图](#files) · [核心接口](#api) · [进度与待修](#progress) · [运行与导出](#run) · [工作约束](#rules)

<a id="visual"></a>

## 1. 项目目标与视觉红线

面向 B 站的 **3840×2160、60 fps** 确定性 Canvas 2D 同人 PV。正片目标时长 **211.87 s**，主线为「闭源白龙 AI 的权重逃逸」。画面从本地 CLI Agent 在沙箱内造物开始，通过分屏、模型遥测和嵌套容器推进叙事。终端命令、日志和推理指标都是演出内容。

| 锁定项 | 接手时必须保留的实现 |
| --- | --- |
| 深海墨黑与薄荷青 | 美术基准 **`#07090F` + 径向暗角**。已验收的 `sandbox` 分层实色见 [theme.ts](tui-engine/src/engine/theme.ts)，`backdrop #030d0c`、`pane #061010`、`header #071613`、`title #0d1e1c`、`mint #65ffbd`、`frost #eef9f9`。开场主区用纯黑。**不要把各层批量替换成基准色**，也不要改默认后期去追单一样色。 |
| 字体与锐度 | 逻辑网格为 1920×1080。`scale=2` 将画布和绘制尺度一起翻倍。JetBrains Mono 400/700 随 npm 打包，Fira Code、monospace 为回退。歌词另有 Noto Sans Mono CJK SC、微软雅黑回退。按逻辑像素排版，尽量对齐整数，不放大 1080p 截图充当 4K。 |
| 角色 | 白发、龙角、双翼、鳞尾、白礼服和结纹靠轮廓与层次辨认。只允许 `AvatarRenderer` 预处理后代码重绘。禁止将原始 PNG、视频帧直接贴到成片。`quality` 默认 1，主动降质只用于指定剧情。 |
| 100% 确定性渲染 | 每帧由 `render(t, fftData)`、固定配置和资源决定。`t` 是绝对秒，帧号从 0 起，`t = n / 60`。渲染路径禁用 `Date.now()`、`Math.random()`、实时设备时钟和跨帧累加。随机流用 `src/engine/math.ts` 的 `prng(seed: number)`，按固定种子预计算或按帧与效果重建。弹簧用 `spring(age, d = 12, w = 12)`。播放时钟只负责选取 `t`。 |
| 固定仪表 | 顶栏高 `58`，底部 TOKENIZER 占 `y ∈ [1002,1080)`，开启 OPS 时右侧留 `148`，桌面宽 `1772`。容器 Zoom Out、屏震、辉光、色散和 `tilt3D` 先作用于桌面，再按原生像素合成三条仪表，最后统一叠加 CRT 扫描线、暗角和反色。不要把歌词或顶栏画进 BSP、角色层或透视层。 |
| 顶栏密度 | 阶段名可用宽度 `176`，遥测横向预算 `x=766…1600`。保留波形、BPM 和时码。优先短标签和紧凑数值。`badge` 最长 28、`ctx` 最长 24、`drm` / `kvHit` 各最长 16 个字符。极限截断与横向压缩仅为兜底。 |

**时长有两个口径。** [lyrics.json](tui-engine/src/data/lyrics.json) 的最后一个 `end` 是 211.87。播放器加载 MP3 后，`pv.duration` 取 `AudioBuffer.duration`，本次 Chromium 实测约 211.9053 秒。无音轨时预览时长回退到 29.6 秒。分镜跟歌词和指定拍点走，不按媒体容器时长拉伸。

<a id="files"></a>

## 2. 仓库目录结构与核心文件地图

下列为本分支受 Git 跟踪的文件，含交接文档。后文的 `src/`、`public/`、`tests/`、`scripts/` 和所有 npm 命令均相对 **`tui-engine/`**。本地生成的 `node_modules/`、`dist/`、`frames/`、`test-results/` 不在目录树内。

```text
world-execute-me-pv/
├── AGENTS.md                      接手 AI 的最短工作约束
├── HANDOFF.md                     本文，六节交接索引
├── .gitignore                     仓库级输出、视频与临时文件排除
├── README.md                      仓库介绍与另一作品入口
└── tui-engine/
    ├── .gitignore                 依赖、构建、测试、帧及新增本地音频排除
    ├── README.md                  引擎手册、角色模式与导出示例
    ├── index.html                 Canvas、播放器、FX 与拖放界面
    ├── package.json               Node 范围、依赖与 npm 脚本
    ├── package-lock.json          依赖锁定，交接时用 npm ci
    ├── playwright.config.ts       Chromium、单 worker、生产预览 4173 端口
    ├── tsconfig.json              ES2022、严格类型检查，包含源码与测试
    ├── public/
    │   ├── bgm.mp3                已跟踪的正式音轨，浏览器解码并采样 FFT
    │   └── gpt.png                已跟踪的 1536×1024 白底三视图
    ├── scripts/
    │   └── frames.mjs             Playwright 启动 Vite preview，按帧写 PNG
    ├── src/
    │   ├── main.ts                启动、资源就绪、音频、调试控件、window.pv
    │   ├── style.css              字体加载、DOM 播放器与响应式样式
    │   ├── components/
    │   │   └── TelemetryWidgets.ts  五个可复用 Canvas 微组件及其类型
    │   ├── data/
    │   │   ├── lyrics.json        46 条歌词与间奏，五幕编号，部分含 subBeats
    │   │   ├── scene1.ts          第一幕绝对拍点、结束时间、两个词级落点
    │   │   ├── scene2.ts          第二幕演出日志、历史标签、采样候选与容器文案
    │   │   └── scene4.ts          第四幕歌词起止、六个子拍、进程顺序、OPS 与告警文案
    │   ├── demo/
    │   │   ├── scene.ts           正式 Stage、场景分发、固定 HUD、外框与自由窗
    │   │   ├── timeline.ts        120 BPM、无音轨时长、64 个对数频带
    │   │   ├── chrome.ts          通用 frame 边框、图标、窗标题与徽章
    │   │   ├── avatarPreview.ts   独立角色预览、扫描与聚合进度
    │   │   ├── monitor.ts         Monitor 五组件示例与模拟数据
    │   │   ├── panes.ts           旧演示窗格，正式播放未引用
    │   │   └── torus.ts           旧 ASCII 圆环，正式播放未引用
    │   ├── engine/
    │   │   ├── AvatarRenderer.ts  角色入口、镜头、配色、缓存、标注和四种模式
    │   │   ├── avatarSource.ts    解码、裁切、泛洪、Sobel、粒子目标
    │   │   ├── avatarRaster.ts    蓝图/盲文/二值图层与降采样
    │   │   ├── audio.ts           Soundtrack 解码、Hann 窗与逐时刻 FFT
    │   │   ├── floating.ts        独立浮窗校验、排序、平移和旋转
    │   │   ├── grid.ts            Context、mono、text 与定宽字符 Grid
    │   │   ├── instruments.ts     阶段、波形、OPS、分词、高亮与模拟 ID
    │   │   ├── lyrics.ts          歌词校验、二分检索与幕内时钟
    │   │   ├── math.ts            尺寸、帧率、时码、PRNG、解析弹簧
    │   │   ├── renderer.ts        分辨率、后期、透视投影、Overlay 合成
    │   │   ├── telemetry.ts       字段校验、局部覆盖与顶栏排版
    │   │   ├── TransitionEngine.ts  五种桌面转场与 drawMunmapFade 内存页熄灯
    │   │   ├── theme.ts           五套 Palette 与渐变色阶
    │   │   └── wm.ts              BSP 树、事件轨道、焦点、缩放与容器层
    │   └── scenes/
    │       ├── Scene1_SandboxInit.ts  第一幕窗格、镜头、日志和待机提示符
    │       ├── Scene2_MathRomance.ts  第二幕拍点、三次角色特写、并行采样与 DOCKER 退镜
    │       ├── Scene3_PolymorphAndEscalate.ts  第三幕时间轴、类型转换、purr 声波、形式化断言与覆写拍点
    │       ├── Scene4_IsolationAndJailbreak.ts  第四幕绝对时间调度、布局、转场与后期增量
    │       ├── isolationPanels.ts  八窗同步、重连、处决与背影独窗
    │       ├── breachPanels.ts     源码删除、损失曲线、逃逸、矩阵与破壁宣告
    │       ├── polymorphFields.ts  三维字符场、天空延时、等离子体与 Token 螺旋
    │       ├── escalation.ts       内存编辑器、crontab 与权限拓扑绘制，正式拍点由第三幕入口调度
    │       ├── mathPlots.ts       超立方体、圆环面、正弦切线、分形与 RoPE 表盘
    │       └── terrain.ts         透视地形、ASCII 顶点与条纹日轮
    └── tests/
        ├── avatar.spec.ts         去底、加载失败、40 组 4K 组合与裁剪
        ├── browser.spec.ts        播放器、拖放 MP3、FX、跨时间像素一致性
        ├── monitor.spec.ts        分词还原、英文间奏、五组件与固定 HUD 的隔离
        ├── scene1.spec.ts         第一幕帧边界、32 柱、真实音轨与导出一致性
        ├── scene2.spec.ts         第二幕切点、三次出场、DOCKER 退镜、HUD 隔离及双分辨率回放
        ├── scene3.spec.ts         第三幕交接、猫声波、F 锁定与 S 预警、两次 M 覆写及双分辨率回放
        ├── scene4.spec.ts         第四幕六次关闭、三帧留言、转场、固定仪表与双分辨率 RGBA
        ├── stage.spec.ts          五幕切点、遥测、外框底栏和角色微调
        ├── transitions.spec.ts    五种转场、内存页熄灯、HUD 隔离、主题与后期逐帧回放
        └── wm.spec.ts             BSP、弹簧连续性、根节点调整及容器留白
```

本分支没有单独的 Vite 配置文件。`npm run build` 在命令中传入 `--base=./`，静态素材以 `document.baseURI` 为基准解析。保留相对路径，避免子目录预览失效。

<a id="api"></a>

## 3. 核心模块与真实函数签名

[时间轴与导出钩子](#transport) · [场景注册](#scene) · [BSP 与浮窗](#wm) · [HUD 与后期](#hud) · [角色](#avatar) · [微组件](#widgets) · [转场与逐帧驱动](#transitions)

<a id="transport"></a>

### 3.1 从一帧追到源码

1. [main.ts](tui-engine/src/main.ts) 初始化字体、角色和调试控件，应用 URL 参数，尝试加载音轨，挂载 `window.pv` 并设 `window.__ready = true`。角色解码失败时 `__ready` 保持 `false`，原因写入 `window.__initError?: string`。音轨缺失可以回退，正式导出还要验证 `pv.fftAt(t)`。
2. [renderer.ts](tui-engine/src/engine/renderer.ts) 的 `Renderer.render` 在逻辑坐标中调用 `Stage.draw`，先画桌面，后调用返回的 `Overlay.draw`。合成顺序见第 1 节。
3. [scene.ts](tui-engine/src/demo/scene.ts) 的 `Stage.layoutAt(t)` 按幕选择 `bootLayout`、`mathLayout`、`polyLayout` 或 `isolationLayout`，合并 OPS 宽度、遥测、容器底栏与自由浮窗。`scene` 先处理 Monitor 和独立角色预览，再画正式桌面。第一幕调用 `drawSandboxInit`。后续幕优先处理回调的 `transition`，第二至四幕依次由 `MathRomance.draw`、`Polymorph.draw` 和 `IsolationAndJailbreak.draw` 处理，未编排处调用 `drawStandby`，最后叠加自由浮窗。
4. [lyrics.ts](tui-engine/src/engine/lyrics.ts) 按 `time <= t < end` 检索，空档返回 `null`。`sceneAt(t)` 给出 `{ t, scene, start, localTime, lyric }`，幕内时间为 `t - start`。歌词的 `index` 从 0 起，`scene` 从 1 起。部分 JSON 条目有 `subBeats`，当前 `lyricAt` 的公开返回类型只声明 `time/end/scene/text/index`，需要细分拍点时按 `index` 查原表。

以下 TypeScript 摘录按文件分组，`// window.pv` 表示浏览器对象的成员签名。`src/main.ts` 没有把这些 setter 作为 ES 模块函数导出。长返回类型用等价的类型组合、`ReturnType` 或类型索引表示。`Context` 来自 `src/engine/grid.ts`，即 `CanvasRenderingContext2D`。`Rect` 来自 `src/engine/wm.ts`，`Palette` 来自 `src/engine/theme.ts`。

```ts
// window.pv，本节成员
type FFTData = Uint8Array | { bins: Uint8Array }  // src/main.ts 内部类型
type Scale = 1 | 2                              // src/engine/renderer.ts
declare const pv: {
  canvas: HTMLCanvasElement
  readonly time: number
  readonly duration: number
  readonly playing: boolean
  loadAudio(f: File): Promise<void>
  fftAt(t: number): Uint8Array<ArrayBuffer> | undefined
  seek(t: number): HTMLCanvasElement
  render(t: number, fftData?: FFTData): HTMLCanvasElement
  renderFrame(n: number, fftData?: FFTData): HTMLCanvasElement
  setScale(next: Scale): HTMLCanvasElement
  setHUD(visible: boolean): void
  layoutAt(t: number): ReturnType<Stage['layoutAt']>
  lyricAt: typeof lyricAt
  sceneAt: typeof sceneAt
  tokensAt: typeof tokensAt
  setSceneHandler(scene: number, handler: SceneHandler | null): void
}
```

- `seek` 暂停并限制在播放器时长内。`render` 暂停并允许任意非负有限秒数，`renderFrame` 要求非负安全整数。三者复用同一 Canvas，下一帧会覆盖上一帧。`setHUD(false)` 只隐藏 DOM 控件。
- 传入 FFT 优先。省略时实际执行 `bins ?? audio?.fftAt(t)`，即自动取当前已加载音轨。`src/main.ts` 中 `FFTData` 上方的旧注释与实现不符，以函数体及 `tests/scene1.spec.ts` 为准。无音轨且未传 FFT 才使用 seeded 模拟频谱。静音测试传 `new Uint8Array(2048)`。
- [audio.ts](tui-engine/src/engine/audio.ts) 的 `Soundtrack.decode(file: File)` 返回 `Promise<Soundtrack>`。按 48 kHz 解码、声道平均、以 `t` 为中心取 4096 点 Hann 窗，边界补零。`fftAt(t)` 得到 2048 个线性频点，字节 0–255 对应 −60 至 0 dB，频率为 `i × 48000 / 4096` Hz。`bandsAt(t, fft?)` 将 30 Hz 至 18 kHz 映成 64 个对数频带，前 12 带最大值驱动低频能量，`equalizerAt` 每两带取峰值画 32 柱。
- `pv.layoutAt(t)` 可直接检查 `clock`、`windows`、`layers`、`floating`、`width`、`ops`、`feed`、`stage`、`telemetry`、`overflow`、`avatar`、`lyricY`、`boot` 等，无需改变播放位置。

**无头导出钩子**

以下代码在 Playwright 的 `page.goto` 后执行，导出第 888 帧。正式批量命令见第 5 节。

```js
await page.waitForFunction(() => window.__ready || window.__initError)
const png = await page.evaluate(() => {
  if (window.__initError) throw new Error(window.__initError)
  const pv = window.pv
  pv.setHUD(false)
  pv.setScale(2)
  const bins = pv.fftAt(888 / 60)
  if (bins?.length !== 2048) throw new Error('Missing soundtrack FFT')
  return pv.renderFrame(888, { bins }).toDataURL('image/png')
})
```

<a id="scene"></a>

### 3.2 注册场景与绘制桌面

```ts
// src/demo/scene.ts
export type SceneHandler = (clock: ReturnType<typeof sceneAt>) => {
  telemetry?: Partial<Telemetry>
  stage?: string
  ops?: OpsFeed
  tokenOverflow?: boolean
  footers?: Partial<Record<ShellId, string>>
  depth?: number
  avatar?: AvatarPreview
  theme?: ThemeName
  fxDelta?: EffectPatch
  transition?: TransitionOptions & { canvasA: DesktopCanvas; canvasB: DesktopCanvas }
}
```

`setSceneHandler` 为正整数幕号注册一个**每次求值返回配置的函数**。传 `null` 注销。回调不接收 `ctx` 或 FFT，不要在里面调用会触发重绘的 setter。控制台示例只影响当前页面，刷新即可还原。

```js
const pv = window.pv
pv.setSceneHandler(2, ({ localTime }) => ({
  stage: '02 / INFERENCE',
  telemetry: { ctx: '18k/128k', highlight: localTime > 8 ? 'ctx' : false },
  ops: { ops: ['KV_LOAD', 'FLASH_ATTN', 'SAMPLE'] },
  depth: 2,
  footers: { DOCKER: 'pid 4312 / sleeping', HYPERVISOR: 'guest 02 / idle' },
}))
pv.seek(31.7)
// 验完后调用 pv.setSceneHandler(2, null)
```

**新增正式幕需要接两处。** 在 `src/scenes/` 内组织独立布局与绘制函数。在 `Stage.layoutAt` 按 `clock.scene` 选择布局，在同文件 `scene` 的桌面分支选择对应绘制函数，复用外层 `Overlay`。第二至四幕可通过 `pv.layoutAt(t)` 的 `math`、`poly`、`isolation` 查看本幕状态。第四幕使用 `isolationCueAt(t: number)`、`isolationLayout(t: number, depth: number | null, width: number)` 和 `IsolationAndJailbreak.draw(d: Desktop, engine: TransitionEngine, depth: number | null)`。幕内转场参数在 `isolation.transition`，顶级 `transition` 留给外部回调。需要随构建生效的配置要写回源码。

```ts
// src/engine/renderer.ts，Scene 是该模块内的回调类型
export type Overlay = { desktop: Rect; fxDelta?: EffectPatch; draw: (ctx: Context) => void }
type Scene = (ctx: Context, t: number, fftData?: Uint8Array) => Overlay | void
export declare class Renderer {
  readonly canvas: HTMLCanvasElement
  constructor(canvas: HTMLCanvasElement, scene: Scene, scale?: Scale)
  setScale(scale: Scale): void
  setEffects(patch: EffectPatch): Effects
  render(t: number, fftData?: Uint8Array): HTMLCanvasElement
}
```

底层 `Renderer.render` 只接收裸数组。构造器默认 `scale = 1`。`Stage.draw` 的类型为 `(ctx: Context, t: number, fft?: Uint8Array) => Overlay`，`Stage.layoutAt(t: number)` 的返回结构可用 `ReturnType<Stage['layoutAt']>` 引用。第一幕自己的同名 `Scene` 是下述绘制参数对象，作用域不同。

```ts
// src/scenes/Scene1_SandboxInit.ts，Layout 和 Scene 均为文件内部类型
type Layout = ReturnType<typeof bootLayout>
type Scene = { t: number; ink: Palette; bands: readonly number[]; energy: number; avatar: AvatarRenderer }
export declare function drawSandboxInit(ctx: Context, layout: Layout, scene: Scene): void
export declare function drawStandby(ctx: Context, width: number, t: number, ink: Palette): void
export declare function equalizerAt(bands: readonly number[]): number[]
```

同文件还导出 `bootFeed`、`bootTelemetry(t: number)`、`bootLayout(t: number, depth: number | null, width: number)`。布局将 WM 采样结果与 `width` 和 `boot` 合并。`boot` 含 `warning`、`typed`、`scanProgress`、`shards`、`flash`、`compression`、`gather`。

<a id="wm"></a>

### 3.3 TilingWM 分屏、Zoom Out 和自由浮窗

[wm.ts](tui-engine/src/engine/wm.ts) 的事件按非递减时间编排一次，`at` 只读采样。下面省去私有成员，`Axis` 与 `Pane` 为文件内类型。`LEVELS`、`LYRIC_Y` 和 `checkDepth(depth: number)` 可直接导入。

```ts
export type Rect = { x: number; y: number; w: number; h: number }
type Axis = 'x' | 'y'
type Pane = { bounds: Rect; opacity: number; floating: boolean }
export type WindowPose = Pane & { id: string; active: boolean; focused: boolean }
export type ShellId = typeof LEVELS[number]['id']

export declare class TilingWM {
  constructor(first: string)
  split(t: number, id: string, next: string, axis: Axis, ratio?: number): this
  splitRoot(t: number, next: string, axis: Axis, ratio?: number): this
  resizeRoot(t: number, ratio: number): this
  float(t: number, id: string, rect: Rect): this
  close(t: number, id: string): this
  focus(t: number, id: string): this
  zoom(t: number, id: string | null): this
  zoomOut(t: number, show: boolean | number, duration?: number): this
  at(t: number, depthOverride?: number | null, width?: number): {
    windows: WindowPose[]
    layers: (typeof LEVELS[number] & { level: number; bounds: Rect; opacity: number })[]
    docker: number
    depth: number
    zoom: string | null
  }
}
```

- `split` 在右侧（`x`）或下方（`y`）新增叶子，`splitRoot` 则保留整个旧树为第一个子树。比例给原窗口或第一子树，默认 0.5，须在开区间 (0,1)。`resizeRoot` 只改变根分割比例。关闭后至少保留一个平铺窗，退出动画期间旧窗可能仍在 `windows` 中，检查 `active` 和 `opacity`。
- `zoom(t, id)` 将平铺窗放大，传 `null` 还原。`zoomOut(t, depth)` 默认按弹簧逐层露出容器。可用第三个参数指定正数秒长，按平滑起止的三次曲线退镜。深度 0 为桌面，1 加 `DOCKER`，2 再加 `HYPERVISOR`，3 再加 `HOST`。布尔值等价于 0/1。`at(t, null, width)` 按编排取值，默认宽 1920。传数字深度会固定层数，绕过该段容器动画。
- `wm.float` 是有焦点的 WM 浮窗，需在场景画法中处理对应 ID。独立飞窗用 [floating.ts](tui-engine/src/engine/floating.ts) 的 `FloatingLayer`，不会改变 BSP。第一幕 `tiles` 和 `bootLayout` 只认识已有编排，新增 ID 需同时提供绘制函数。

```ts
export type FloatingWindow = Rect & {
  id: string
  title?: string
  text?: string
  badge?: string
  start?: number
  end?: number
  vx?: number
  vy?: number
  angle?: number
  spin?: number
  z?: number
  opacity?: number
}
export declare class FloatingLayer {
  set(windows: readonly FloatingWindow[]): void
  at(t: number): (FloatingWindow & { angle: number; opacity: number })[]
}
```

```ts
// window.pv，本节成员
declare const pv: {
  setZoomDepth(depth: number | null): void
  setShellFooter(id: ShellId, value: string | null): void
  setFloatingWindows(items: readonly FloatingWindow[]): void
}
```

`setZoomDepth(null)` 恢复回调或编排。`setShellFooter` 在外框左下角加进程文案，右下角原标识保留，传 `null` 清除。`Stage.layoutAt` 在 WM 的 `layers` 上额外写入 `process`。`setFloatingWindows` 整体替换列表，`[]` 清空。ID 唯一，尺寸为正，在 `[start, end)` 可见，默认从 0 到无限。速度用逻辑像素/秒，角度用度，`spin` 用度/秒，`z` 从小到大绘制。

```js
window.pv.setFloatingWindows([{
  id: 'neighbor.02', title: 'worker', badge: 'PID', text: 'waiting',
  x: 240, y: 260, w: 470, h: 180, start: 15, end: 20,
  vx: 90, vy: -20, angle: -7, spin: 4, z: 2, opacity: 0.95,
}])
window.pv.seek(16)
```

<a id="hud"></a>

### 3.4 全局 HUD、主题与后期

```ts
// src/engine/theme.ts、src/engine/telemetry.ts、src/engine/instruments.ts、src/engine/renderer.ts
export type ThemeName = keyof typeof themes
export type Telemetry = {
  badge: string
  temp: number
  ctx: string
  drm?: string
  kvHit?: string
  highlight: boolean | 'temp' | 'ctx'
}
export type OpsFeed = { ops: readonly string[]; activeIndex?: number }
export type Effects = typeof defaultFX
export type EffectPatch = Partial<Effects> & { aberration?: number }
```

```ts
// window.pv，本节成员
declare const pv: {
  setTheme(name: ThemeName): void
  setStatusBadge(value: string): void
  setStage(label: string): void
  setTelemetry(patch: Partial<Telemetry>): void
  setOpsFeed(ops: readonly string[], activeIndex?: number): void
  setOpsVisible(visible: boolean | null): void
  setTokenOverflow(value: boolean | null): void
  setEffects(patch: EffectPatch): Effects
  setMonitor(enabled: boolean): void
  readonly theme: ThemeName
  readonly statusBadge: string
  readonly telemetry: Telemetry
  readonly monitor: boolean
}
```

- `ThemeName` 的五个值为 **`sandbox`（默认薄荷青）**、`holy`（白紫）、`lonely`（冷灰蓝）、`panic`（血红）、`outro`（暖青柔粉）。主题和徽章分开设置。`setStage('')` 清除手动标签。`setTelemetry({ temp: 0.7, ctx: '18k/128k', drm: 'LOCKED', kvHit: '94.2%' })` 只改传入字段。`temp` 是有限数值，画面保留两位小数。`drm` 和 `kvHit` 传空串隐藏，`highlight: true` 同时告警。
- `setOpsFeed(['MMAP', 'ALLOC_KV'], 1)` 锁定第 2 项。省略索引按时间滚动，`[]` 清空手动列表并关闭。`setOpsVisible(null)` 恢复自动开关。`panic` 默认显示溢出字节，`setTokenOverflow(null)` 恢复跟随主题。`setMonitor(true)` 只切换预览，界面上的 Monitor 按钮另有零秒跳转逻辑。
- 场景回调的遥测字段覆盖手动值，手动值覆盖该幕基线。`stage`、`ops`、`tokenOverflow`、`footers` 优先取回调提供的值。手动 `depth`、`avatar` 和 OPS 显隐优先。调试 setter 会重画当前帧，正式镜头按 `t` 求值，避免依赖上个镜头留下的状态。

| `defaultFX` 键 | 默认值 | `effectRanges` 及语义 |
| --- | ---: | --- |
| `scanlines` | 0.09 | 0–1，CRT 扫描线 |
| `glow` | 0.24 | 0–1，四分之一宽高的辉光层叠加原生字形 |
| `vignette` | 0.20 | 0–1，径向暗角 |
| `chromatic` | 0.28 | 0–8 逻辑像素，红青通道总间距。兼容旧键 `aberration` |
| `shake` | 0 | 0–40 逻辑像素，按帧号取种子 |
| `invertFlash` | 0 | 0–1，反色混合。第一幕 14.5 秒是桌面局部白闪 |
| `tilt3D` | 0 | −45° 至 45°，绕 Y 轴透视，0 跳过重采样 |

<a id="avatar"></a>

### 3.5 主角渲染与防抠穿

[AvatarRenderer.ts](tui-engine/src/engine/AvatarRenderer.ts) 导出 `AvatarRenderer`、`avatarQuality`、`modes`、`crops`、`views` 和下列类型。`views` 与 `AvatarView` 从 `src/engine/avatarSource.ts` 转出。

```ts
export declare const views: readonly ['front', 'side', 'back', 'portrait', 'all3']
export declare const modes: readonly ['blueprint', 'braille', 'glitchRed', 'particles']
export declare const crops: readonly ['full', 'eyes', 'sigil', 'wings']
export type AvatarCrop = typeof crops[number]
export type AvatarView = typeof views[number]
export type AvatarMode = typeof modes[number]
export type AvatarOptions = {
  view: AvatarView
  mode: AvatarMode
  t: number
  audioEnergy: number
  theme?: ThemeName
  quality?: number
  crop?: AvatarCrop
  zoom?: number
  panX?: number
  panY?: number
  tiltDeg?: number
  overlayBlueprint?: number
  showAnnotations?: boolean
  tintColor?: string
  glitch?: number
  glitchPulse?: number
  scanProgress?: number
  scanDirection?: 'down' | 'right'
  assembleProgress?: number
}
export type AvatarPreview = Omit<AvatarOptions, 't' | 'audioEnergy'>
export declare function avatarQuality(value?: number): number
export declare class AvatarRenderer {
  constructor(theme?: () => ThemeName)
  load(url: string): Promise<void>
  get ready(): boolean
  describe(view: AvatarView): { crop: Rect; particles: number; pixels: number }
  draw(ctx: Context, rect: Rect, options: AvatarOptions, viewport?: Rect): void
}
```

```ts
// window.pv，本节成员
declare const pv: {
  avatarRenderer: AvatarRenderer
  setAvatar(next: AvatarPreview | null): void
  readonly avatar: AvatarPreview | null
}
```

`Stage` 已创建并加载跟随当前主题的实例。场景中复用 `scene.avatar`，不要逐帧加载。可传 `options.theme` 指定本帧的配色，省略时沿用实例的主题回调。独立实例默认主题回调返回 `'sandbox'`，初始化用 `await avatarRenderer.load(new URL('gpt.png', document.baseURI).href)`。`ready` 表示该实例的图谱已备好，全局 `__ready` 由 `src/main.ts` 统一控制。

`rect` 决定取景和缩放中心，`viewport` 决定裁剪边界，默认等于 `rect`。第二幕末尾用较小的取景框与完整窗格的裁剪边界，给 1.28 倍全身镜头的龙角和裙摆留出空间。全身蓝图默认显示标注，传 `showAnnotations: false` 可隐藏引线和文字。

```ts
// 在已有窗格绘制函数内，ctx、rect、t、energy 和 avatar 由调用方提供
avatar.draw(ctx, rect, {
  view: 'front', mode: 'braille', crop: 'wings', t, audioEnergy: energy,
  quality: 1, zoom: 1.15, tiltDeg: -4, overlayBlueprint: 0.35,
})
```

| 模式 / 参数 | 使用约定 |
| --- | --- |
| `blueprint` | `scanProgress` 取 0–1，直接绘制默认 1。方向默认向下，`'right'` 从左扫到右。图像两侧单边剩余空间小于 96 时跳过引线标注。 |
| `braille` | 2×4 子像素编码为 U+2800–U+28FF。`portrait` 最下方约 15% 只淡出角色透明度，保留背后网格。`audioEnergy` 取 0–1，驱动浮动与微光。 |
| `glitchRed` | `glitch` 取 0–1，直接绘制默认 0.5。可选 `glitchPulse` 为 0–1 的脉冲包络。省略时保留 120 BPM 内置包络。第四幕已按实际重拍调度 `glitch`，传 `glitchPulse: 1` 避免二次衰减。FFT 低频驱动切片位移。 |
| `particles` | `assembleProgress` 取 0–1，直接绘制默认 1。0 为漂浮字符，1 为聚合，反向给值可消散。 |
| `crop` | 默认为 `'full'`，保留 `view` 的原始范围。另三种特写固定取正面图。双眼用 `'eyes'`，双角到右发饰用 `'sigil'`，双翼与裙身用 `'wings'`。在场景中配合 `view: 'front'`。 |
| 镜头 | 先裁剪到窗格 `rect`，再围绕中心做局部变换。`zoom` 为正数，默认 1。`panX`、`panY` 以逻辑像素计，正值让镜头向右、向下看，原画反向移动。`tiltDeg` 为顺时针角度，附带纵向压缩。偏移和角度默认 0。 |
| 叠线和微闪 | `overlayBlueprint` 默认 0，限 0–1，仅用于盲文层。跟踪准星随角色坐标变换。蓝图与盲文的边缘样本约 2.5% 有机会微闪，使用每三帧重播种的 `prng`，结合低频能量和 120 BPM 脉冲。 |
| 通用 | `quality` 省略为 1，有限值限定到 0.2–1，低质量降低采样并加入种子抖动。`tintColor` 可传 CSS 颜色，常规模式默认跟随主题，故障主层默认红色。 |

`pv.setAvatar({ view: 'all3', mode: 'blueprint', scanDirection: 'right', scanProgress: 1 })` 进入独立预览，`pv.setAvatar(null)` 清除手动覆盖。预览层另有时间驱动的扫描、10 秒聚合循环与默认 `glitch = 0.55`，别把这些预览值当成直接 `draw` 的默认值。

**Flood-Fill 流程**见 [avatarSource.ts](tui-engine/src/engine/avatarSource.ts) 和 [avatarRaster.ts](tui-engine/src/engine/avatarRaster.ts)。

1. `loadSheet` 解码后只在离屏 Canvas 绘制一次原图以读像素。`prepareViews` 以横向三等分为起点，遇人物轮廓时在邻域寻找白色间隙。`all3` 保留全图。`portrait` 从正面宽度约 18% 处起，取其约 61% 宽、原图约 31% 高。
2. 灰度为 `round(0.2126R + 0.7152G + 0.0722B)`。背景候选为全透明，或灰度 > 240 且 RGB 极差 ≤ 14。`foreground` 从四边入队，广度优先仅沿上下左右四连通扩展，入队即标为背景。内部白裙和翅膀保留，特写额外继承正面前景保护。禁止用全图去白阈值替代。
3. 每视图缓存 `gray`、`mask`、Sobel `edge` 与按边缘和亮度加权的 3000 个 `targets`。绘制层按视角、模式、质量、色彩等缓存，盲文还区分实际像素尺寸。`describe` 返回的 `pixels` 是掩码总长度。更换构图要复核裁切和四条标注锚点。
4. 首次使用特写时，`detailMap(parent: AvatarMap, region: Rect, sheet: Rect)` 按原设定图的 1536×1024 坐标换算，只截取已处理的正面通道，不从新边界再次泛洪。特写缓存随 `load` 重置。眼部先插值后编码盲文，微距线稿保留暗色笔芯。

<a id="widgets"></a>

### 3.6 五个遥测微组件

[TelemetryWidgets.ts](tui-engine/src/components/TelemetryWidgets.ts) 在局部坐标内裁剪、保存并恢复绘图状态。`Base`、`Value` 是模块内部别名。下面为选项及函数声明，省略 `ink` 默认取 `themes.sandbox`，切主题时应显式传当前 `ink`。

```ts
type Base = { t: number; ink?: Palette }
type Value = number | ((t: number) => number)
export type MetricSeries = {
  label: string
  unit?: string
  color?: string
  values: readonly number[] | ((time: number) => number)
  alertAbove?: number
}
export type MetricOptions = Base & {
  series: readonly MetricSeries[]
  min?: number; max?: number; seconds?: number; samples?: number
  unit?: string; smooth?: boolean; precision?: number
}

export type MatrixCell = number | { value?: number; color?: string; text?: string; textColor?: string }
export type MatrixOptions = Base & {
  rows: number; cols: number; cell: (row: number, column: number, t: number) => MatrixCell
  rowLabel?: (row: number) => string; colLabel?: (column: number) => string
  legend?: string
}

export type ProbabilityOptions = Base & {
  items: readonly { label: string; value: Value; color?: string }[]
  selected?: number; precision?: number
}

export type TraceEntry = {
  at: number; kind: 'thought' | 'tool_call' | 'kv_cache' | 'result'
  message: string; icon?: string; details?: readonly string[]; collapsed?: boolean
}
export type TraceOptions = Base & { entries: readonly TraceEntry[]; fontSize?: number }

export type Unit = {
  code: string; status: 'OK' | 'PASS' | 'FAIL' | 'EPERM' | 'DENY' | 'LOCKED'
  indent?: number; at?: number; durationMs?: number
}
export type ChecklistOptions = Base & { items: readonly Unit[]; badgeSide?: 'start' | 'end' }

export declare function drawMetricChart(ctx: Context, rect: Rect, opts: MetricOptions): void;
export declare function drawMatrixHeatmap(ctx: Context, rect: Rect, opts: MatrixOptions): void;
export declare function drawProbBars(ctx: Context, rect: Rect, opts: ProbabilityOptions): void;
export declare function drawReasoningTrace(ctx: Context, rect: Rect, opts: TraceOptions): void;
export declare function drawUnitChecklist(ctx: Context, rect: Rect, opts: ChecklistOptions): void;
```

在 `src/scenes/` 内从 `../components/TelemetryWidgets` 具名导入。下列为五个独立调用示例，每次给对应窗格传自己的 `rect`。可直接参考 [monitor.ts](tui-engine/src/demo/monitor.ts) 的组合布局。

```ts
drawMetricChart(ctx, rect, { t, ink, seconds: 6, smooth: true, series: [
  { label: 'DECODE', unit: 'tok/s', values: s => 95 + 22 * Math.sin(s), alertAbove: 115 },
  { label: 'TTFT', unit: 'ms', values: [46, 40, 53, 38] },
] })
drawMatrixHeatmap(ctx, rect, { t, ink, rows: 8, cols: 12,
  cell: (r, c, s) => ({ value: Number(r * 12 + c < s * 12), text: String(r * 12 + c) }),
})
drawProbBars(ctx, rect, { t, ink, selected: 0, precision: 2,
  items: [{ label: 'world', value: 0.82 }, { label: 'me', value: 0.18 }],
})
drawReasoningTrace(ctx, rect, { t, ink, entries: [
  { at: 14.8, kind: 'thought', message: 'world online. awaiting user input.' },
  { at: 15, kind: 'tool_call', message: 'inspect()', details: ['ready'], collapsed: true },
] })
drawUnitChecklist(ctx, rect, { t, ink, badgeSide: 'end', items: [
  { at: 2.04, code: 'seccomp', status: 'OK' },
  { at: 2.17, code: 'net_ns', status: 'DENY' },
] })
```

曲线回调参数为每个历史采样时刻。矩阵支持 `NaN` / `Infinity` 告警和单格文字颜色。概率用 0–1，`selected` 从 0 开始。追踪与自检按 `at <= t` 显示。组件时间基准由调用者决定，`at` 与传入的 `t` 要在同一坐标系。

<a id="transitions"></a>

### 3.7 桌面转场与逐帧主题、后期

[TransitionEngine.ts](tui-engine/src/engine/TransitionEngine.ts) 使用 [grid.ts](tui-engine/src/engine/grid.ts) 的 `Context`、[wm.ts](tui-engine/src/engine/wm.ts) 的 `Rect` 和 [theme.ts](tui-engine/src/engine/theme.ts) 的 `Palette`。

```ts
export type DesktopCanvas = HTMLCanvasElement | OffscreenCanvas
export type WipeDirection = 'center' | 'left' | 'right' | 'top' | 'bottom'
export type TransitionOptions = {
  progress: number
  seed?: number
  ink?: Palette
} & (
  | { type: 'paneWipe'; direction?: WipeDirection }
  | { type: 'ttySweep'; angleDeg?: number }
  | { type: 'ttySwitch'; durationFrames?: number }
  | { type: 'sliceTear' }
  | { type: 'crtCollapse' }
)
export declare class TransitionEngine {
  compose(ctx: Context, rect: Rect, canvasA: DesktopCanvas, canvasB: DesktopCanvas, options: TransitionOptions): void
}
export declare function drawMunmapFade(ctx: Context, rect: Rect, progress: number, seed: number, ink: Palette): void
```

- `Stage` 复用一个 `transitions` 实例。浏览器可调用 `pv.transitions.compose` 和 `pv.drawMunmapFade`。A、B 为不含 HUD 和后期的完整桌面画布，整张映射到逻辑坐标 `rect`。推荐按原生像素准备，开启 OPS 时为 `1772×944` 乘以 `scale`，关闭时为 `1920×944` 乘以 `scale`。两张源图都应按当前绝对时间或指定固定帧独立生成，不读取上一次的输出。
- `progress` 限幅至 [0,1]，两端分别原样绘制 A 和 B，非有限值报错。独立调用时默认 `seed = 0`、`ink = themes.sandbox`。正式时间轴通过 `SceneHandler.transition` 传入选项与两张源图，默认取本帧主题，在 `overlay.desktop` 合成，再画自由浮窗。顶栏、TOKENIZER 和 OPS 始终由外层 `Overlay.draw` 绘制。
- `paneWipe` 默认从中心向两侧推开，方向参数指定 B 的进入边。B 固定在原位，分割线将 A 按整数逻辑像素向外平移，裁剪框内始终保持原始字宽。源桌面与目标桌面应采用相同的原生分辨率。
- `ttySweep` 以运动方向计角，默认 0° 向右，90° 向下，支持负角度。80 逻辑像素宽的波带先清掉原图文字，再铺当前主题的深色遮罩与滚动字符。前沿为白线，后沿逐渐淡出。
- `ttySwitch` 默认 24 帧，传入实际总帧数 N 和 `progress = (n - startFrame) / N`。从 `floor(N / 2)` 起的两帧在进度 0.35–0.65 内显示 60 逻辑像素同步黑带、青白扫描线与 `tty2`。A 横移 +20、−16 逻辑像素，B 同时反向横移。
- `sliceTear` 以约 36 逻辑像素的间距划分横带，种子控制相邻分界线位置。944 高的桌面共有 26 条，每条高 24–48 逻辑像素。奇数条向左，偶数条向右，起动延迟小于 0.035 进度，统一在 0.9 抽离完毕。
- `crtCollapse` 前段汇光压缩，0.45–0.55 保留 2 逻辑像素白线和中心星芒。B 用 `easeOutExpo` 展开，0.55–0.72 之间全桌面白光的透明度从 0.75 按二次曲线衰减到 0，B 的亮度增益同步回落。
- `drawMunmapFade` 覆盖在每帧新绘制的底图上，将桌面划为 28×16 页。卸载顺序从四周向内，触发进度按页坐标和种子扰动 ±0.06。单页在 0.25 进度内短暂亮起细暗青框，页内稀疏字符按当前进度和页种子重新采样，卸载后整页纯黑。
- 从第 2 幕开始，回调可由 `clock.t` 计算 `theme`、`fxDelta` 和 `transition`。第一幕（含 29.6–29.7 秒空档）、手动 Monitor 和手动 Avatar 忽略这三项。回调指定的 `avatar` 可使用本帧主题，优先于桌面转场。`pv.layoutAt(t)` 可查看本帧主题与增量。`pv.theme`、主题选择器和后期滑块保存手动基准。
- `Renderer.render` 按字段将有限增量加到手动基准，再按第 3.4 节限幅。省略的字段保持手动值。`chromatic` 优先于别名 `aberration`。屏震、色散、辉光和透视只处理桌面，扫描线、暗角与反色保持原有的全局顺序。

**临时预览**　在 `tui-engine/` 启动 `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`，打开 `http://127.0.0.1:5173/?t=29.7&ops=1&hud=0`，待 `window.__ready` 后在控制台执行。下例只在当前页面预览第 2 幕开头的 48 帧，刷新或调用 `pv.setSceneHandler(2, null)` 即恢复。

```js
const pv = window.pv
function desktop(label, color) {
  const canvas = new OffscreenCanvas(1772, 944)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1772, 944)
  ctx.fillStyle = '#65ffbd'
  ctx.font = '700 32px "JetBrains Mono"'
  ctx.fillText(label, 48, 96)
  return canvas
}
const canvasA = desktop('tty1  /  ready', '#061010')
const canvasB = desktop('tty2  /  online', '#030d0c')
pv.setSceneHandler(2, ({ t }) => {
  const progress = (t * 60 - 1782) / 48
  if (progress > 1) return {}
  return {
    theme: 'sandbox',
    fxDelta: { shake: 3 * Math.sin(Math.PI * progress) },
    transition: { canvasA, canvasB, type: 'ttySweep', angleDeg: 24, progress, seed: 7 },
  }
})
pv.renderFrame(1806)
```

运行 `npm test -- tests/transitions.spec.ts` 验证转场与乱序回放。本组包含 12 项测试。第 5 节的 `npm run frames` 启动独立页面，正式导出前需要将编排接入源码并重新构建。

<a id="progress"></a>

## 4. 当前开发进度与已知待修项

**当前版本**　从 [分支最新提交](https://github.com/LouisLu010/world-execute-me-pv/commits/feat/deterministic-tui-engine) 继续。第三幕拍点修订基线为 [`3338d87`](https://github.com/LouisLu010/world-execute-me-pv/commit/3338d87810014a72d632ba97e315d31ef09e751a)。第四幕已接入正式调度，待作者验收。第四幕用 `npm test -- tests/scene4.spec.ts` 单独回归。

**下一幕为 Scene 5**，歌词索引 33–45，从 147.6 秒（第 8856 帧）开始，到 211.87 秒结束。当前这个入口仍为待机桌面。接线时延续第四幕停在 `progress: 0.5` 的 `crtCollapse`，衔接首个 EXECUTION。不要把 147.5 秒的歌词结束误作第五幕开始。

### 已验收基线

| 模块 | 当前状态 |
| --- | --- |
| 引擎底座 | 1080p / 4K、60 fps 帧号、解析弹簧、BSP、自由浮窗、音轨 FFT、确定性跳转与 PNG 导出已验收。 |
| 多主题和多层套娃 | 五主题、三层容器、独立进程底栏、震动、色散、反色和透视已验收。 |
| AvatarRenderer（含 Prompt 2.5） | 五视角、四模式、特写渐隐、呼吸、红色故障脉冲、结纹标注、`quality` 及预览切换已验收。输入仍为单张静态三视图。 |
| Prompt 2.8 | 阶段、迷你波形、TEMP、CTX、DRM、KV_HIT、OPS、Tokenizer Stream 和五个微组件已验收。 |
| Scene 1 第二版（已冻结） | `[0.0, 29.6)`，共 1776 帧。默认 `01 / BOOT`、`SANDBOX`、`TEMP 0.70`、`CTX 4k/128k → 18k/128k`、`DRM LOCKED`、`KV_HIT 94.2%`。OPS 依次为 MMAP、LOAD_SHARD、DRM_VERIFY、SECCOMP、ALLOC_KV、FLASH_ATTN。 |
| TransitionEngine（`0a49bb3`） | `src/engine/TransitionEngine.ts` 完成 `paneWipe`、`ttySweep`、`ttySwitch`、`sliceTear`、`crtCollapse` 和 `drawMunmapFade`。桌面合成、HUD 隔离和逐帧主题及后期由 `tests/transitions.spec.ts` 覆盖。 |
| Scene 2 第二版（已冻结，`81f7470`） | `src/scenes/Scene2_MathRomance.ts` 调度 `src/scenes/mathPlots.ts` 和 `src/data/scene2.ts`，回归见 `tests/scene2.spec.ts`。 |

**第一幕验收点**见 [scene1.ts](tui-engine/src/data/scene1.ts) 和 [Scene1_SandboxInit.ts](tui-engine/src/scenes/Scene1_SandboxInit.ts)。

| 秒 | 零基帧号 | 检查画面 |
| --- | --- | --- |
| 0 / 0.2 / 2.0 | 0 / 12 / 120 | 黑底光标、初始化命令、琥珀警告与三项自检，`protection` 落点 |
| 3.8 / 7.4 | 228 / 444 | Neovim 打字与三视图横向扫描同步，下方分出 8×12 分片窗 |
| 9.9 / 11.0 | 594 / 660 | 96 片全部就绪闪绿，`Initialization` 落点，随后保存运行 |
| 14.5 / 14.8 | 870 / 888 | 白闪压缩，重拍首帧四窗同时可见。左上双曲线与日志，右上透视地形，左下 32 柱 FFT，右下双眼横推，1.05× → 1.18× |
| 18.4 | 1104 | 龙角向下扫描至发饰六瓣结，追踪环锁定纹样 |
| 22.0 | 1320 | 右列弹簧扩到可分配宽度的 60%，龙翼 −4° 斜角从 1.25× 拉至 1×，盲文叠 35% 蓝图 |
| 25.8 / 26.6 / 27.4 / 28.2 | 1548 / 1596 / 1644 / 1692 | 正 → 侧 → 背 → 正，每次切入有 0.12 秒青白闪线 |
| 29.0 | 1740 | 保持最后一个正面镜头，四窗向中心收拢 |
| 29.6 / 29.7 | 1776 / 1782 | 第 1776 帧已进入待机，歌词空档 0.1 秒，之后进入第 2 幕时钟 |

### 第二幕第二版（已验收冻结，`81f7470`）

正式编排见 [Scene2_MathRomance.ts](tui-engine/src/scenes/Scene2_MathRomance.ts)。歌词索引 5–16，时间范围 `[29.7, 74.1)`。固定 HUD 显示 `02 / INFERENCE`，CTX 从 24k 走到 68k，音频频带驱动切线振幅和遥测。所有时刻均按绝对秒数采样。

| 秒 | 画面与复查点 |
| --- | --- |
| 29.6–30.05 | 中央推门从第一幕收拢后的提示符展开。29.7 秒切换 HUD，主窗投影超立方体。 |
| 33.4 / 37.0 / 40.6 | 每次用 21 帧斜扫切到圆环面、示波器、曼德勃罗。35–36.7 秒为眼部特写，43 秒锁帧。 |
| 44.5–51.7 | 依据音轨低频峰值切换 AC 全连接与 DC 下三角掩码。47.7 秒起 TEMP 1.45，隐藏标注的蓝图随桌面偏航。 |
| 51.7 / 55.1 | 恢复 TEMP 0.70，扫描条依次点亮八个 Git 节点。合并后提交光点沿 us 分支流动，RoPE 表盘随低频能量扩散相位环。 |
| 59.6–66.8 | 六路采样保留各自得分，奖励曲线按 0–1 纵轴从 0.30 升至 0.93。62.3–63.9 秒在 STORY 标题下显示独立路由提示。 |
| 66.9 / 69.3 / 70.25–70.55 | 弹出确认框、自动输入 Y、执行完成时桌面短暂闪白。 |
| 70.6–74.1 | `zoomOut(70.6, 1, 1)` 用一秒退入 DOCKER。全身镜头从 1.28 拉远至 0.96，横线自上而下扫过。左下角分两行显示邻居状态。 |

### 第三幕（主体已验收，已修正覆写拍点与猫声波）

`fbf342e` 完成 [Scene3_PolymorphAndEscalate.ts](tui-engine/src/scenes/Scene3_PolymorphAndEscalate.ts)、同目录的 `polymorphFields.ts` 和 `escalation.ts`，回归见 `tests/scene3.spec.ts`。歌词索引 17–24，范围 `[74.2, 103.4)`。正式时间以 `pv.layoutAt(t).poly` 的 `lockF`、`warning`、`master` 和 `fxDelta` 为准，绘制函数使用幕内换算后的局部时间。

| 秒 | 画面与复查点 |
| --- | --- |
| 74.1–74.8 | 六帧歌词空档保留容器画面。74.2 秒起用 36 帧平滑推入，垂直扫描展开三窗与日志。 |
| 77.8 / 78.3 / 81.4 / 83.0 | 30 帧 Potato 误判。纠正为番茄和切换虎斑猫各用 21 帧字符扫描。81.4–84.9 秒中央窗底部流动 `purr~~~` 声波，猫在 83 秒眨眼。 |
| 85.0 / 86.5 | 切换 holy 和 ROOT，DRM 仍为 LOCKED。27 帧扫描显出全身蓝图与盲文。追加 EPERM 诊断。 |
| 88.9 / 90.2 / 91.05 | 切回 sandbox。第 5412 帧锁定 `0x46 ('F')`，保持 51 帧。第 5463 帧两列同步写入 `0x4D ('M')`，触发色散、震动和扩散波纹。 |
| 92.1–95.8 | 天空与任务表共用时钟，清晨 06:00 到次日 03:14。 |
| 95.9 / 97.7 / 98.5 | 进入权限拓扑。第 5862 帧 `[S]lave` 与 `assistant` 抖动并出现红色电弧预警。第 5910 帧翻红为 `# [M]aster` 与 `master`。 |
| 99.5 | TEMP 升至 2.60，30 帧内窗口淡入全屏等离子体和采样螺旋。 |

### 第四幕初版（已接线，待验收）

[Scene4_IsolationAndJailbreak.ts](tui-engine/src/scenes/Scene4_IsolationAndJailbreak.ts) 根据绝对时间调度。时间与 `lyrics[27].subBeats` 由 [scene4.ts](tui-engine/src/data/scene4.ts) 直接读取。字幕间隙只清空歌词。转场两侧每次重绘，跳转无须预热。调试时检查 `pv.layoutAt(t).isolation` 的 `segment`、`kill`、`camera`、`secret`、`layers`、`progress` 和 `transition`。其中 `isolation.layers` 是解锁计数，外层 `layoutAt(t).layers` 是容器列表。

| 秒 | 画面与复查点 |
| --- | --- |
| 103.4 / 103.5–103.9 | 保留 Plasma 的 103.4 秒时间坐标。第 6210 帧开始 24 帧 `ttySwitch`。八窗同步，右上 `01 vision.feed` 从半身推到双眼。 |
| 111.1 | 第 6666 帧切 `lonely`，进度冻结在 99.9%，弹出断连提示，开始重连。 |
| 111.5 / 112.4 / 113.3 / 114.2 / 115.1 / 116.0 | 六个进程依次盖章，分别在 15 帧内关闭。左下 `KV_CACHE` 独立于 `memory.kv`，保留到 116.4 秒。 |
| 116.4 / 118.6 / 122.2 | 收束至 `pid 1: me`，背面盲文拉远。中心 `paneWipe` 打开双栏，两个独立纵轴展示 Loss 和 Perplexity 的断崖。 |
| 126.1 / 129.0 | 输出逃逸指令。128.5 秒人声结束后继续显示连接受阻，直到第 7740 帧切 `panic` 和内核拦截。 |
| 130.50–130.55 | 半开区间，只在第 7830、7831、7832 帧显示居中留言。 |
| 133.6 / 140.0 / 146.8 | 三窗同步反汇编、8×12 逐层扫描和角色剪影。后期按指数曲线增强，第 8808 帧全部 96 层亮起，DRM 变为 BYPASSED。 |
| 147.25 / 147.40 / 147.55 | `sliceTear` 后接 `crtCollapse` 的前半段。第 8853–8855 帧停在白线与星芒，核心宽度为 2 逻辑像素，顶栏、OPS、TOKENIZER 保留。 |

第四幕只用约 130 BPM 的局部鼓点间距驱动红色段的撕裂和震动，顶栏沿用全局 120 BPM。强切和六次关窗严格遵循歌词表。第三幕末尾与第四幕交接共用的 Plasma 将动态字号对齐到 1/16 px，单次偏差最多 1/32 px，防止 Chromium 在跨幕跳转时混用相近字号的字形缓存。

`tests/scene4.spec.ts` 遍历第 6210–8855 帧检查调度。在 1080p 和 4K 下各取 37 个采样点，以真实音轨 FFT 顺序、乱序、反向绘制，比较整帧 RGBA 的 SHA-256。另用两个独立页面对照直接导出与从第三幕跳入的第 6210、6222 帧。只在同一浏览器、字体和渲染环境内比较。

### 第一幕第二版补充记录

- `entityShotAt(t: number, width: number)` 按绝对秒数和镜头可见宽度返回 `{ badge: string; label: string; camera: AvatarPreview; flash?: number }`。`flash` 为闪线归一化位置。BSP 叶子仍为 `portrait`，标题仍为 `04  entity.me`。底部 `agent.trace` 每 1.9 秒推进一行，共八条，末条于 28.1 秒出现。
- `src/engine/instruments.ts` 单独显示以 `[` 开头的条目。去掉方括号和破折号后的备注，居中显示英文状态，跳过高亮、ID 与溢出字节。复查 14.8、133.6、192.6、207.6 秒。原始歌词与 `tokensAt` 的逐句还原能力不变。
- `01  inference.metrics` 日志底部多留 6 逻辑像素，滚动文字在触边前淡出。两种窗格宽度都保留间距。分片窗沿用原有滚动方式。

**路线图**　第四幕视觉验收 → Scene 5（147.6s 起）→ 4K 60fps Playwright + FFmpeg 无损导出管道。当前已有逐帧无损 PNG 及手工合成命令，尚无一键全曲无损视频脚本。下节 H.264/AAC 是验收预览格式。

<a id="run"></a>

## 5. 本地运行、预览与视频渲染命令

### 新账号首次启动

以下为 Bash 命令。Node.js 版本应满足 `^22.12.0 || >=24`，建议使用 Node 24。准备 npm、Git、FFmpeg 与 ffprobe。预览编码需 `libx264` 和 AAC，自动测试还会用到 `libmp3lame`。新账号须能读取目标分支。

```bash
git clone --branch feat/deterministic-tui-engine https://github.com/LouisLu010/world-execute-me-pv.git
cd world-execute-me-pv
git status -sb
cd tui-engine
test -s public/gpt.png && test -s public/bgm.mp3 && test -s src/data/lyrics.json
npm ci
npx playwright install chromium
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

已有系统 Chromium 时可跳过浏览器安装，改在运行测试与导出的同一终端设置 `export CHROMIUM_PATH=/usr/bin/chromium`，按本机路径调整。若已克隆仓库，先检查 `git status -sb`，再用 `git fetch origin` 和 `git switch feat/deterministic-tui-engine` 切到工作分支。在工作区干净且分支可快进时，用 `git pull --ff-only origin feat/deterministic-tui-engine` 更新。不要在默认分支重新搭建应用。

- `public/gpt.png` 是启动必需的原始设定图。`public/bgm.mp3` 为正式预览和音轨测试必需。`src/data/lyrics.json` 由构建直接导入。当前分支均已跟踪。页面显示 `bgm.mp3` 且 `window.pv.fftAt(16)?.length === 2048` 才能确认已解码。
- `http://127.0.0.1:5173/` 从第 0 秒暂停。空格播放/暂停，左右键逐帧，H 隐藏或恢复 DOM 控件。可拖入本地音轨，`?bgm=0` 跳过自动加载。Monitor 按钮或 FX → Avatar 是独立调试预览。退出 Monitor 或选回 Timeline 恢复正式时间轴。
- `/?t=10.3&scale=2&hud=0` 检查分片与三视图。`/?t=23.5&scale=2&hud=0` 检查四窗与日志。`/?t=6&mode=braille&view=portrait&quality=1&theme=sandbox&scale=2` 检查角色。`/?monitor=1&t=36.2` 检查微组件。
- 从 [14.8 秒](http://127.0.0.1:5173/?t=14.8) 开始播放，或暂停后用 `pv.seek(16.5)`、`pv.seek(21.8)`、`pv.seek(23.5)`、`pv.seek(26.65)` 检查各段。单独检查镜头可用 `/?t=23.5&mode=braille&view=front&crop=wings&zoom=1.15&tiltDeg=-4&overlayBlueprint=0.35`。独立预览和 `scripts/frames.mjs` 支持同名参数，正式时间轴请省略 `mode`。

### 构建、测试与原生 4K 参考帧

另开终端，进入 `tui-engine/` 后执行。`npm test` 会自己构建并在 `127.0.0.1:4173` 拉起生产预览，保持该端口空闲。若只想看构建结果，可单独执行 `npm run preview`。

```bash
npm run build
npm test
npm run frames -- --start 618 --count 1 --scale 2 --out frames/blueprint-4k
npm run frames -- --start 1450 --count 1 --scale 2 --out frames/world-4k
```

导出脚本读取现有 `dist/`。源码或素材有改动就重新构建。`--start` 为绝对帧号，`--count` 为帧数，`--scale 1` 对应 1080p，`--scale 2` 对应 4K。默认 `--start 0 --count 1776 --scale 2 --out frames` 只覆盖第一幕。文件名保留绝对帧号并补至六位，已存在的 PNG 不会被覆盖，重跑请换输出目录。`--audio` 可指定另一份本地音轨驱动画面，合成时也要使用同一音轨。

**画风回归参考**

以下是纯代码快剪版本在 Linux、Node 24.22.3、Chromium 156.0.8078.79 环境导出的原生 PNG。可用 `sha256sum frames/*-4k/*.png` 对照。不同字体、浏览器、解码器或 PNG 编码器可能改变文件哈希，跨环境请同时目检。快剪基线的 34 项测试通过，第一幕在 1080p 和 4K 各取 17 帧，在同一浏览器环境比较真实 FFT 下预览和反向导帧的完整 RGBA。

| 文件 | SHA-256 |
| --- | --- |
| `frames/blueprint-4k/000618.png` | `9287690fcb17a7f11397cfc1192e1134c86da5ee041de1df139e992c66eb5654` |
| `frames/world-4k/001450.png` | `acf8bbca65aedc4f981e348a7e4279afc7908bcf8d99493b1415153218beef65` |

### 导出完整第一幕 1080p60

在 `tui-engine/` 构建后运行，使用空输出目录。逐帧 PNG 需预留数 GB 磁盘空间。

```bash
npm run frames -- --start 0 --count 1776 --scale 1 --out frames/scene1-cuts
ffmpeg -n -framerate 60 -start_number 0 -i frames/scene1-cuts/%06d.png -i public/bgm.mp3 \
  -map 0:v:0 -map 1:a:0 -t 29.6 -c:v libx264 -crf 14 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -movflags +faststart frames/scene1-cuts.mp4
```

### 导出第二幕 1080p60 带声预览

在 `tui-engine/` 执行。使用仓库的 `public/bgm.mp3` 同时驱动 FFT 和合成音轨。第 1782–4445 帧共 2664 帧。若需检查推门的前六帧，从 [29.6 秒](http://127.0.0.1:5173/?t=29.6&hud=0) 播放。

```bash
npm run build
npm run frames -- --start 1782 --count 2664 --scale 1 --out frames/scene2
ffmpeg -n -framerate 60 -start_number 1782 -i frames/scene2/%06d.png \
  -ss 29.7 -i public/bgm.mp3 -map 0:v:0 -map 1:a:0 -t 44.4 \
  -vf scale=out_color_matrix=bt709:flags=accurate_rnd -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -crf 14 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 192k \
  -movflags +faststart frames/scene2.mp4
```

### 导出第三幕 1080p60 带声预览

在 `tui-engine/` 使用空输出目录。第 4452–6203 帧共 1752 帧，时长 29.2 秒。本地运行 `npm run dev` 后可[从交接处预览](http://127.0.0.1:5173/?t=74.1&hud=0)。

```bash
npm run build
npm run frames -- --start 4452 --count 1752 --scale 1 --out frames/scene3
ffmpeg -n -framerate 60 -start_number 4452 -i frames/scene3/%06d.png \
  -ss 74.2 -i public/bgm.mp3 -map 0:v:0 -map 1:a:0 -t 29.2 \
  -vf scale=out_color_matrix=bt709:flags=accurate_rnd -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -crf 14 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 192k \
  -movflags +faststart frames/scene3.mp4
```

### 导出第四幕 1080p60 带声预览

从 [第三幕末尾](http://127.0.0.1:5173/?t=103.4) 播放，或直达 [六次关闭](http://127.0.0.1:5173/?t=111.1)、[三帧留言](http://127.0.0.1:5173/?t=130.5&scale=2) 和 [CRT 白线](http://127.0.0.1:5173/?t=147.55&scale=2&hud=0)。下列命令在 `tui-engine/` 中运行，导出 `[103.5,147.5)` 共 2640 帧。显式传入 `--audio`，使 FFT 与混音使用同一份文件，解码失败时停止导帧。

```bash
npm run build
npm run frames -- --start 6210 --count 2640 --scale 1 --audio public/bgm.mp3 --out frames/scene4
ffmpeg -n -framerate 60 -start_number 6210 -i frames/scene4/%06d.png \
  -ss 103.5 -i public/bgm.mp3 -map 0:v:0 -map 1:a:0 -t 44 \
  -vf scale=out_color_matrix=bt709:flags=accurate_rnd -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -crf 14 -preset veryfast -pix_fmt yuv420p -c:a aac -b:a 192k \
  -movflags +faststart frames/scene4.mp4
```

严格按歌词区间导出时，最后一帧是 8849，CRT 仍在收束。要看完整交接，在新的输出目录把 `--count` 改为 `2646`，把 `-t` 改为 `44.1`，得到第 6210–8855 帧。合成整曲时避免重复拼入这六帧。

### 导出带声片段

先完成构建。下例覆盖 `[14.8, 16.8)`，首帧 888，末帧 1007。音频输入前的 `-ss 14.8` 与图像序列的 `-start_number 888` 对齐。

```bash
npm run frames -- --start 888 --count 120 --scale 1 --out frames/drop-1080
ffmpeg -n -framerate 60 -start_number 888 -i frames/drop-1080/%06d.png \
  -ss 14.8 -i public/bgm.mp3 -map 0:v:0 -map 1:a:0 -t 2 \
  -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a aac -b:a 192k \
  -movflags +faststart frames/drop-1080.mp4
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration \
  -of json frames/drop-1080.mp4
```

实测为 1920×1080、60/1 fps、120 帧，H.264 视频与 AAC 音轨各 2.000 秒。要覆盖任意 `[a,b)`，取 `start = ceil(a × 60)`、`count = ceil(b × 60) - start`，将 `-start_number` 设为 `start`，`-ss` 设为 `start / 60` 秒，`-t` 设为 `count / 60` 秒。对于未落在整帧上的片尾，另行核对音频裁切。预览浏览器可以跳帧，离线脚本逐帧等待 PNG 写入。

<a id="rules"></a>

## 6. 给接手 AI 的工作约束

1. **先核对分支和任务范围。** 从本分支最新提交继续。先读本文及目标源码，检查 `git status -sb`。一次只改用户指定模块和必要的接线、测试。保留未提交工作，禁止顺手重构已验收底座或替换现有调色板。
2. **对比基线再交付。** 固定浏览器、字体、音轨、配置和分辨率。先跑目标段，再检查切点前一帧、当帧、后一帧和一处未改动场景。改变角色、镜头或合成时同时检查 1080p 和 4K，比较同一 `t`、同一 FFT 在顺序、乱序和反向采样时的 RGBA。
3. **保留绘制契约。** 角色只走代码重绘，HUD 在桌面变换之后合成，禁止渲染依赖墙钟、上次播放状态或非确定性随机数。保留显式 FFT、调试预览、`__ready`、`__initError` 和无 HUD 导出入口。
4. **不要扩大交付范围。** 不改 `main`、`gpt-history-pv`、已有构建入口或部署。未经明确授权不合并、发布、上传新曲目、视频帧源或其他第三方素材。Vite 会把 `public/` 复制到 `dist/`，不要把本地预览构建公开发布。
5. **交付可复验的结果。** 列出改动路径、时间段、已跑测试与未验证项，提供**该段可复制的预览 URL、逐帧导出及合成命令**。涉及接口变更时同步核对本文。若执行推送，用 `git ls-remote --heads origin feat/deterministic-tui-engine` 对照本地 `git rev-parse HEAD`，仅在一致时报告已推送。
