# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

准备 CSP-J/S 的初中生和洛谷刷题用户；主要用户秋末在 Chrome 的洛谷题目页或 IDE 页面中阅读题面、编写 C++，并需要即时讲解与调试建议。

## Product Purpose

把当前洛谷题面和用户自己的代码一起交给用户配置的模型，在页面内返回思路、具体错因、边界检查和复杂度分析，帮助用户理解并自己完成题目，而不是直接获得可提交的 AC 代码。

## Positioning

助手直接嵌入正在刷题的洛谷页面，同时携带当前题面与用户代码；默认教练提示词限制完整答案，只给方向、伪代码和至多三行关键片段。

## Operating Context

Chrome Manifest V3 扩展；洛谷新版 columba 页面、旧版 article 页面及登录后的 IDE 编辑器；用户通过右下角浮球或 Alt+A 打开面板，通过 Enter 发问、Shift+Enter 换行。代码自动读取失败时可手动粘贴。

## Capabilities and Constraints

- 保留题面与代码采集、手动粘贴、流式回复、四个快捷提问、Alt+A、Enter 发送 / Shift+Enter 换行和 API 配置行为。
- 模型服务采用 OpenAI 兼容的 `/chat/completions`；API Key 只存于 Chrome 本地存储，不写入源码。
- 题面和代码会发送给用户选择的模型服务商；未登录或编辑器不可读时可能抓不到代码。
- 回复必须适合初中生理解，不输出可直接提交的完整 AC 代码。
- 本次仅重做悬浮按钮、聊天面板、粘贴弹窗和设置页的视觉、排版、状态反馈与动效，不改变功能逻辑。

## Brand Commitments

产品名为「洛谷 AI 陪练」，保留猫爪 `🐾` 识别符号。用户明确选择 4B「软萌桌宠 · 陪练小屋」：柔和雾蓝、奶白或深灰底色；宠物只承担思考、找到问题、读取失败等状态反馈；对话轻快，按钮与气泡圆润，装饰不得挤压正文空间。设置页与页面内界面保持同一世界。

## Evidence on Hand

现有可运行源码：`content.js`、`options.html`、`options.js`、`background.js`、`page-bridge.js`、`manifest.json`；产品功能与限制见 `README.md`。无外部品牌图片或必须使用的商业素材。

## Product Principles

- 读题和写代码是主任务，陪练不能遮挡或打断。
- 先让用户知道当前抓到了什么，再看模型回答。
- 给思路与具体修改方向，不替用户完成整题。
- 可爱只用于降低挫败感和表达状态，信息可读性优先。
