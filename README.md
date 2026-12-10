# Akari Analyzer

独立的英雄联盟玩家实力分析工具。查询自己或其他玩家，结合对局中其余九人的段位、对位发育、资源转化、生存、协作和视野，生成近期实力参考区间、潜力参考与逐局证据。

**有一场有效对局就直接计算，无最低场次数限制。** 本地、可解释的实验规则，不使用大语言模型。自己的当前段位不参与计算；缺少必要证据时不编造结论。

[下载 Windows 独立分析工具](https://github.com/Spelight/league-akari-timer/releases/tag/v1.0.0-beta.analyzer.20261211.1) · [使用与迁移](docs/releases/20261211-standalone-analyzer.md) · [算法说明](docs/releases/20261210-player-strength.md) · [计时器主分支](https://github.com/Spelight/league-akari-timer/tree/main)

## 使用

解压运行 `AkariAnalyzer.exe`，登录英雄联盟客户端。点击「分析自己」，或用完整的「玩家名称#标签」查询当前区服的玩家。选择单双排／灵活、英雄、位置、日期和场次数量，再点击「开始分析」。可以取消和重试。

左侧保存报告支持离线打开；报告包含段位区间条、五维比较、逐局趋势和原始证据。点击一局，再选「打开战绩」，可查看十人数据；旧报告没有保存十人摘要时，仍保留对位证据，连接对应客户端后可重试。

程序与计时器版使用不同进程锁和用户目录，可以同时运行。分析工具不启动计时器、自动选人、自动接受、快捷报时或键鼠监听。Windows 请求管理员权限用于读取客户端连接信息。

## 数据

- 分析数据保存在 `%APPDATA%/league-akari-analyzer/PlayerStrength`。
- 设置使用独立的 `%APPDATA%/league-akari-analyzer/LeagueAkari.db`。
- 可将旧版本 `%APPDATA%/league-akari/PlayerStrength` 复制到新目录迁移报告。不要复制整个旧用户数据目录。
- 清除分析数据只影响独立工具，不会清除计时器设置或其数据库。
- 首次分析需要客户端在线；图标依赖客户端资源，断开后可能显示占位。

## 开发

此分支为 `feat/standalone-analyzer`，复用 League Akari 的 LCU／SGP、主题和基础组件。独立入口为 `src/main/analyzer/main.ts` 和 `src/renderer/src-analyzer-window`。

```sh
yarn install
yarn typecheck
yarn test
yarn build:analyzer
yarn package:analyzer
```

Windows 包位于 `dist/analyzer/win-unpacked`。打包脚本在仓库相邻目录 `analyzer-pack-input` 收集运行依赖，避免工作区链接把开发依赖混进发布包。使用 `yarn dev:analyzer` 开发独立窗口；通用的 `build` 脚本仍用于原应用入口。

## 来源与许可

基于 [LeagueAkari/LeagueAkari](https://github.com/LeagueAkari/LeagueAkari)，由 [Spelight](https://github.com/Spelight) 维护。Electron 框架、LCU／SGP 数据接入、原生进程工具与通用组件来自上游，实力算法和独立工具为本 fork 扩展。实现使用了 AI 编程辅助。保留原项目 [LICENSE](LICENSE) 和 [上游说明](docs/UPSTREAM_README.md)。
