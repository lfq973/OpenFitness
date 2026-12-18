# OpenFitness

**先和 AI 定好你的训练计划，再用 OpenFitness 做出自己的健身 App。**

OpenFitness 是一套可以自己改的 iOS 和 Android 离线应用。打开就能看今天练什么，点开动作看 3D 示范，按组计时、打卡、记录重量。两端可以互相分享训练计划。

[第一次使用](docs/USAGE.md) · [图文指南 PDF](docs/OpenFitness-Guide.pdf) · [可导入的示例计划](docs/examples/week.json) · [二次开发](docs/DEVELOPMENT.md)

<p>
  <img src="docs/images/today.png" width="31%" alt="按日期打开本日训练">
  <img src="docs/images/press.png" width="31%" alt="肌肉模型与动作说明">
  <img src="docs/images/plan.png" width="31%" alt="计划编辑、模板与分享">
</p>

无需账号和服务器。应用没有内置大模型，规划阶段使用你自己选择的 AI。仓库只提供源码和示例，不包含签名密钥或预签名安装包。截图里的日期、重量和次数均为演示数据。

## 第一次用，建议分两步

### 1. 先把情况告诉 AI，确认一周怎么练

先聊训练，等你认可计划后再让 AI 改应用。把下面的方括号换成自己的情况，简要描述影响动作选择的身体状态即可。

> 我在家可以用的器材有 [器材、重量范围、可用空间]。我的身体状态和运动基础是 [平时活动量、训练经验、哪些动作会不舒服或需要避开]。目标是 [例如改善体态、增强力量或提高耐力]。每周能练 [哪几天]，每次 [多少分钟]。
>
> 如果信息不够，请先问我。先给一周计划，列出每天的热身、动作、组次、休息、拉伸和预计总时长。只用我有的器材，写清替代动作。先等我确认，暂时不要写代码。

逐天检查器材是否齐全、动作是否合适、算上休息和换边后有没有超时。把不适合的部分告诉 AI，直到计划适合你。与 AI 的交流放在私人对话中。不要把体测报告、伤病细节或照片贴到公开仓库、Issue 或 PR。

### 2. 把确认好的计划交给 AI 编程助手

下载源码，在编程助手中打开项目目录，附上确认好的周计划。只传训练安排，省去前面讨论过的私人背景。

> 请先读 AGENTS.md 和 docs/PLANS.md，按我确认的周计划定制 OpenFitness。保留七天的动作顺序、组次、单侧训练、休息和时长。优先匹配现有 3D 示范，缺失的动作请标明并补文字要点。把这份计划加为本地默认模板，保留其他模板和历史记录。校验后为 [iOS 或 Android] 构建，列出逐日对照和仍需我确认的差异。不要上传我的计划或签名文件。

已装好应用、只想换课表时，可让助手仅生成一份 `week.json`，打开「计划 → 导入计划」即可。[完整提示词和导入步骤](docs/USAGE.md#ai) · [从源码构建](#build)

## 直接用手机改计划

想先跟着操作一遍？试试[把周三侧平举从 2 组改到 3 组](docs/USAGE.md#edit)。示例里保留了其他六天的安排，也演示了怎样改时长、记重量和导出文件。

1. 打开「计划 → 更换模板」，预览一周安排再应用。默认从当天开始，周一进入下一周。
2. 进入「计划 → 编辑计划」，选一天，点动作可修改组数、次数、秒数、距离、休息和单侧训练。也能移动、替换、删除动作，或点「再做一轮」。时长由每个环节的分钟数估算，编辑动作后可以手动调整。
3. 在「动作」搜索器械或肌群，预览动作后加入指定日期和环节。右上角的加号可建纯文字动作。3D 示范支持转动、缩放、暂停、背面切换和重播，设备不支持 WebGL 时使用本地分步图。
4. 在动作详情记录次数、重量和余力，做完每组再点底部完成按钮。已有记录的日期保留当时的安排。切换模板前如需保留编辑结果，先点「分享计划」保存文件。
5. 将 JSON 发给另一台设备，在「计划 → 导入计划」选文件、预览、确认。只想调整配色，在计划页下方选择主题色即可。

| 示例 | 周期 | 适合怎样改 |
| --- | --- | --- |
| [轻量入门](web/plans/beginner.json) | 4 周 | 椅子、墙面和少量徒手动作 |
| [居家力量](web/plans/home.json) | 8 周 | 每周三次力量，使用哑铃、训练凳和跑步机 |
| [哑铃增肌](web/plans/strength.json) | 12 周 | 按推、拉、腿分日，使用肌肉示范 |
| [我的十五分钟](web/plans/custom.json) | 2 周 | 从短课表起步，学习重复动作和自建动作 |

<a id="build"></a>
## 本地预览和构建

从项目根目录运行。用 Node.js 20 或更新版本做预览和校验，无需先装 npm 包。

```sh
node tools/preview.cjs
```

浏览器访问 [本机预览](http://127.0.0.1:8740/)，按 Ctrl+C 关闭。浏览器记录只在当前浏览器的本地存储中。声音、原生计时和系统相册请在手机应用里使用。

```sh
./build.sh check
./build.sh android
./build.sh ios
```

- **Android 8+** 需要 Python 3.9+、JDK 17、SDK Platform 35 和 Build Tools 35.0.0。产物位于 `build/android/OpenFitness.apk`。Windows 可执行 `py -3 android/build.py`。[Android Studio、签名与构建](android/README.md)
- **iOS 17+** 在装有 Xcode 的 Mac 上打开 `ios/OpenFitness.xcodeproj`。命令行产物 `build/ios/OpenFitness.app` 仅用于模拟器。真机请设置自己的开发团队与唯一标识。[Xcode 与真机运行](ios/README.md)
- 两套工具链都具备时，在 Mac 执行 `./build.sh` 即可先校验再构建两端。单独执行 `./android/build.sh` 或 `./ios/build.sh` 可直接使用已打包的三维资源，无需重建模型。

## 生成自己的版本

在自己的项目副本里运行。下面的命令将改变应用名称、两端标识、默认主题和默认训练计划。第一次可加上 `--dry-run` 查看改动。

```sh
node tools/customize.cjs --name 我的力量站 --id org.example.myfit --theme tide --plan beginner
./build.sh
```

将示例前缀换成自己持有的唯一标识。生成的 iOS 和 Android 标识分别以 `.ios` 和 `.android` 结尾。换标识后会得到独立应用和新数据空间。同一应用的后续更新请保留原来的标识及签名。默认主题可选 `ember`、`tide`、`pine`。默认计划只作用于新安装，已有记录的设备可在模板页重新选择。

| 想改什么 | 从哪里开始 |
| --- | --- |
| 计划、动作、组数与导入格式 | [计划格式和示例](docs/PLANS.md) · [JSON Schema](web/plans/schema.json) |
| 默认主题、名称、模板清单 | [共享配置](web/config.json) · [iOS 配置](ios/OpenFitness.xcconfig) |
| 3D、海报、骨架与器械 | [制作指南](docs/MOTION.md) · [动作库](web/exercises/library.json) |
| 两端原生功能、数据结构和回归测试 | [开发说明](docs/DEVELOPMENT.md) · [AI 工作说明](AGENTS.md) |
| 分享改进 | [贡献指南](CONTRIBUTING.md) |

![两套离线模型的部分动作示范](docs/images/motions.png)

动作库有 102 个示范条目，包含同一动作的[不同模型版本](docs/images/portraits.png)。图中肌肉模型改编自 [Ruslan Gadzhiev](web/anatomy/MuscleModel-NOTICE.txt)，采用 CC BY 4.0。颜色标出主要目标区域，仅供动作理解。训练模板是可修改示例，不能替代个体评估。

## 隐私与许可

个人资料选填。训练记录、照片副本和围度保存在当前应用中。清除应用数据或卸载可能丢失它们。分享的计划不会包含这些记录，也不能用来恢复它们。**计划说明、提示和自建动作会随文件导出**，分享前请检查自由填写的文字。选择系统云盘作为导出位置时，由相应文件服务处理该文件。

本项目原创代码使用 [MIT](LICENSE)。三维模型、衍生图、Three.js、Lucide 等按各自许可分发，详见 [素材与署名](web/ASSETS.txt) 和 [第三方说明](THIRD_PARTY.md)。
