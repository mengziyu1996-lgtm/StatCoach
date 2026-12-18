# StatCoach · 统计刷题

用中日双语练习日本统计与数据科学考试。1,200 道练习、提示、解析和打卡可离线使用，桌面版和命令行版共享本机进度。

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

## 每天怎么练

- 在「综合练习」中选知识点、难度或到期复习。按 `A–D` 或 `1–4` 选择，`H` 看提示，`Enter` 交卷，再按一次换题。答错自动加入错题本，重做答对后移出。
- 点「打卡」调整每日目标，默认 10 题，可设 1–500 题。按电脑本地日期统计，跨考试合计，同题每天只计一次。答完 1 题可手动打卡，达标自动打卡。每次提交都计入正确率。

## AI 助教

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
