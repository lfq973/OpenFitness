# OpenFitness · iOS

支持 iPhone 和 iOS 17 及以上版本。仓库包含完整 Xcode 工程，Swift 代码提供原生音频、手感反馈、文件选择、照片选择及本机存储。WKWebView 从应用包内的 `web/` 加载界面、训练计划和三维资源。无需服务端、CocoaPods 或额外下载模型。

## 从源码运行

1. 在安装完整 Xcode 和 iOS 模拟器运行时的 Mac 上打开 `ios/OpenFitness.xcodeproj`。保留同级的 `web/` 目录。
2. 选择 `OpenFitness` 方案和可用的 iPhone 模拟器，按 ⌘R。模拟器不需要开发团队或个人证书。
3. 从项目根目录执行 `./ios/build.sh` 可生成 `build/ios/OpenFitness.app`。脚本只构建模拟器程序，无真机安装步骤。也可在 Xcode 中按 ⌘U，测试首页、模板选择和动作库导航。

可选的命令行操作如下。将示例中的设备标识改成自己的模拟器 UDID。

```sh
xcrun simctl list devices available
SIMULATOR_ID='your-simulator-udid'
xcrun simctl bootstatus "$SIMULATOR_ID" -b
./ios/build.sh
xcrun simctl install "$SIMULATOR_ID" build/ios/OpenFitness.app
xcrun simctl launch "$SIMULATOR_ID" org.openfitness.community.ios
xcodebuild -project ios/OpenFitness.xcodeproj -scheme OpenFitness \
  -destination "platform=iOS Simulator,id=$SIMULATOR_ID" \
  -derivedDataPath build/ios/Tests -parallel-testing-enabled NO test
```

## 定制与签名

- 下载的模拟器程序不能装到实体 iPhone。要签名到自己的设备，请在 `ios/Local.xcconfig` 填写自己的团队和唯一标识，选择自己的设备再运行。此文件已忽略，不要加入仓库。
- 要改所有开发者共享的默认值，编辑 `OpenFitness.xcconfig`，同时更新 `../web/config.json` 中的名称与版本。图标在 `Sources/Assets.xcassets/AppIcon.appiconset/`，使用 1024×1024 无透明通道的 PNG。
- 保留同一 Bundle ID 和签名团队更新自己的应用。不同 Bundle ID 的训练数据、照片和系统设置各自独立。导入计划不会迁移个人记录。
- 直接在 `web/` 新增资源后重新构建即可。仅当调整原生工程的源文件清单时需要同步修改 Xcode 工程。可用 XcodeGen 在 `ios/` 下运行 `xcodegen generate` 重建工程。手工调整工程时请同时更新 `project.yml`。

```xcconfig
// Local.xcconfig
DEVELOPMENT_TEAM = YOUR_TEAM_ID
PRODUCT_BUNDLE_IDENTIFIER = org.example.yourfitness
DISPLAY_NAME = 我的训练
```

## 隐私和原生接口

- `LocalStore.swift` 把记录原子写入应用独立的 Application Support 目录，排除系统备份。首次启动为空白个人资料。卸载会清除本地记录和照片副本。
- `TrainingController.swift` 将 `window.HomeDevice` 注入本地首页。只允许导航到打包的首页，资源从 `openfitness://local/` 读取。配置、导入数据及自建动作始终按数据处理。新增功能时请保留主框架、来源和路径检查。
- 文件导入只接收不超过 512 KiB 的 UTF-8 JSON。共享端校验格式并显示预览，由用户确认后应用。分享从当前计划生成 JSON，系统文件面板由用户选择保存位置。用户自己写入说明中的敏感信息也会一起导出。
- 照片通过系统选择器取得，读取选中的图像并生成最长边 1800 像素的 JPEG 副本。原始相册文件不变。取消选择、保存失败以及删除由主页面接收结果。
- `Pulse.swift` 使用原生 AVAudioPlayer 和单调时钟。在系统媒体音量下播放一秒节拍，倒计时结束时播放三声。开启了后台音频，可锁屏播放。断开耳机或出现音频中断会暂停训练提示，返回后可手动继续。系统结束应用或手动划掉应用会停止计时。

## 验收建议

可在全新模拟器检查切换模板、重复动作分开打卡、重开应用保留记录，以及手机文件面板的导出和导入。真机还应检查旋转三维模型、图库选图、锁屏节拍、后台倒计时、耳机断开，以及与音乐同时播放的效果。
