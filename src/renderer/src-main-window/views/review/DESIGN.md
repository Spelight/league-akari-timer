---
name: League Akari Review
description: 继承桌面主题的赛后分析报告，以连续叙述、直接建议和相邻图表解释记录数据。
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
  passage-title:
    fontSize: '19px'
    fontWeight: 600
    lineHeight: 1.5
  narrative-body:
    fontSize: '14px'
    lineHeight: 1.95
  narrative-advice:
    fontSize: '13px'
    lineHeight: 1.85
  next-step:
    fontSize: '14px'
    lineHeight: 1.9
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
  advice: '8px'
  hero-icon: '12px'
  section: '14px'
spacing:
  controls: '12px'
  report-stack: '24px'
  passage-evidence: '16px'
  text-detail: '20px'
  section-detail: '24px'
  chart-columns: '28px'
components:
  report-section:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.text}'
    rounded: '{rounded.section}'
    padding: '30px 32px'
  report-summary:
    backgroundColor: 'transparent'
    rounded: '0'
    padding: '4px 0 8px'
  narrative-body:
    textColor: '{colors.muted}'
    typography: '{typography.narrative-body}'
  narrative-advice:
    backgroundColor: 'color-mix(in srgb, var(--review-self) 7%, transparent)'
    typography: '{typography.narrative-advice}'
    rounded: '{rounded.advice}'
    padding: '14px 18px'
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

本说明仅约束复盘目录的现有界面。视觉权威来自应用主题、Naive UI 与 ChampionIcon；复盘增加局部图表语义色与阅读排版，不另建全应用品牌或字体。源实现为 `ReviewCenter.vue`、`ReviewReport.vue`、`ReviewPassage.vue`、`charts/*.vue` 与 `charts/model.ts`，产品边界见同目录 `PRODUCT.md`。

页面以连续分析为阅读主体：玩家、结果与 KDA 建立上下文，多段摘要与下一步建议直接可读；对位、团队经济和历史的文字解释紧邻对应图表，重点局面先给出说明与建议。原始指标、事件和局限提供可展开的核对依据，资料不足有明确状态。正文解释记录数据，不用逐条事件代替分析。

**Key Characteristics:**

- 继承应用的浅色、深色与具体主题，使用已有控件和英雄头像。
- 青绿与珊瑚红标识双方，并以文字、实线和虚线补充区分。
- 连续叙述默认可读，建议直接呈现，证据与次要明细按需展开。
- 展示原始指标、历史分布和真实采样时间。

## Colors

局部图表使用明确的双方色；背景、正文、网格与控件继续随应用主题变化。frontmatter 记录实际值，运行时以组件 CSS 变量和应用主题为准。

### Primary

- **青绿**：`self-light` / `self-dark` 对应 `--review-self`，用于所选玩家、胜利文字、本局历史点、己方团队经济领先部分，以及建议标签与轻量建议底色。

### Secondary

- **珊瑚红**：`enemy-light` / `enemy-dark` 对应 `--review-enemy`，用于对位玩家、失败文字和己方团队经济落后部分。

### Tertiary

- **金褐**：`objective-light` / `objective-dark` 对应 `--review-objective`，仅标识经济图的目标事件菱形。

### Neutral

- **主题表面**：`surface` 继承应用卡片表面；图表标记的描边与镂空也使用该表面色。
- **主题正文**：`text` 用于标题、叙述中的数值强调、建议正文、历史中位线和采样时刻。
- **次级文字**：`muted` 用于分析叙述、说明、图例辅助文字、时间和轴标签；不依赖固定灰色。
- **轻网格**：`grid` 用于边框、图表网格、分隔线和未填充轨道。

**The 双重识别 Rule.** 双方不能仅靠颜色区分。雷达保留己方实线、对方虚线，比较栏保留左右归属及文字标签，经济图保留正负号和零线。

主题依据根元素 `data-theme` / `data-theme-id`，不用 `.dark` 类。局部三种语义色按浅/深模式切换，其余颜色通过 `theme-system.css` 继承；不要将经典浅/深主题的背景值硬编码到复盘组件。

## Typography

字体继承应用与 Naive UI；本目录不设置新字体族。报告统一使用等宽数字特性 `tabular-nums`，便于比较数据和时间。分析叙述采用 `narrative-body`，最大行长为 (76ch)，段落外边距为 (10px 0)，长内容允许任意位置换行。叙述中的数字、百分数和时间以正文色、字重 (600) 强调，周围文字使用 `muted`。报告继承行高仍为 (1.65)，非叙述普通段落使用 (1.75) 与 (75ch)。

结果文字使用 `result`，KDA 和经济差读数使用 `readout`，分区标题使用 `section-title`；每段分析的标题使用 `passage-title`，下留 (16px)，采用 `text-wrap: pretty`。完整维度中的小标题仍使用 `finding-title`，比较数值使用 `metric-value`。建议正文使用 `narrative-advice`，其青绿标签为 (12px)；摘要“下一步”标签为 (13px)，其正文使用 `next-step`。标签通常使用 `label`；采样数量和事件辅助信息为 (11px)，历史轨道端点为 (10px)。这些小字号只承担辅助信息，关键数值与状态必须另有清晰文本。

报告模式下中心页标题收至 (22px)，隐藏重复副标题。玩家名可换行，对位两侧长名字使用省略号；不要让名字挤压指标轨道。

## Layout

中心页使用单列滚动容器，最大内容宽度 (1100px)，内边距 (24px 28px 48px)。报告各块按 `report-stack` 间距排列。身份区左侧为英雄头像、胜负与玩家信息，右侧为 KDA；玩家与全局/前期/中期/后期选择紧接其后。

摘要不增加卡片底色或外框，采用单列连续叙述。首屏从身份与范围控件进入多段评估及下一步建议；主要分析不折叠，也不再采用多列重点卡。内容按源码顺序组织：摘要 → 对位文字和图表 → 经济文字和图表 → 最多三处重点局面 → 训练建议（如有）→ 历史叙述和图表 → 书签 → 完整维度。重点局面的逐条事件位于各自折叠的依据中；经济图下仍保留选中时刻附近的事件文本。

每段图表分析上留 (24px)、下留 (30px)。重点局面采用时间栏与分析正文两列，时间栏宽 (78px)，列间距 (20px)，上下内边距 (26px)，相邻局面以轻分隔线区分，最后一项去掉下内边距。摘要下一步建议宽度跟随阅读区 (76ch)，上留 (22px)，通过上内边距 (18px) 和轻分隔线与摘要区分。

标准分区采用 `report-section`。对位身份条为左右对称的三列结构，中间保留 VS；雷达和数值栏宽度比例为 (0.9 : 1.1)，最小宽度分别为 (270px / 300px)。历史行在宽窗中为指标名、分布、近期/更早中位数三列，宽度分别为 (145px / 弹性 / 165px)。经济图铺满分区，事件轨道位于主曲线下方。

响应式规则依据 CSS 视口宽度，不能误当成图表容器断点：

- 不超过 (1100px)：重点局面变为单列，时间移到分析上方，间距缩为 (8px)；起始时刻为 (13px)，结束时刻改为同行显示。
- 不超过 (1050px)：历史行收为两列，近期/更早中位数放到分布下方。
- 不超过 (1000px)：对位雷达与数值栏纵向排列，雷达最大宽度从 (390px) 调整为 (340px)。
- 不超过 (760px)：中心页内边距为 (20px 16px)，分区内边距为 (20px)，身份头像缩至 (56px)，KDA 缩至 (21px)。
- 不超过 (700px)：经济读数可纵向排列，时间线说明堆叠，隐藏重复的指针交互提示。
- 不超过 (650px)：历史行使用单列，指标名和有效样本数并排。

控件行可换行，一般最小宽度为 (150px)，玩家选择为 (180px)。这是一套桌面窗口收缩规则；实窗验收尺寸为浅/深主题的 (1024px / 1440px) 逻辑宽度，不据此宣称移动端或全部主题已经验收。验收截图使用脱敏比赛与隔离的合成历史，不能作为真实玩家结论或新增发行素材。

## Elevation & Depth

复盘自有容器使用轻边框和主题表面形成层次，没有新增投影。摘要保持透明，段落建议以青绿 (7%) 的混合底色轻量区分。雷达填充仅辅助辨认覆盖区域：己方透明度 (0.15)，对方 (0.07)。经济面积从 (0.24) 到 (0.03) 的透明度变化表示零线两侧的范围，不承担额外数值维度。现有 Naive UI 弹层继续使用应用提供的深度和交互状态。

## Shapes

分区使用柔和圆角，英雄头像与段落建议采用较小圆角，图表轨道只做轻微圆角；具体值见 frontmatter。历史本局值是圆点，中位数是竖线，中间一半样本是带状区间。经济事件以击杀圆点和目标菱形区分，密集同类事件显示数量。图形差异必须保留，不能全部改成相同的圆点或胶囊。

## Components

### Existing controls and reading states

使用已有 `NButton`、`NSelect`、`NRadioGroup`、`NDatePicker`、`NSlider`、`NTabs`、`NCollapse`、`NTag`、`NAlert`、`NEmpty` 与 `NSpin`。主操作、次级/文字按钮、聚焦、禁用、加载和表单状态由 Naive UI 与应用主题负责，不在本目录复制一套控件样式。

归档、报告、数据三个标签页保持现有线条式导航。报告工具条保留返回、固定/取消固定和打开录像。报告内保留玩家/时段切换、历史数量/英雄或位置/日期过滤，以及书签和片段定位。信息不足、跨版本与错误继续使用已有告知组件。辅助证据、全时段内的区间明细、全部目标事件和维度详情用折叠控件呈现。

### Narrative passage and next step

`ReviewPassage` 统一承载摘要、对位、经济、重点局面和历史的标题、多个正文段落与建议。正文和建议默认展示。建议上留 (18px)，使用 `narrative-advice` 的浅底色、圆角和内边距，建议标签独占一行，下留 (4px)。依据入口在正文后上留 (16px)，由 `NCollapse` 承载；展开后以标签/值对展示指标，横向换行间距为 (16px 28px)，每组上下间距为 (4px)。局限文字为 (12px)、行高 (1.7)，原始事件通过段落插槽放入同一依据区域。

摘要另有直接可见的下一步建议。全局范围有训练重点时优先使用该建议，阶段范围使用对应阶段的下一步；不要把整局建议直接套到所选阶段。全局、对线期、中期、后期的正文取自对应范围，阶段对比使用固定范围的实际采样边界，不随经济图指针改变。历史叙述与历史图始终比较整局。

**The 先读分析 Rule.** 主要判断、对应数据解释和建议直接呈现，依据可以展开核对。重点局面先读叙述，不以默认展开的击杀流水账替代说明。

局面最多三处，保留起止时刻、分析、建议与可展开的事件依据；没有可用局面时显示专门的空状态。事实、建议与局限分开表达；位置缺失时只说明时间相邻，不用排版或措辞暗示已经证实空间关系或因果。

### Opponent comparison

每个指标保留双方原始值和单位。图形按该指标双方绝对值的较大值归一化，只供同一指标内的相对比较；不同轴之间不能比较量纲，也不能相加成评分。死亡数明确标记“越低越好”，图形长度仍表示原值，不反转成表现分。

只有双方都有有效数值的指标参与雷达；至少三个完整指标才显示雷达。己方使用实线、圆点和较强填充，对方使用 (5 4) 虚线和较弱填充。任何一方缺失时，保留原始值栏及缺失说明，不画这一对的轨道。零是有效值，双方都为零时轨道长度为零。

默认六项指标随角色确定：辅助以控制时长替代补刀/分钟，其余为金币/分钟、伤害/分钟、参团率、死亡与视野/分钟。阶段比较使用实际帧区间内的金币、补刀、经验和伤害增量，同时说明采样起止时间。

### History distribution

青绿圆点表示本局，正文色竖线表示中位数，半透明青绿带表示下四分位至上四分位。每项显示自己的有效样本数；只有至少 (10) 个有效样本且中位数存在时绘制基线。样本不足时显示本局值与提示。四分位缺失时不绘制带状区间，本局缺失时不绘制圆点。

过滤控件与跨版本提醒之后先呈现整局历史分析，再显示分布图。样本不足与样本足够但没有明显差异使用不同说明；图文都不能把“未发现差异”呈现为“没有数据”。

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
- **Do** 默认展示连续分析和直接建议，让图表紧邻对应叙述，证据有稳定的展开入口。
- **Do** 在 1024px 和 1440px 桌面窗口检查文字、控件换行与图表可读性。

### Don't:

- **Don't** 从雷达面积或原始指标生成总分、能力评级或 AI 推断。
- **Don't** 将缺失值画成零，把分布画成逐场趋势，或把选中时间写成采样时间。
- **Don't** 仅靠颜色表达双方、正负、历史本局/中位数或事件类型。
- **Don't** 把分析正文折叠成标题列表，用逐条事件替代解释，或把整局建议直接套到阶段范围。
- **Don't** 为复盘报告重做全应用品牌、字体、导航或控件体系。
