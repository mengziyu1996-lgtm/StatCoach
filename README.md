# StatCoach · 统计刷题

用中日双语练习日本统计与数据科学考试。1,200 道自编练习、提示、解析和打卡可离线使用。另设「真题教材」查阅原始资料，桌面版和命令行版共享本机进度。

## 快速开始

1. 安装 [Node.js](https://nodejs.org/) 22.14 或更高版本。桌面版还需要 Windows x64 和 Microsoft Edge WebView2。
2. 打开 [Windows 下载页](https://github.com/mengziyu1996-lgtm/StatCoach/releases/latest)，在 **Assets** 下下载 `StatCoach.exe`，双击即可练习。需要命令行和源码时，下载并解压 `StatCoach-Windows.zip`。
3. 命令行用户可双击完整包中的 `StatCoach\StatCoach.cmd`，或在克隆后的仓库根目录运行 `node cli.js`。无需安装 npm 依赖。

![StatCoach 中日双语练习台](docs/preview.png)

## 从哪套题开始

先练二级，再在练习台顶部选择进阶方向。点考试名即可切换，每门考试分别保留当前题。

| 路线 | 考试官网 | 内置练习 |
| --- | --- | --- |
| 共同基础 | [統計検定 2級](https://www.toukei-kentei.jp/grade/grade2/) | 300 题，概率、估计、检验、回归 |
| 科研与论文 | [統計検定 準1級](https://www.toukei-kentei.jp/grade/grade_pre-1) | 300 题，多变量分析、实验设计、时间序列 |
| 数据科学就业 | [DS検定 ★](https://www.datascientist.or.jp/dscertification/) | 300 题，业务指标、SQL、模型评价 |
| AI 与机器学习 | [統計検定 DS発展](https://www.toukei-kentei.jp/grade/ds_advanced/) | 300 题，线性代数、优化、算法与伦理 |

共 1,200 道中日双语单选练习。每门含 75 道独立题和 25 组计算变式，每组 9 道。变式共享解题方法，数据或条件不同。题库为非官方原创，覆盖部分考点。完整考纲和样题请查阅上表官网。

点「综合练习」切换模式。「只练新题」排除做过的题，优先让不同题型都出现一遍。「独立题」排除成组变式。「计算变式」只练成组题，答完可选「同组再练」。命令行对应 `review new`、`review original`、`review variant` 和 `similar`。

## 真题与教材

点「真题教材」选择考试和资料。标有「免费原文」的材料可在浏览器打开。「需原书」的材料请按原书题号作答。书目、试读和作答界面示例只供查阅。每个答题格每天计入打卡一次，答错后在该卷点「重练错题」。线上教材按章记录。考试统计与自编题的完成率分开计算。

| 资料 | 可以练什么 |
| --- | --- |
| [2 级官方问题集](https://books.jitsumu.co.jp/book/b590884.html) | 2018 年 6 月、2019 年 6 月和 11 月、2021 年 6 月，共 139 格 |
| [準 1 级官方问题集](https://books.jitsumu.co.jp/book/b590880.html) | 2018、2019、2021 年 6 月，共 103 格，未含另卷论述题 |
| [DS検定★ 官方模拟题](https://www.datascientist.or.jp/common/docs/practice_v2.pdf) | 2026 年 6 月版，共 10 题，答案在题页下方 |
| [DS発展官方样题](https://www.toukei-kentei.jp/hubfs/files/grade/grade12_sample_exercises.pdf)与[解答](https://www.toukei-kentei.jp/hubfs/files/grade/grade12_sample_answer.pdf) | 8 题，第 8 题有两个数值空，共 9 格 |
| [統計学基礎 改訂版](https://www.tokyo-tosho.co.jp/02227/) | 按原书 26 题定位[官方练习解答](https://www.toukei-kentei.jp/hubfs/files/preparation/books/text/2_grtext_ans_20210402.pdf) |
| [DS検定★ 第 4 版](https://gihyo.jp/book/2026/978-4-297-15648-0/support) | 书内 50 题可按页核对出版社解析。另有 100 题购书特典，未计入 |
| [BellCurve 統計WEB](https://bellcurve.jp/statistics/course/) | 第三方在线教材，30 章练习，按网页解析自评 |
| [1 级公开纸笔卷](https://www.toukei-kentei.jp/preparation/kakomon/) | 2025 年 11 月统计数理及统计应用四领域。供进阶选练，部分题目在各领域共用 |

考方[常见问题](https://www.toukei-kentei.jp/faq)和[过去问题目录](https://www.toukei-kentei.jp/preparation/kakomon/)说明了 CBT 题目的公开范围。请查阅[官方书目和勘误](https://www.toukei-kentei.jp/preparation/books/)以及[使用规定](https://www.toukei-kentei.jp/hubfs/docs/QandA/mondaishiyou_20240830.pdf)。旧答案表的原始网址部分已失效，答题卡的「来源核验记录」保留文件名以便查证。印刷版各次印刷可能有修订。

公开包提供索引与自评，未附试卷正文、教材扫描件或答案表。私人使用的本地答案文件可放在进度目录的「official-keys.json」。文件为 JSON 对象，键是资料 ID，值是与该资料答题格等长的字符串数组，按目录序号排列。单选题写原题选项编号，数值题写十进制数字。空字符串表示自评。文件无效或格数不一致时按自评处理。请遵守原始材料的使用规定。

用「立即检查」联网比对考纲、样题与书目目录、历年卷目录及 GitHub 版本。每周检查默认关闭，开启后距上次检查满 7 天首次启动桌面版时触发。检查仅比较页面标识、链接和版本。相同网址下直接替换 PDF 可能不会触发提示。不会自动抓取试卷、改题或安装软件。

命令行示例

~~~text
node cli.js sources base
node cli.js source ml-sample-ds-advanced 1
node cli.js mark base-book-text 1 ok
node cli.js updates
node cli.js updates on
~~~

「mark」用目录序号定位，支持自评 ok 或 miss，有个人答案时填选项编号或数值。

## 每天怎么练

- 在「综合练习」中选知识点、难度或到期复习。按 `A–D` 或 `1–4` 选择，`H` 看提示，`Enter` 交卷，再按一次换题。答错自动加入错题本，重做答对后移出。
- 点「打卡」调整每日目标，默认 10 题，可设 1–500 题。按电脑本地日期统计，跨考试合计，同题每天只计一次。答完 1 题可手动打卡，达标自动打卡。每次提交都计入正确率。

## AI 助教

自编题交卷后可点「独立复核」，命令行用 verify。复核时仅给模型题目、选项及考试背景，不附答案、解析、你的选择或聊天记录。自动模式优先选择其他可用入口，手动选择时沿用指定入口。模型意见不会改变题库答案或得分。外部资料的作答不会调用 AI。

在仓库根目录用 Python 3 运行 tools/verify_calculations.py 可复算 900 道计算变式和 89 道独立题。检查使用中文题干及选项，不检查翻译或解析。其余 211 题未覆盖。

点「模型」选入口和模型并保存。云端需先安装并登录对应 CLI。自动调度根据可用性及剩余额度在 Codex、Claude 和 Gemini 之间切换，部分入口无法显示额度。只想在本机推理时，启动 Ollama（端口 11434），选已安装的本地模型，失败时不会切到云端。

追问和生成同类题会把题目相关内容发给所选模型。每题本地保留最近 8 轮问答，追问时最多带上 4 轮相关对话。输入框中按 `Enter` 发送，`Shift+Enter` 换行。AI 题目、答案及推导可能出错，请复核。

## 进度与备份

进度保存在 `%LOCALAPPDATA%\StatCoach\progress\progress.json`，可用 `STATCOACH_HOME` 指定其他目录。`progress.json.bak` 保留上次保存前的版本。恢复时先退出两端，另存当前文件，再将备份复制为 `progress.json`。

## 命令行与源码

在本目录运行 `node cli.js`，输入 `help` 看命令。直接输入 `B` 即交卷，`next` 换题，`wrong` 查错题，`status` 看进度。也可单独运行 `node cli.js goal 10`。运行 `node --test` 执行测试，无需安装 npm 依赖。

如需自行构建 Windows 桌面程序，在仓库根目录运行以下 PowerShell 命令。脚本会校验 WebView2 SDK 的 SHA-256。加 `-TestApp` 可在构建目录生成使用独立进度的截图测试版。

```powershell
New-Item -ItemType Directory -Path .\build -Force
Invoke-WebRequest -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg' -OutFile .\build\webview2.zip
.\desktop\build.ps1 -WorkDir .\build -OutFile .\build\StatCoach.exe
```
