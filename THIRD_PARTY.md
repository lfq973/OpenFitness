# 素材与许可

项目原创代码采用 [MIT](LICENSE)。三维查看器含以下外部库和模型。分发源码、应用或派生媒体时请保留对应的许可和署名。应用内也可在「计划 → 关于与授权」查看。

| 内容 | 来源与保留说明 |
| --- | --- |
| 肌肉人体、骨骼绑定后的模型、相关三维截图和分步图 | Ruslan Gadzhiev 的 [Male Body Muscular System – Anatomy Study](https://sketchfab.com/3d-models/male-body-muscular-system-anatomy-study-991eb96938be4d0d8fadee241a1063d3)，[CC BY 4.0](web/anatomy/MuscleModel-LICENSE.txt)。已重塑头颈，调整网格、绑定、短裤、肌群颜色、器械和灯光。[详细改编记录](web/anatomy/MuscleModel-NOTICE.txt)。本项目不代表原作者 |
| 居家人体模型及两套头部基础数据 | [MakeHuman 社区](https://github.com/makehumancommunity/makehuman) 与 [MPFB](https://github.com/makehumancommunity/mpfb2) 的基础网格、形态和权重资产，附 [CC0](web/motion/MakeHuman-CC0.txt) 和 [资产说明](tools/motion/sources/MakeHuman-LICENSE.md)。未打包 MakeHuman 应用源码。服装、发型和运动轨迹为项目自制 |
| Three.js 0.180.0 | [Three.js](https://github.com/mrdoob/three.js) 及示例加载器与控制器，已内联到两个播放器。两套 [居家](web/motion/ThreeJS-LICENSE.txt)、[肌肉](web/anatomy/ThreeJS-LICENSE.txt) 许可均保留 |
| 界面线性图标 | [Lucide](https://lucide.dev/) 与其中的 Feather 图标，附 [ISC 和 MIT 许可](web/lucide-license.txt) |
| OpenFitness 图标、跑者插图、计划和自制动作程序 | 采用项目 MIT 许可。涉及上列模型的衍生图像继续适用相应素材许可 |

开发时可选用 Playwright、Prettier、esbuild 和 Blender。源码包不附带这些应用或开发依赖目录。重建细节见 [MOTION.md](docs/MOTION.md)。
