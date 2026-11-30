---
name: League Akari Review
description: 继承桌面主题的赛后阅读界面，以真实对比、历史分布和经济时间线组织证据。
colors:
  self-light: '#087d72'
  self-dark: '#6bd6c4'
  enemy-light: '#b54759'
  enemy-dark: '#ee9aa6'
  objective-light: '#947026'
  objective-dark: '#d5b875'
  surface: 'var(--la-card-surface-95)'
  text: 'var(--la-color-text-primary)'
  muted: 'color-mix(in srgb, var(--la-color-text-primary) 72%, var(--review-surface))'
  grid: 'rgb(var(--la-card-border-rgb) / 0.12)'
typography:
  result:
    fontSize: '26px'
    fontWeight: 700
    letterSpacing: '-0.02em'
  readout:
    fontSize: '28px'
    fontWeight: 600
  section-title:
    fontSize: '18px'
    fontWeight: 600
    lineHeight: 1.4
  finding-title:
    fontSize: '14px'
    fontWeight: 600
    lineHeight: 1.5
  metric-value:
    fontSize: '17px'
    fontWeight: 600
  label:
    fontSize: '12px'
rounded:
  chart-track: '2px'
  quartile-band: '3px'
  matchup-icon: '8px'
  hero-icon: '12px'
  section: '14px'
spacing:
  controls: '12px'
  report-stack: '16px'
  text-detail: '20px'
  section-detail: '24px'
  chart-columns: '28px'
components:
  report-section:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.section}'
    padding: '26px 28px'
  report-summary:
    backgroundColor: 'transparent'
    rounded: '0'
    padding: '4px 0 8px'
  metric-value:
    typography: '{typography.metric-value}'
  hero-icon:
    rounded: '{rounded.hero-icon}'
    width: '64px'
    height: '64px'
  matchup-icon:
    rounded: '{rounded.matchup-icon}'
    width: '42px'
    height: '42px'
---

# Design System: League Akari Review

## Overview

**Creative North Star: "可核对的赛后阅读页"**

本说明仅约束复盘目录的现有界面。视觉权威来自应用主题、Naive UI 与 ChampionIcon；复盘图表增加局部语义色，不另建全应用品牌或字体。源实现为 `ReviewCenter.vue`、`ReviewReport.vue`、`charts/*.vue` 与 `charts/model.ts`，产品边界见同目录 `PRODUCT.md`。

页面采用克制的桌面阅读密度：玩家、结果与 KDA 建立上下文，紧凑概览呈现已有结论，展开内容承载证据，后续分区支持对位比较、历史比较与录像时间定位。图形始终伴随数值、标签或说明，保留资料不足的可见状态。

**Key Characteristics:**

- 继承应用的浅色、深色与具体主题，使用已有控件和英雄头像。
- 青绿与珊瑚红标识双方，并以文字、实线和虚线补充区分。
- 概览简短，证据与次要明细按需展开。
- 展示原始指标、历史分布和真实采样时间。

## Colors

局部图表使用明确的双方色；背景、正文、网格与控件继续随应用主题变化。frontmatter 记录实际值，运行时以组件 CSS 变量和应用主题为准。

### Primary

- **青绿**：`self-light` / `self-dark` 对应 `--review-self`，用于所选玩家、胜利文字、本局历史点和己方团队经济领先部分。

### Secondary

- **珊瑚红**：`enemy-light` / `enemy-dark` 对应 `--review-enemy`，用于对位玩家、失败文字和己方团队经济落后部分。

### Tertiary

- **金褐**：`objective-light` / `objective-dark` 对应 `--review-objective`，仅标识经济图的目标事件菱形。

### Neutral

- **主题表面**：`surface` 继承应用卡片表面；图表标记的描边与镂空也使用该表面色。
- **主题正文**：`text` 用于正文、历史中位线和采样时刻。
- **次级文字**：`muted` 用于说明、图例辅助文字、时间和轴标签；不依赖固定灰色。
- **轻网格**：`grid` 用于边框、图表网格、分隔线和未填充轨道。

**The 双重识别 Rule.** 双方不能仅靠颜色区分。雷达保留己方实线、对方虚线，比较栏保留左右归属及文字标签，经济图保留正负号和零线。

主题依据根元素 `data-theme` / `data-theme-id`，不用 `.dark` 类。局部三种语义色按浅/深模式切换，其余颜色通过 `theme-system.css` 继承；不要将经典浅/深主题的背景值硬编码到复盘组件。

## Typography

字体继承应用与 Naive UI；本目录不设置新字体族。报告统一使用等宽数字特性 `tabular-nums`，便于比较数据和时间。正文行高为 (1.65)，段落行高为 (1.75)，说明段落最大行长为 (75ch)。

结果文字使用 `result`，KDA 和经济差读数使用 `readout`，分区标题使用 `section-title`，证据小标题使用 `finding-title`，比较数值使用 `metric-value`。标签使用 `label`；采样数量和事件辅助信息为 (11px)，历史轨道端点为 (10px)。这些小字号只承担辅助信息，关键数值与状态必须另有清晰文本。

报告模式下中心页标题收至 (22px)，隐藏重复副标题。玩家名可换行，对位两侧长名字使用省略号；不要让名字挤压指标轨道。

## Layout

中心页使用单列滚动容器，最大内容宽度 (1100px)，内边距 (24px 28px 48px)。报告各块按 `report-stack` 间距排列。身份区左侧为英雄头像、胜负与玩家信息，右侧为 KDA；玩家与全局/前期/中期/后期选择紧接其后。

概览不增加卡片底色或外框，以自动适应的列展示重点，每列最小宽度 (240px)，列间距使用 `chart-columns`。证据默认为折叠内容，建议保留在概览可见位置。其余内容按原有顺序组织：对位、事件片段、训练重点（如有）、历史、经济曲线、书签和维度证据。

标准分区采用 `report-section`。对位身份条为左右对称的三列结构，中间保留 VS；雷达和数值栏宽度比例为 (0.9 : 1.1)，最小宽度分别为 (270px / 300px)。历史行在宽窗中为指标名、分布、近期/更早中位数三列，宽度分别为 (145px / 弹性 / 165px)。经济图铺满分区，事件轨道位于主曲线下方。

响应式规则依据 CSS 视口宽度，不能误当成图表容器断点：

- 不超过 (1050px)：历史行收为两列，近期/更早中位数放到分布下方。
- 不超过 (1000px)：对位雷达与数值栏纵向排列，雷达最大宽度从 (390px) 调整为 (340px)。
- 不超过 (760px)：中心页内边距为 (20px 16px)，分区内边距为 (20px)，身份头像缩至 (56px)，KDA 缩至 (21px)。
- 不超过 (700px)：经济读数可纵向排列，时间线说明堆叠，隐藏重复的指针交互提示。
- 不超过 (650px)：历史行使用单列，指标名和有效样本数并排。

控件行可换行，一般最小宽度为 (150px)，玩家选择为 (180px)。这是一套桌面窗口收缩规则；本次实窗验收覆盖浅/深主题的 (1024px / 1440px) 逻辑宽度，不据此宣称移动端或全部主题已经验收。

## Elevation & Depth

复盘自有容器使用轻边框和主题表面形成层次，没有新增投影。概览保持透明。雷达填充仅辅助辨认覆盖区域：己方透明度 (0.15)，对方 (0.07)。经济面积从 (0.24) 到 (0.03) 的透明度变化表示零线两侧的范围，不承担额外数值维度。现有 Naive UI 弹层继续使用应用提供的深度和交互状态。

## Shapes

分区使用柔和圆角，英雄头像采用较小圆角，图表轨道只做轻微圆角；具体值见 frontmatter。历史本局值是圆点，中位数是竖线，中间一半样本是带状区间。经济事件以击杀圆点和目标菱形区分，密集同类事件显示数量。图形差异必须保留，不能全部改成相同的圆点或胶囊。

## Components

### Existing controls and reading states

使用已有 `NButton`、`NSelect`、`NRadioGroup`、`NDatePicker`、`NSlider`、`NTabs`、`NCollapse`、`NTag`、`NAlert`、`NEmpty` 与 `NSpin`。主操作、次级/文字按钮、聚焦、禁用、加载和表单状态由 Naive UI 与应用主题负责，不在本目录复制一套控件样式。

归档、报告、数据三个标签页保持现有线条式导航。报告工具条保留返回、固定/取消固定和打开录像。报告内保留玩家/时段切换、历史数量/英雄或位置/日期过滤，以及书签和片段定位。信息不足、跨版本与错误继续使用已有告知组件。辅助证据、全时段内的区间明细、全部目标事件和维度详情用折叠控件呈现。

### Opponent comparison

每个指标保留双方原始值和单位。图形按该指标双方绝对值的较大值归一化，只供同一指标内的相对比较；不同轴之间不能比较量纲，也不能相加成评分。死亡数明确标记“越低越好”，图形长度仍表示原值，不反转成表现分。

只有双方都有有效数值的指标参与雷达；至少三个完整指标才显示雷达。己方使用实线、圆点和较强填充，对方使用 (5 4) 虚线和较弱填充。任何一方缺失时，保留原始值栏及缺失说明，不画这一对的轨道。零是有效值，双方都为零时轨道长度为零。

默认六项指标随角色确定：辅助以控制时长替代补刀/分钟，其余为金币/分钟、伤害/分钟、参团率、死亡与视野/分钟。阶段比较使用实际帧区间内的金币、补刀、经验和伤害增量，同时说明采样起止时间。

### History distribution

青绿圆点表示本局，正文色竖线表示中位数，半透明青绿带表示下四分位至上四分位。每项显示自己的有效样本数；只有至少 (10) 个有效样本且中位数存在时绘制基线。样本不足时显示本局值与提示。四分位缺失时不绘制带状区间，本局缺失时不绘制圆点。

百分比轴上限为 (100%)；其余指标上限根据本局、中位数与四分位的最大有效值留出 (15%) 空间。近期/更早中位数作为文本并列，默认展示核心指标，“更多指标”可展开其余项目。

**The 分布不冒充轨迹 Rule.** 这里只有分布与分组中位数；没有逐场数据时，不连接成按时间推进的历史折线。

### Team economy and event lanes

经济差为所选玩家所属团队金币总和减对方团队金币总和。仅采用十名玩家金币齐全的帧；少于两个点时显示不可用状态。纵轴以零为中心对称，领先部分青绿、落后部分珊瑚红，曲线使用真实时间位置和直线连接。

悬停预览、点击选择、滑块调整分别保留。大读数显示当前预览/选择位置之前最近一个采样点的带符号经济差，右侧单独显示该点的记录时刻；下方另列用户选中时刻和采样说明。离开图表后恢复选中位置的读数，不能把插值位置宣称为真实采样。

主曲线下方有击杀与目标两个独立轨道。相同轨道内按图表坐标 (20px) 桶聚合事件，保留数量与含真实时间的完整标题；聚合标记定位到该组首个事件时间。事件标记支持鼠标、Enter 与空格，聚焦时显示青绿描边；邻近事件文字列表和全部目标列表继续提供可读证据。

### Missing data and formatting

数值缺失或无效用 `—`，不替换为零；百分比按比例格式化，普通指标采用当前语言数字格式。经济差保留正负号，时间显示为分钟:秒。图表的文字说明、可访问名称和控件标签与语言资源保持一致。

## Do's and Don'ts

### Do:

- **Do** 复用应用主题、Naive UI 控件和 ChampionIcon，并同时检查浅色与深色。
- **Do** 保留双方身份、原始值、单位、有效样本数及真实采样时间。
- **Do** 以可展开证据支持紧凑概览，让辅助细节有稳定入口。
- **Do** 在 1024px 和 1440px 桌面窗口检查文字、控件换行与图表可读性。

### Don't:

- **Don't** 从雷达面积或原始指标生成总分、能力评级或 AI 推断。
- **Don't** 将缺失值画成零，把分布画成逐场趋势，或把选中时间写成采样时间。
- **Don't** 仅靠颜色表达双方、正负、历史本局/中位数或事件类型。
- **Don't** 为此次图表增强重做全应用品牌、字体、导航或控件体系。
