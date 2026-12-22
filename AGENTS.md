# TUI PV 开发约束

先读根目录 [HANDOFF.md](HANDOFF.md)，再核对目标源码。当前工程在 `feat/deterministic-tui-engine` 分支的 `tui-engine/`，从该目录运行 npm 命令。

- 只改本次任务需要的模块及接线。保护已验收的 `sandbox` 分层配色、等宽字体、锐度和 CRT 后期。不要全局替换背景色。
- 画面由绝对时间、FFT 和固定配置决定。使用引擎的 `prng`，渲染路径禁用 `Date.now()`、`Math.random()` 及前帧累加。
- 主角通过 `AvatarRenderer` 重绘，禁止直接贴原始素材。顶栏、TOKENIZER 和 OPS 保持在 Zoom Out 与 `tilt3D` 之外。顶栏文案保持紧凑。
- 验收时检查目标段和相邻拍点，给出对应的预览及渲染命令。明确哪些验证实际执行过。
- 保留其他分支、原有入口和部署。未经用户明确授权不合并、发布或提交新音轨与第三方素材。
