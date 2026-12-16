---
version: 1
slug: "content-js"
primary_target: "content.js"
related_targets: ["options.html"]
---

# 洛谷 AI 陪练 · 4B 全界面重做

- Scope / mode: 悬浮按钮、聊天面板、粘贴代码弹窗、设置页；Operate。
- Audience / job: CSP-J/S 初中生在洛谷看题、写 C++ 时，确认上下文已抓取并获得思路或改错建议。
- Proof / states: 当前题号、题面与代码抓取状态；空对话、流式生成、成功、API 错误、代码读取失败、手动粘贴、设置保存与连接测试。
- Constraints: 保留现有 DOM 事件契约、快捷键、采集与请求逻辑；猫爪只作状态反馈；430px 左右桌面浮窗并适配窄屏；设置页与浮窗统一。

## Direction contract

THESIS: 一个住在洛谷角落的小型陪练伙伴，而不是通用紫色 AI 聊天模板；可爱服务状态，阅读优先。

OWN-WORLD: 奶白云层与雾蓝主色，深海蓝正文，珊瑚色只作提醒；圆润但不幼稚的双层浮窗、软边按钮、猫爪呼吸与思考表情。

STORY: 用户打开面板就知道当前题目、代码是否读到；选择快捷动作或提问，看到伙伴思考并阅读结构化回复；失败时有明确下一步。

FIRST VIEWPORT: 右下浮球；展开后顶部为伙伴与题号，其下为抓取状态胶囊，中部为对话与空态引导，底部为四个快捷动作和输入发送区。主行动始终是输入并发送。

FORM: seed: none (pinned) — “首先npx impeccable update，然后进行4B”；4B 指「软萌桌宠 · 陪练小屋」，范围 B 为全部界面统一重做。

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
