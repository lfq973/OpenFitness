# 维护离线 3D 动作库

iOS 和 Android 读取同一份 `web/`。应用安装时已包含两套播放器、模型和海报，常规改课表或编译客户端都无需运行 Blender 或 npm。每个示范有三张真实 3D 渲染的离线图。没有 WebGL 时按顺序播放，仍可暂停及重播。橙色表示本动作关注的区域，颜色深浅不代表测得的肌肉活动量。

## 只想改训练内容

在 [动作库](../web/exercises/library.json) 查找动作，计划的 `exerciseId` 使用库中 `id`。例如，`gym_leanAway` 的播放器标识是 `anatomy:leanAway`。每次把动作排进课表，都给它一个独立、稳定的 `slotId`，避免两次训练互相打卡。同一动作可以在不同模型上有多个版本。新动作暂时没有匹配的演示时，使用自建文字动作即可。

| 示范 | 动作标识示例 | 生成源码 | 应用资源 |
| --- | --- | --- | --- |
| 居家 | `gobletSquat` | [poses.js](../tools/motion/poses.js) 和 [strength.js](../tools/motion/strength.js) | [catalog.json](../web/motion/catalog.json)、`female-athlete.glb`、`posters/` |
| 肌肉 | `anatomy:pullUp` | [full-motions.js](../tools/anatomy/full-motions.js) 引入各动作组 | [Full3D-catalog.json](../web/anatomy/Full3D-catalog.json)、`athlete-full.glb`、`full3d-*-poster.png` 和 `frames/` |

## 调用播放器

按顺序加载 `motion/viewer.js`、`anatomy/viewer.js` 和 [motion/bridge.js](../web/motion/bridge.js)。播放器只接受内置目录中的 ID。不要将计划中的值当作 URL 或脚本。容器需要设置宽高。

```js
const id = 'anatomy:pullUp'
const imgURL = OFMotion.poster(id)
const scene = OFMotion.mount(document.querySelector('#demo'), id)
await scene.ready
console.log(scene.state.mode) // webgl 或 frames
scene.pause()
scene.replay()
if (scene.state.mode === 'webgl') scene.back()
// 页面离开时执行，释放渲染上下文、计时器和图片
scene.destroy()
```

`OFMotion.ids` 提供全部可用 ID。`poster()` 对未知 ID 返回空字符串。`mount()` 遇到未知 ID 会抛错。以 `motionready` 事件跟踪加载完成及运行时渲染降级。使用 `pause()`、`play()` 响应前后台切换，关闭演示时调用 `destroy()`。肌肉示范还提供 `motionstage` 事件和 `setSpeed(.5)`。

## 增加一个动作

1. 选一套现有骨架。居家动作在 `tools/motion/strength.js` 的 `added` 和 `strengthPose` 中增加条目和采样实现。肌肉动作在 `tools/anatomy/motions/` 里按[骨架约定](../tools/anatomy/motions/CONTRACT.md)编写采样函数，可参考 [arm-accessories.js](../tools/anatomy/motions/arm-accessories.js)。增加整组时将它登记到 `full-motions.js` 中，包括重名检查。
2. 按下方命令重建对应播放器和目录。目录键仅包含字母、数字、下划线和连字符，且首字符必须是字母。`anatomy:` 是网页桥接层使用的前缀。
3. 通过 `render.cjs --write` 生成新动作的三张离线图。浏览器脚本使用真实 WebGL 逐帧渲染。修改模型或姿态后也要重新生成相应图像。
4. 将新动作写入 `web/exercises/library.json`，填写中文动作名、目标部位、器材、准备、发力、控制、避错和简化做法。动作 ID 与动画 ID 可不同。保留旧 ID，以便读取历史和其他人分享的计划。
5. 验证三维视角和离线图，特别关注起始、顶峰、回程和衔接处的关节方向、握持、脚底接触及器械穿插。自动检查用于识别渲染和骨架异常，仍需人工查看动作。

## 构建和验证

以下命令从仓库根目录执行。第一条仅使用 Node 内建库，检查两个目录的来源、计划动作引用、GLB 结构、海报、离线图及许可文件。数量由动作库推导。

```sh
node tools/motion/validate.mjs
node tools/motion/test-poses.mjs

(cd tools/motion && npm ci && npm run build && npm test)
(cd tools/anatomy && npm ci && npm run build && npm test)
```

两套播放器均锁定 Three.js 0.180.0、esbuild 0.25.10。首次安装 npm 包需要可用的依赖源或缓存。只需重建改动的那套。请勿手改 `web/` 内压缩后的播放器。

浏览器测试使用 Playwright 和带 WebGL 的 Chromium。使用项目可解析的 Playwright 包及浏览器，或通过 `NODE_PATH` 和 `CHROME` 指定。本地浏览器测试拦截所有请求并从磁盘读取资源，外部请求会导致失败。

```sh
# 检查指定示范和两种无 WebGL 降级路径
node tools/motion/render.cjs gobletSquat anatomy:leanAway

# 重新生成所列动作的海报和分步图。省略 ID 时重建两套库的全部图
node tools/motion/render.cjs --write gobletSquat anatomy:leanAway

# 实际加载全体场景，验证播放、暂停、销毁和居家骨架
node tools/motion/render.cjs --rig
node tools/motion/validate.mjs
```

## 重建人物模型

两套头部都用项目自带的 MakeHuman CC0 面部网格塑形，分别调整脸型、眉形和发型。男模保留原有躯干和四肢的肌肉结构，播放器将主体色调从银灰调为暖灰，仍用橙色提示目标肌群。

[基础模型目录](../tools/portrait/base/)包含已绑定骨骼的 `female-athlete.glb` 和 `athlete-full.glb`。只调整头部时，修改 [build.py](../tools/portrait/build.py) 即可。生成和检查模型只需 Python 3.9+ 标准库。最后用上文的 Playwright 环境刷新两套动作库的海报和分步图。

```sh
python3 tools/portrait/build.py
python3 tools/portrait/test.py
node tools/motion/render.cjs --write
```

生成结果写入 `web/motion/female-athlete.glb` 和 `web/anatomy/athlete-full.glb`。检查脚本验证网格、材质、蒙皮和颈部裁切。还需从多个角度查看转头、俯身和仰卧时的头颈衔接。

如需从源数据重建居家基础模型，先运行以下 Blender 4.5 命令，再执行上面的三步。它会覆盖 `tools/portrait/base/female-athlete.glb` 和 `web/motion/athlete-rig.json`。可编辑的 Blender 文件写入 `build/editor/`，可能含本机路径，请勿加入发行包。仓库不含肌肉模型原作者的建模工程。

```sh
blender --background --factory-startup --python tools/motion/build_model.py
```

## 素材来源及标注

- 居家模型来自 [MakeHuman](https://github.com/makehumancommunity/makehuman) 和 [MPFB](https://github.com/makehumancommunity/mpfb2) 的 CC0 数据。[源数据](../tools/motion/sources/)和[生成脚本](../tools/motion/build_model.py)随仓库提供。服装、器械和动作由项目制作。详见[来源说明](../web/motion/credits.txt)和 [CC0 文本](../web/motion/MakeHuman-CC0.txt)。
- 肌肉模型原作是 [Ruslan Gadzhiev 的 Male Body Muscular System](https://sketchfab.com/3d-models/male-body-muscular-system-anatomy-study-991eb96938be4d0d8fadee241a1063d3)。更换头部后，分发肌肉模型及其截图、海报、分步图时仍需保留[作者署名和改编记录](../web/anatomy/MuscleModel-NOTICE.txt)及 [CC BY 4.0 许可](../web/anatomy/MuscleModel-LICENSE.txt)。原作者未对训练内容作背书。
- 渲染器使用 [Three.js](https://github.com/mrdoob/three.js)，MIT 许可文本随[居家](../web/motion/ThreeJS-LICENSE.txt)和[肌肉](../web/anatomy/ThreeJS-LICENSE.txt)模块一同分发。贡献其他模型时，请同时提供来源、许可和改编说明。
