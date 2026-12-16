---
name: 洛谷 AI 陪练
description: 软萌但不喧宾夺主的洛谷刷题陪练界面
colors:
  primary: "#3977bd"
  primary-hover: "#2c639f"
  ink: "#203752"
  muted: "#5c7188"
  sky: "#e8f2fc"
  cloud: "#f6faff"
  paper: "#ffffff"
  field: "#f8fbfe"
  line: "#d4e2ef"
  success: "#28785b"
  danger: "#a94750"
  chip-ink: "#41617f"
typography:
  headline:
    fontFamily: "PingFang SC, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "23px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "PingFang SC, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.01em"
  body:
    fontFamily: "PingFang SC, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: "0em"
  label:
    fontFamily: "PingFang SC, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.6
    letterSpacing: "0em"
rounded:
  sm: "11px"
  md: "14px"
  lg: "18px"
  xl: "22px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "22px"
  xl: "42px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-ghost:
    backgroundColor: "{colors.cloud}"
    textColor: "{colors.chip-ink}"
    rounded: "{rounded.pill}"
    padding: "7px 10px"
  input-field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  chip-quick:
    backgroundColor: "{colors.cloud}"
    textColor: "{colors.chip-ink}"
    rounded: "{rounded.pill}"
    padding: "7px 4px"
  card-section:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "23px"
  pet-badge:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    size: "40px"
---

# Design System: 洛谷 AI 陪练

## Overview

**Creative North Star: "陪练小屋"**

界面是一只住在洛谷角落的小型陪练伙伴，而不是通用 AI 聊天模板。奶白与雾蓝承担主要区域，猫爪只在需要陪伴和反馈的时刻出现；题面、代码和回复始终是视觉主角。

可爱通过柔和形状、亲近文案和一个思考动作表达，不依赖emoji、装饰插画或复杂材质。浮窗与设置页共享同一套颜色、控件和状态语言，在刷题时保持清楚、安静、可恢复。

**Key Characteristics:**
- 猫爪伙伴承担状态反馈，不抢占正文。
- 奶白云层、雾蓝区域与深海蓝文字形成稳定识别。
- 圆润控件配合清晰边界，避免幼稚和过度柔软。
- 空、忙、错、成功都有明确下一步。

## Colors

以雾蓝为主色、奶白为工作区，状态色只在承载意义时出现。

### Primary
- **陪伴蓝**（#3977bd）：浮球、主按钮、伙伴徽章和关键焦点。
- **深海蓝**（#203752）：正文与主要标题。
- **雾蓝**（#e8f2fc）：顶部区域、提示区和伙伴底色。

### Neutral
- **云层**（#f6faff）：对话工作区与页面背景。
- **纸白**（#ffffff）：回复、输入区和设置分组。
- **雾线**（#d4e2ef）：控件和分区的完整边界。

### Named Rules

**The Companion Rule.** 主蓝用于可以行动或代表伙伴的元素，不大面积染满正文阅读区。

**The Meaningful State Rule.** 绿色只表示已读取或成功，珊瑚色只表示需要注意或失败，不能替代正文说明。

## Typography

**Display / Body / Label Fonts:** PingFang SC、Microsoft YaHei、Segoe UI 与系统无衬线回退；代码使用 Cascadia Code、JetBrains Mono 或 Consolas。字体承担清晰阅读，不用等宽字体装饰普通界面文字。

### Hierarchy

- **Headline**（700，23px，1.3）：设置页产品标题。
- **Title**（700，14px，1.25）：浮窗标题与分组标题。
- **Body**（400，13px，1.75）：AI 回复和主要对话内容。
- **Label**（600，12.5px，1.6）：字段标签与紧凑控件。

## Layout

桌面浮窗宽 430px、高 600px，固定在右下；顶部为伙伴和工具，其下为抓取状态，中部对话，底部快捷动作与输入。设置页最大宽 940px，主配置与 250px 提示栏并列；760px 以下改为单列，520px 以下收紧边距并将预设改为单行。

## Elevation & Depth

浮层使用一次环境阴影，内容分组只使用完整边框，不叠加边框与宽厚阴影。

**Shadow Vocabulary**
- `0 24px 64px rgba(32,55,82,.26)`：聊天浮窗。
- `0 12px 30px rgba(39,76,116,.28)`：悬浮猫爪按钮。
- `0 10px 24px rgba(39,76,116,.18)`：设置页伙伴徽章。

## Shapes

小控件圆角 11px，伙伴徽章 14px，内容分组 18px，主浮窗 22px；快捷动作和状态标签使用胶囊形。圆角服务于亲近感，输入区与正文仍保持规整对齐。

## Components

**Buttons.** 主按钮为陪伴蓝底、纸白文字，悬停加深并轻微上移；禁用态降低不透明度且不再移动。次按钮使用云层底与完整雾线边界。

**Inputs.** 浅蓝灰底、11px 圆角、清晰 caret；聚焦时边框加深并出现低透明焦点环， placeholder 与正文均保持可读对比度。

**Quick Chips.** 四个快捷提问等宽排列，在窄空间保持单行；悬停只改变底色与边界，不跳动布局。

**Pet Badge.** 统一爪印 SVG、蓝色圆角徽章和状态点。思考时仅爪印缓慢摆动，生成状态同时由文字与圆点表达。

**Conversation.** AI 回复使用纸白气泡与小伙伴头像，用户回复使用主蓝气泡；代码块使用深海蓝底，正文不使用渐变文字。

**Status Pills.** 题目、代码与题面状态使用图标加文字。代码未读到时同时给出珊瑚色提示和手动粘贴入口。

## Do's and Don'ts

### Do:

- **Do** 让猫爪承担思考、成功和读取失败等状态反馈。
- **Do** 使用奶白（#f6faff）与雾蓝（#e8f2fc）区分工作区和提示区。
- **Do** 保持 AI 正文至少 13px、1.75 行高。
- **Do** 为键盘焦点保留清晰焦点环，并尊重 reduced-motion。

### Don't:

- **Don't** 用emoji或 Unicode 符号代替工具图标。
- **Don't** 使用紫色渐变、玻璃拟态或霓虹光效取代现有世界。
- **Don't** 让伙伴装饰挤压对话、代码或输入区域。
- **Don't** 只依赖颜色表达抓取失败、连接错误或保存成功。
