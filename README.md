# 洛谷 AI 陪练 / Luogu AI Coach

一个 Chrome 扩展（Manifest V3）：在洛谷题目页或 IDE 页面里点一下，把**题面**和你**自己写的代码**一起发给大模型，让它只讲思路、挑错、查边界，**不给可以直接提交的 AC 代码**。

面向准备 CSP-J/S 的初中生 / 刷题党。

## 功能

- 自动抓题面：兼容洛谷新版页面和旧版 `article section` 结构，抓不到就整段兜底
- 自动抓代码：依次尝试 Monaco、CodeMirror 5/6、Ace、textarea；在 iframe 里也能读（`world: "MAIN"` 桥接）
- 抓不到代码时可以手动粘贴一次，之后一直用
- 页面右下角浮窗，流式输出，支持四个快捷提问：帮我找错 / 给我思路 / 检查边界 / 算复杂度
- 快捷键 `Alt+A` 开合面板，`Ctrl+Enter` 发送
- 纯 OpenAI 兼容协议，换 baseUrl 和模型名就能接智谱 / 阿里百炼 / OpenRouter / DeepSeek 等

## 安装（未打包扩展）

1. 打开 `chrome://extensions`
2. 右上角打开「开发者模式」
3. 点「加载未打包的扩展程序」，选择本文件夹
4. 装好后点扩展的「详情」→「扩展程序选项」，或者打开
   `chrome-extension://<扩展ID>/options.html`

## 配置

在设置页填三项，然后点「测试连接」：

| 字段 | 说明 |
|---|---|
| Base URL | 填到 `/v1` 或 `/v4` 这一层，扩展会自己拼 `/chat/completions` |
| 模型名 | 例如 `glm-4-flash` |
| API Key | 你的 key |

> **别把 `/responses` 之类的路径塞进 Base URL**，那是另一套协议，会 404。

常见服务商：

| 服务商 | Base URL | 模型 |
|---|---|---|
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash`（免费） |
| 阿里百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3-coder-flash` |
| OpenRouter | `https://openrouter.ai/api/v1` | `qwen/qwen3-coder:free` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |

**别用推理型模型**（`glm-4.5-flash`、`deepseek-r1`、`GLM-Z1` 这类）：正文会写进 `reasoning_content`，`content` 是空的，面板一片空白。

## 安全说明

- **本仓库不含任何 API Key**。代码里 `apiKey` 的默认值是空字符串，key 只存在你浏览器的 `chrome.storage.local` 里，不会上传到别处，也不会进仓库。
- 扩展申请的 `host_permissions` 包含 `https://*/*`，因为要调各家模型的接口。如果你只想接某一家，可以把它改成那家的域名。
- 抓到的题面和代码会直接发给你配置的模型服务商，选服务商时自己权衡。

## 已知限制

- 未登录洛谷时拿不到 IDE 里的代码（编辑器要靠登录态渲染），这时用「📋 手动粘贴代码」。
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