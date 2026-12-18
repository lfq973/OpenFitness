# OpenFitness Android

Android 8.0 及以上。界面、动作库、训练计划和三维模型都打包自项目根目录的 `web/`。本地 WebView 使用相对路径加载这些资源，应用没有网络、相机或全盘存储权限。

## 生成独立 APK

在项目根目录执行。安装 JDK 17、Python 3.9+、Android SDK Platform 35 和 Build Tools 35.0.0 后，这条构建路径不需要联网或安装 Gradle。非标准安装目录请设置 `JAVA_HOME` 和 `ANDROID_HOME`。

```sh
./android/build.sh
```

Windows 可直接执行 `py -3 android/build.py`。脚本依次调用资源编译器、Java 编译器、D8、zipalign、apksigner，逐一核对打包后的资源，验证签名及对齐。所有步骤通过才会更新 `build/android/OpenFitness.apk`。

首次构建会在 `~/.openfitness/debug/<应用 ID>/` 生成独立的本地测试密钥和随机密码文件。这些文件应保存在仓库外，切勿随源码、日志或 APK 分享。在同一台机器上用原 ID 再次构建会复用它们。要换电脑继续覆盖安装，请私下备份并迁移整对文件。其他人编译的包即使 ID 相同，也可能无法覆盖你已安装的版本。卸载或清除应用数据会移除本机保存的训练记录与照片副本。

## 自定义自己的版本

两端共享的名称、版本、Android 应用 ID 分别读取 `web/config.json` 的 `name`、`version`、`androidId`。在配置中改好自己的 ID，可与原版共存。无需修改 Java 命名空间。只想临时替换 Android 的启动器名称和 ID，可以这样构建。

```sh
OF_APP_ID=org.example.dailyworkout OF_APP_NAME=我的训练 OF_VERSION_CODE=3 ./android/build.sh
```

| 环境变量 | 作用 |
| --- | --- |
| `OF_APP_ID` | 优先于 `androidId`。默认 `org.openfitness.community.android` |
| `OF_APP_NAME`、`OF_VERSION_NAME` | 覆盖 Android 原生名称和版本，网页内的品牌仍从配置读取 |
| `OF_VERSION_CODE` | 默认 3。更新已发布的应用时递增 |
| `OF_BUILD_TOOLS` | CLI 使用的 Build Tools 目录版本，默认 35.0.0 |
| `OF_DEBUG_KEY_DIR` | CLI 存放各应用测试密钥的父目录，默认 `~/.openfitness/debug` |

自签分发包时同时设置 `OF_KEYSTORE`、`OF_KEY_ALIAS`、`OF_STORE_PASS_FILE`，分别指向已有密钥库、别名和密码文件。若密钥密码不同，再设置 `OF_KEY_PASS_FILE`。密码文件第一行为密码。CLI 不会把密码明文放到命令行。避免将任何签名或个人文件放入 `web/`。

## 在 Android Studio 中调试

打开 `android/` 文件夹，使用 JDK 17 和本地 Gradle 8.9。工程采用 Android Gradle Plugin 8.7.3。首次同步需要从 Google Maven、Maven Central 获取构建依赖。本仓库没有附带 Gradle Wrapper。也可在 `android/` 运行以下命令。

```sh
gradle :app:assembleDebug
```

调试版在应用 ID 后附加 `.preview`，使用 Android Studio 调试签名，产物为 `android/app/build/outputs/apk/debug/app-debug.apk`。它与上面 CLI 生成的安装包可并存，训练记录互不影响。Gradle 调试不使用 CLI 的密钥设置。

## 原生接口与验证

- `MainActivity` 注册 `window.HomeDevice`，用 AtomicFile 存储本地状态。只向打包页面提供桥接能力。保留 `LocalContent` 对请求来源、路径和外部跳转的限制。新增资源类型时同步更新 MIME 映射。
- `Documents` 使用系统文件选择器。导入只接受不超过 512 KiB 的 UTF-8 文本，交给共享计划校验器预览并确认。导出使用 `web/studio.js` 生成的计划 JSON。选取照片会缩放并重新编码成独立 JPEG 副本。
- `PulseService` 处理每秒节拍、倒计时和结束音。从系统任务管理中停止应用，或省电策略终止前台服务后，声音可能停止。测试时检查媒体音量，并在系统允许的情况下验证锁屏和耳机断连行为。
- 回归时在同一天加入两次相同动作，只勾选其中一次。重启后确认另一项仍未完成。导出计划，在另一设备导入，确认计划中没有本机打卡、个人资料或照片。
