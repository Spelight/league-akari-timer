---
name: Akari Analyzer
description: 独立分析窗口的既有视觉约定
colors:
  primary-light: '#18a058'
  primary-dark: '#63e2b7'
  workspace-accent: '#729be8'
  connection-online: '#57b895'
  report-positive-light: '#268573'
  report-positive-dark: '#64c9ad'
  report-negative-light: '#b96445'
  report-negative-dark: '#eaa386'
  background-light: '#f3f3f4'
  background-dark: '#141416'
  text-light: 'rgba(0, 0, 0, 0.86)'
  text-dark: 'rgba(255, 255, 255, 0.86)'
  surface-light: 'rgba(247, 248, 250, 0.95)'
  surface-dark: 'rgba(20, 20, 22, 0.95)'
  muted-surface-light: 'rgba(229, 231, 235, 0.9)'
  muted-surface-dark: 'rgba(31, 31, 35, 0.88)'
typography:
  body:
    fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif"
    fontSize: '14px'
  welcome:
    fontSize: '30px'
    fontWeight: 650
  brand:
    fontSize: '20px'
    fontWeight: 650
  panel-title:
    fontSize: '24px'
    fontWeight: 650
  player-title:
    fontSize: '18px'
    fontWeight: 600
  conclusion:
    fontSize: '28px'
    fontWeight: 650
    lineHeight: 1.35
    letterSpacing: '-0.02em'
  report-body:
    fontSize: '13px'
    lineHeight: 1.85
  label:
    fontSize: '13px'
    fontWeight: 600
  metadata:
    fontSize: '11px'
rounded:
  control: '3px'
  tag: '2px'
  dimension-row: '6px'
  saved-player: '8px'
  filters: '12px'
  report: '14px'
spacing:
  list-gap: '8px'
  control-gap: '10px'
  action-gap: '12px'
  filter-gap: '16px'
  sidebar-gap: '20px'
  report-gap: '24px'
components:
  button-primary-light:
    backgroundColor: '{colors.primary-light}'
    textColor: '#fff'
    rounded: '{rounded.control}'
    padding: '0 14px'
    height: '34px'
  button-primary-dark:
    backgroundColor: '{colors.primary-dark}'
    textColor: '#000'
    rounded: '{rounded.control}'
    padding: '0 14px'
    height: '34px'
  saved-player:
    backgroundColor: 'transparent'
    rounded: '{rounded.saved-player}'
    padding: '13px 14px'
  filter-container:
    rounded: '{rounded.filters}'
    padding: '20px'
  report-container:
    rounded: '{rounded.report}'
    padding: '24px'
---

# Design System: Akari Analyzer

## Overview

**Creative North Star: "查询与证据阅读"**

此文档只记录 `src/renderer/src-analyzer-window/` 的当前实现，以及该窗口实际复用的分析报告视觉。它是对既有界面的整理，不为整个 League Akari 项目定义新的品牌。主题、控件与报告均沿用已有来源。

界面以紧凑控件完成查询，以留白、标题和分隔线组织较长的分析报告。窗口壳保持低对比度；颜色用于操作、当前玩家、连接状态和对位表现。游戏图像仅出现在已有的英雄小图中。

**Key Characteristics:**

- 顶部状态栏、左侧查询与报告列表、右侧报告阅读区。
- 共享浅深主题，低对比度表面与细分隔线。
- 结论、图表、维度与单场证据按层次展开。
- 原生语义与 Naive UI 控件并用，保留可见键盘焦点。

事实来源：本目录的 `App.vue`、`styles.css`、`Providers.vue`、`MatchDrawer.vue`；
共享的 `src/renderer-shared/components/player-strength/`、
`src/renderer-shared/assets/css/theme-system.css` 和
`src/renderer-shared/theme/naive-ui.ts`。
Naive UI 控件尺寸来自项目当前依赖的默认主题。共享实现仍是后续变更的源头。

## Colors

经典浅深主题使用中性背景，窗口导航辅以淡蓝色，分析中的正负表现使用独立的语义色。

### Primary

- `primary-light` / `primary-dark`：查询、开始分析等 Naive UI 主操作。当前入口使用 `naive-ui.ts` 中的经典主题覆盖，主色保留 Naive UI 的绿色。
- `workspace-accent`：标题图标、欢迎图标、已选玩家边框以及窗口的默认键盘焦点。已选背景取该色的低透明度混合值。

### Secondary

- `connection-online`：已连接状态的小圆点；旁边仍有状态文字。
- `report-positive-*` / `report-negative-*`：维度条中的领先与落后，以及相关提示。表现词与数据继续显示，颜色不独立承担含义。

### Neutral

- `background-*` / `text-*`：来自共享主题的窗口底色与正文色。
- `surface-*`：筛选区、报告容器和列表悬停表面。
- `muted-surface-*`：维度行、证据行的选中表面与图表轨道。
- 次级文字、边框和图表网格由当前正文色与背景色混合。壳层的次级文字使用正文占比 72%，报告正文旁注使用 73%，报告分隔线使用正文色 14% 与透明色混合。

**The Shared Theme Rule.** 沿用共享 CSS 变量和 Naive UI 主题入口；主题状态位于根元素的 `data-theme`、`data-theme-id` 与 `color-scheme`，不以 `.dark` 类为依据。

## Typography

窗口根节点声明使用 Segoe UI、Microsoft YaHei 与无衬线回退。Naive UI 控件保留其主题中的字体设定；本窗口没有新增展示字体。

前言中的字号角色对应现有声明。品牌标题与分析标题采用略重字重，玩家名较小，报告结论最大。报告说明使用 `report-body`，行长上限为 74ch；分析页说明上限为 64ch，欢迎说明上限为 52ch。

表格与报告的数值使用等宽数字特性。列表玩家名保持单行省略，报告区玩家标题允许任意位置换行。小号元信息用于服务器、保存时间、样本说明和版本，不替代主要操作标签。

## Layout

顶部横栏高 74px，横向内边距 28px；品牌位于左侧，连接状态与主题切换位于右侧。下方工作区使用占满剩余视口高度的两列网格，左列 270px，右列允许收缩。

侧栏纵向排列查询表单、错误提示、已保存报告列表和本地存储说明。侧栏本身可滚动；报告区独立滚动，内边距为上 28px、左右 36px、下 60px，并保留稳定滚动条槽。切换玩家后报告区回到顶部，打开的单场抽屉关闭。

当视口不宽于 1100px，左列收至 230px，报告内边距改为上 24px、左右 22px、下 50px，侧栏改为上下 24px、左右 16px。当前实现保留桌面双列工作区。

报告组件按自身宽度调整：950px 及以下时筛选变为两列、日期占满一行，双队列报告变为纵向排列；550px 及以下时进一步收紧筛选内边距与标题。单份报告在 450px 及以下时精简维度行辅助列和部分说明，表格保留横向滚动。

单场抽屉宽度为 `min(980px, viewport - 40px)`。队伍表格保留 650px 横向阅读宽度，使用表内滚动。

**The Independent Scroll Rule.** 长报告和长玩家列表各自滚动，选择另一位玩家时从其报告起点阅读。

## Elevation & Depth

窗口壳、查询列表、筛选区与报告卡片没有自定义投影。深度由相近表面色、细分隔线、选中边框和浮层遮罩建立。抽屉、弹出说明、选择菜单与对话框继续使用 Naive UI 的主题与浮层行为；本窗口没有另建阴影或动效尺度。

## Shapes

容器采用柔和圆角，细小控件保持较紧的转角；前言中的圆角角色对应实际使用位置。连接状态为小圆点，图表轨道为窄圆角条，英雄图为方形小图。分隔线用于标题、报告分节和数据行，避免把每条数据包成独立卡片。

## Components

### Buttons

主要操作使用 Naive UI primary；“分析自己”和取消使用默认按钮；顶部主题切换使用 quaternary；刷新、计算方法、证据与清除操作使用 text。悬停、按下、禁用与加载反馈继承当前 Naive UI 主题。普通按钮采用标准中号，欢迎页行动按钮采用 large。

窗口默认 `:focus-visible` 使用淡蓝色外轮廓（2px，偏移 3px）；维度行和报告说明展开控件使用报告正向色的焦点轮廓。保留这些焦点反馈，避免只靠悬停表达交互。

### Inputs / Fields

查询使用带可见标签、清除按钮和占位文本的 Naive UI 输入框。筛选区复用选择框、数字输入和日期范围选择。标签置于输入上方；数量允许从 1 场开始，现有快捷值是辅助入口。连接不足时通过现有禁用态与旁边说明展示限制。

### Navigation

保存的玩家是实际按钮，纵向呈现玩家名、服务器与场次、更新时间。悬停使用共享表面；当前项使用淡蓝边框与浅蓝透明填充，并通过 `aria-current` 标记。列表间距使用 `list-gap`，行内信息间距为 5px。

### Chips

报告标题旁的实验模型标签使用小号、无边框的 Naive UI Tag。它是辅助状态说明，不具有选中或导航行为。

### Cards / Containers

筛选容器与报告容器共用主题表面，各自使用前言中的圆角和内边距。报告内部用标题、分隔线与段间留白组织内容，不额外套入卡片。窄容器规则由共享报告组件负责。

### Analysis and Evidence

结论下保留样本数、覆盖率与说明。区间轨道、趋势线、维度条和文字证据继续来自共享分析组件：趋势基线采用虚线，表现采用实线；维度行可点击并保留文字判断和对应指标。

战绩表中的单场证据可以展开，再进入十人战绩抽屉。抽屉按队伍分表，下方显示该场指标证据；加载与暂不可用状态使用现有提示和重试操作。方法说明、样本说明与报告内容保持一致，不把少量样本包装为额外保证。

## Do's and Don'ts

### Do:

- **Do** 在窗口壳与报告组件之间复用当前共享主题来源。
- **Do** 保留当前玩家的可见选中态，以及键盘焦点和文字状态。
- **Do** 让长列表、长报告和宽表格在各自区域滚动。
- **Do** 保留结论旁的样本、覆盖率与计算说明。
- **Do** 在较窄窗口内沿用现有的筛选换列和报告堆叠规则。

### Don't:

- **Don't** 将本目录的窗口约定推广为整个项目的新品牌规范。
- **Don't** 将图表的语义色直接替换成导航选中色。
- **Don't** 以纯色块替代连接、选中或表现判断的文字含义。
- **Don't** 为已有报告分节再添加重复卡片和装饰投影。
