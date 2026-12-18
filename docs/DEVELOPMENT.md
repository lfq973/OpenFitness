# 开发与测试

## 数据流

- `web/index.html` 加载打包在本机的脚本。`controls.js` 读取 `config.json`、动作库、Schema 和注册的模板。`plan.js` 只依赖标准 JavaScript，可在 Node 和 WebView 使用同一校验器。
- `app.js` 管理训练日、历史快照、逐项记录和动作详情。`library.js` 负责搜索、模型预览及销毁。`studio.js` 负责模板、主题和文件交换。`editor.js` 修改有效计划的副本，通过校验才保存。`progress.js` 从历史快照生成趋势图。
- `window.HomeDevice` 将本机存储、声响与计时、系统选图、文件选择、震动、屏幕常亮交给原生实现。iOS 使用 WKWebView 和受限的本地资源协议。Android 使用 WebView 的本地资源拦截。离线预览只用浏览器本地存储。
- 两端数据存储相互独立。状态版本 `version: 1` 和分享格式 `openfitness/1` 分开演进。更改内部格式时同步检查两个原生保存入口，旧数据解析失败不得覆盖。导入计划只能替换 `program` 和必要的周期状态。
- 每个日期首次创建动作记录时保留当日安排。计时器标识还会区分组次与左右。新模板复用旧位置时，已保存日期仍按原动作显示。训练记录不经文件交换。跨版本应保留已使用的内置动作编号。

## 运行验证

在根目录用 `./build.sh check` 检查所有模板、日历边界、错误输入、动作库、GLB 和海报。仅需 Node.js 20+。验证单个分享文件可用 `node tools/check.cjs week.json`。

可选的界面测试需要安装锁定的开发依赖。首次安装会从包源及浏览器分发站获取依赖。已有 Chrome 时可设置 `BROWSER` 为可执行文件路径并跳过安装 Chromium。

```sh
npm ci
npx playwright install chromium
npm run test:ui
```

测试自建本地端口和隔离的浏览器上下文。它会验证空白个人资料、两个示范库、记录和进步、可选文本动作、导出内容、错误导入、同日重复动作、跨日计划、编辑及多种屏宽。测试中的点击路径针对随附的三个示例 `home`、`strength` 和 `custom`。大幅改变示例时请更新测试定位器。设置 `SHOTS` 可指定本地截图目录。3D 回归见 [动作维护](MOTION.md)。

## 从零构建到交付

1. 通读 [iOS](../ios/README.md) 和 [Android](../android/README.md) 构建要求。构建产物只会写入 `build/`。Android 本地测试密钥另存于用户目录。移动或备份密钥时不要发送给代码托管服务。
2. 用模拟器分别完成一次开始训练、组间暂停、打卡、照片选择、导入和导出。以同一份计划互导后，比较两个文件中的数据。改变计划再重启，确认当前已打卡的训练没有改变。发布前在目标真机检验音量、锁屏、耳机和后台中断。
3. 本地 Git 项目完成审查和提交后，可通过以下命令打包已提交的源码并检查产物。审查脚本检查常见个人路径、密钥文件、项目元数据、意外包含的照片、缺失或过期的共享资源，不能代替对截图和自由文本的人工审查。

```sh
git archive --format=zip --prefix=OpenFitness/ -o build/OpenFitness-source.zip HEAD
python3 tools/audit.py build/OpenFitness-source.zip build/android/OpenFitness.apk build/ios/OpenFitness.app
```

新素材请附原作者、来源、许可、修改说明和验证图片。把文件放入 `web/` 之前，确认该文件适合随两端应用公开分发。
