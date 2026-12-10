# League Akari Timer

**英雄联盟技能计时、快捷报时、技能到点提醒与玩家实力分析。**

基于 [LeagueAkari/LeagueAkari](https://github.com/LeagueAkari/LeagueAkari) 的 Windows 计时器改版，由 [Spelight](https://github.com/Spelight) 维护。开局读取敌方技能，手动点击记录施放时间，再把预计转好时间发到队伍聊天。

这是一个已有开源项目上的功能扩展作品。Electron 应用框架、LCU 接入、原生输入模块和其他客户端功能来自上游；本 fork 主要实现计时器的数据接入、排序、时间换算、鼠标交互及批量报时。实现过程使用了 AI 编程辅助。

升级前基线资料：[完整功能说明](docs/releases/20261129-baseline-features.md) · [备份恢复指南](docs/releases/20261129-baseline-restore.md)。日常计时器版已移除复盘中心，详见[本次更新说明](docs/releases/20261201-timer-standard.md)。带复盘功能的旧版固定保留为[复盘特别版 Release](https://github.com/Spelight/league-akari-timer/releases/tag/v1.5.3-beta.review.20261130.3)。

[下载 Windows 预览版](https://github.com/Spelight/league-akari-timer/releases) · [实现说明](docs/timer/implementation.md) · [验证与限制](docs/timer/validation.md) · [软件审查与功能建议](docs/reviews/2026-11-29.md) · [上游 README](docs/UPSTREAM_README.md)

最新修复：[实力分析取消最低场次门槛](docs/releases/20261210-player-strength.md)，1 场有效对局直接计算，旧报告自动重算。

此前修复：[海克斯大乱斗出装与技能推荐](docs/releases/20261202-opgg-mayhem.md)。OP.GG 窗口现直接读取海克斯大乱斗官网页面的出装、召唤师技能与加点，保留专属强化推荐，支持手动应用。页面未公开的统计不显示。

<p>
  <img src="docs/timer/images/timer-window.png" width="240" alt="实际计时器窗口，五行圆圈标记 T、J、M、A、S，右侧显示 D、F 技能" />
  <img src="docs/timer/images/timer-example.png" width="240" alt="模拟数据交互示例：AD 的 F 槽及上辅 D 槽计时，保留发送范围选择" />
</p>

左图是运行包的实际技能窗口；右图是使用模拟数据和占位技能图标的组件演示，用于展示倒计时和发送范围设置。

## 玩家实力分析

在现有玩家战绩页打开「实力分析」，查看近期实力参考区间与较高表现参考。[使用与算法说明](docs/releases/20261210-player-strength.md) · [验证记录](docs/releases/20261210-player-strength-validation.md)。

- 支持自己和查询到的玩家，筛选单双排／灵活排位、位置、英雄、日期和场次；两种排位可并排比较，默认最近 90 天 50 场，最多 200 场。
- 结合对位敌人、敌方整体和其他四名队友的同队列段位；被分析者自己的当前段位不进入计算。用五位置权重比较发育、转化、生存、协作和视野，辅助不按补刀评分。
- 取消最低场次限制：1 场有效比赛也直接计算近期区间和潜力参考；分组大小随场次调整，单场参考与重复出现的较高表现分别说明。完全缺少段位参照时明确标出缺项。
- 叙述说明配合段位区间条、对位条形图和逐局趋势；展开可看原始指标、段位快照和排除原因。可取消、重试、离线查看已保存报告或清除本机分析数据。

模型是本地可复现的公开实验规则，不使用大语言模型，不读取隐藏 MMR，也不宣称经过校准的段位预测准确率。真实响应覆盖范围与待实战验证项见验证记录。

## 技能到点提醒

- 在「设置 → 窗口管理 → 计时器」开关提醒、选择闪现或全部召唤师技能、设置提前秒数与声音。
- 默认提前 15 秒及转好时提醒，声音默认关闭；与聊天发送范围独立。
- 独立提示条不抢焦点、鼠标可穿透，隐藏计时器也能显示；可点击「测试提醒」预览。
- 无实时游戏时间时，本地开始的倒计时仍能提醒；已使用游戏时钟的计时在时钟断开时暂停提醒，恢复后不补发过期提示。
- 仅提醒手动开启的倒计时，不自动识别施放，不发送聊天。正计时不触发提醒。

日常版不再运行复盘归档、复盘报告分析、历史导入和书签快捷键。已有复盘记录保留在数据库中，使用特别版可继续访问；两版不可同时运行。

## 计时器功能

| 操作 / 场景            | 行为                                                     |
| ---------------------- | -------------------------------------------------------- |
| 进入对局               | 读取敌方召唤师技能，按 top / jug / mid / ad / sup 排序   |
| 位置标记               | 五个圆圈显示 T / J / M / A / S，点击可手动修正或交换位置 |
| 左键技能               | 开始倒计时；运行中再次点击取消；结束后可重新开始         |
| 滚轮                   | 调整时间，保留反转调整方向设置                           |
| 右键双击技能           | 仅在该类别已勾选时显示并发送该技能的报时                 |
| 计时器内容区域右键三击 | 汇总发送勾选范围内仍在冷却的技能，按位置、D/F 顺序排列   |
| 游戏时间可用           | 报预计转好时刻，例如 `ad f 2000`                         |
| 游戏时间不可用         | 报剩余时间，例如 `sup f 3:43`                            |

**右键发送范围**可在计时器下方或「设置 → 多窗口 → 计时器」中修改并保存：闪现、召唤师技能，支持组合。召唤师技能包含 D/F（包括闪现），组合勾选不重复发送；默认只勾选闪现，全部取消则不发送。

例如在游戏时间 **15:00** 点击 AD 的 F 槽闪现，按 300 秒基础冷却计算，发送 `ad f 2000`，表示 **20:00** 转好。D/F 表示接口返回的两个技能槽位，闪现不固定在 F。

批量消息示例：

```text
top d 1800 / ad f 2000 / sup d 1800
```

## 下载与使用

1. 从 [Releases](https://github.com/Spelight/league-akari-timer/releases) 下载 Windows x64 ZIP，完整解压后运行 `LeagueAkari.exe`，保留同目录的依赖文件。
2. 此预览包请求管理员权限，用于上游 Windows 原生输入功能。
3. 在计时器设置中启用窗口、选择倒计时模式，并设置显示快捷键和右键发送范围。
4. 进入对局，等敌方技能载入后点击技能开始记录。
5. 报时时保持游戏在前台、聊天输入框关闭。连续右键每次间隔小于 400 ms；双击等待约 0.4 秒，以便区分三击。

预览包未做发布者代码签名。它会使用 League Akari 的应用设置；已有用户请先退出其他版本再启动。

## 实现重点

- **LCU + Live Client 数据**：读取对方阵容与技能，用实时接口补充位置和游戏时钟；暂时断开时保留已识别阵容。
- **游戏时间与本地时间**：优先使用采样的游戏时钟处理暂停；读不到游戏时间时回退到本地剩余时间。
- **倒计时状态**：共用冷却、计时模式和消息格式逻辑，过滤已取消或结束的批量记录。
- **悬浮窗交互**：左键使用指针释放事件并捕获按下位置，减少对合成 click 事件的依赖；双右键和三右键共用判定，避免重复发送。
- **复用原生报时**：沿用上游的前台检查与键盘输入能力，补充计时器内部发送互斥和错误反馈。与其他快捷消息共用忙状态，拒绝并发输入，不排队补发过期消息。

## 本地开发

项目沿用上游的 **Electron + Vue 3 + TypeScript + Pinia / MobX** 架构，使用 Node.js 24 与 Yarn 4。Windows 原生插件构建还需要 Python、MSVC C++ Build Tools 和 Windows SDK。

```powershell
corepack enable
yarn install --immutable
yarn dev
```

检查与打包：

```powershell
yarn typecheck
yarn test
yarn build:timer:win
```

`build:timer:win` 先编译 Windows 原生插件，再构建应用，输出免安装目录 `dist/timer/win-unpacked`。本 fork 的构建参数位于 [electron-builder.timer.cjs](electron-builder.timer.cjs)。

## 当前状态与边界

- 这是**手动施放时间记录器**，不自动判断敌方是否已经使用技能，也不读取敌方真实剩余冷却。
- 不自动计算星界洞悉、装备急速或所有特殊技能形态；需要时用滚轮校正。特殊模式和进化技能尚未全面验证。
- 已通过时间换算与接口轮询单元测试、组件交互回归、Windows 打包启动检查，并用现场对局数据验证了技能载入及程序触发的计时。
- 游戏前台真实鼠标点击失效的全部触发条件尚未确认；当前版本已调整事件处理，仍以**预览版**发布。自动化检查不等同于完整实战验收，真实队伍聊天发送也未做公开发布验收。
- 不把其他上游功能或所有地区、游戏版本的兼容性作为本 fork 的保证。

更多复现步骤、已通过项目和待验证场景见 [验证记录](docs/timer/validation.md)。问题请提交到 [本 fork 的 Issues](https://github.com/Spelight/league-akari-timer/issues)，附应用版本、游戏模式与复现步骤，不要上传登录令牌或完整个人日志。

## 来源与许可

上游项目：[LeagueAkari/LeagueAkari](https://github.com/LeagueAkari/LeagueAkari)。本次修改基于提交 [`4f8981f`](https://github.com/LeagueAkari/LeagueAkari/commit/4f8981f84ff820cc52d85cff937d82d181804cab)，保留上游提交历史、署名与 [MIT License](LICENSE)。完整上游介绍和致谢见 [上游 README](docs/UPSTREAM_README.md)。

本项目不是 Riot Games 官方产品，也未获得其背书；游戏名称及素材属于各自权利人。
