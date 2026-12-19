# 洛谷 AI 陪练 / Luogu AI Coach

一个 Chrome 扩展（Manifest V3）：在洛谷题目页或 IDE 页面里点一下，把**题面**和你**自己写的代码**一起发给大模型，让它只讲思路、挑错、查边界，**不给可以直接提交的 AC 代码**。

面向准备 CSP-J/S 的初中生 / 刷题党。

## 功能

- 自动抓题面：兼容洛谷新版页面和旧版 `article section` 结构，抓不到就整段兜底
- 自动抓代码：依次尝试 Monaco、CodeMirror 5/6、Ace、textarea；在 iframe 里也能读（`world: "MAIN"` 桥接）
- 抓不到代码时可以手动粘贴一次，之后一直用
- 页面右下角浮窗，流式输出，支持四个快捷提问：帮我找错 / 给我思路 / 检查边界 / 算复杂度
- 快捷键 `Alt+A` 开合面板，`Enter` 发送，`Shift+Enter` 换行（输入法选字时的 Enter 不发送）
- 设置页可切换服务商：内置 DeepSeek、OpenRouter，也可以填自定义的 OpenAI 兼容接口；每家的 API Key 分开保存
- 填好 Base URL 和 API Key 后自动请求 `/models` 拉取可用模型，支持下拉选择、输入关键词筛选和手动刷新，拉取失败也能手填模型名
- 纯 OpenAI 兼容协议，换 baseUrl 和模型名就能接智谱 / 阿里百炼 / OpenRouter / DeepSeek 等

## 安装（未打包扩展）

1. 打开 `chrome://extensions`
2. 右上角打开「开发者模式」
3. 点「加载未打包的扩展程序」，选择本文件夹
4. 装好后点扩展的「详情」→「扩展程序选项」，或者打开
   `chrome-extension://<扩展ID>/options.html`

## 配置

在设置页先选服务商，再确认模型名和 API Key，然后点「保存设置」或「测试连接」：

| 服务商 | Base URL | 默认模型 |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenRouter | `https://openrouter.ai/api/v1` | `qwen/qwen3-coder:free` |
| 自定义 | 自己填到 `/v1` 或 `/v4` 这一层 | 自己填，例如 `glm-4-flash` |

- 内置服务商的 Base URL 固定，模型名仍可修改（比如换成 OpenRouter 上其他的 `:free` 模型）。
- 选择「自定义」时可以填任意 OpenAI 兼容接口；扩展会自己拼 `/chat/completions`，别把 `/responses` 之类的路径写进 Base URL，否则会 404。
- 填好 API Key（自定义服务商还需要填 Base URL）后，会自动 GET `<Base URL>/models` 拉取可用模型；点模型名右侧箭头可以选择，直接输入可以筛选，也可以点「刷新可用模型」重新拉取。拉取失败不影响手动填写模型名。
- 每个服务商的模型名和 API Key 分开记住，切换服务商不会覆盖另一家的配置。旧版配置会自动放进「自定义」里保留。

**推理型模型也能用**（`deepseek-r1`、`glm-4.5-flash`、`GLM-Z1` 这类）：它们把思考过程放在 `reasoning_content` / `reasoning` 字段里，正文可能很晚才出现。扩展会同时读这几个字段，思考过程在气泡里折叠显示，点一下就能展开。这类模型更慢也更费 token，如果只回了思考、没有正文，把「最大回复 token」调大即可。

**思考强度**：设置页里可以选「按模型默认 / 少思考 / 关闭思考」。选中后会往请求里加 OpenRouter 的 `reasoning` 参数，只对 `openrouter.ai` 生效（其他 OpenAI 兼容接口收到未知字段可能报错，所以不发）。对 `z-ai/glm-5.3:free`、Nemotron 这类支持思考开关的模型，调低或关掉思考会明显变快。

## 安全说明

- **本仓库不含任何 API Key**。代码里 `apiKey` 的默认值是空字符串，key 只存在你浏览器的 `chrome.storage.local` 里，不会上传到别处，也不会进仓库。
- 扩展申请的 `host_permissions` 包含 `https://*/*` 和 `http://*/*`，因为要调各家模型的接口，也方便接本地或 HTTP 的自定义服务。如果你只想接某一家，可以把它改成那家的域名。
- 抓到的题面和代码会直接发给你配置的模型服务商，选服务商时自己权衡。

## 已知限制

- 未登录洛谷时拿不到 IDE 里的代码（编辑器要靠登录态渲染），这时用「手动粘贴代码」。
- 代码是按编辑器 API 读的原文本，虚拟滚动的编辑器（只渲染可视行的）可能读不全，优先用洛谷自带 IDE。
- 模型回复质量取决于你选的模型，小模型偶尔会误解题意。

## 文件结构

```
manifest.json     # MV3 清单
background.js     # service worker，负责调模型 + 流式转发
content.js        # 页面浮窗 UI、题面抓取、渲染
page-bridge.js    # 主世界桥接，读编辑器真实内容
options.html/js   # 设置页
```

## License

MIT