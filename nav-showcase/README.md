# RoboAgent

双语静态项目页。解压后用 Chrome 或 Edge 打开 `dist/index.html` 即可放映。视频、点云、照片、模型与脚本均在包内。三维自由旋转需要 WebGL；系统会在 WebGL 不可用时显示预渲染机位。触屏支持切换章节与拖动对照分隔线。

## 页面内容

- 归档的坐姿递水录像展示 G1 从办公桌取水，递给坐在沙发上的医生。
- 第三步输入自然语言指令后，本地服务启动新的 MuJoCo 任务，网页显示该次仿真的画面、阶段和终态。例句包括「把桌子上的水递给医生」和「把桌子上的水递给家具区的女人」。
- 录制好的坐姿递水与柱旁投放仍可在「仿真录像」中对照观看。两条记录从同一位置出发，在同一张桌上取瓶，在走廊分岔。
- 技能库包括导航、抓取与递交。完整任务在 MuJoCo 中运行。
- 页面底部可以下载带字幕的递水讲解。切换语言会翻译网页及交互说明，保留录像已有的字幕。

首页采用中英对照标题和静态封面。「语义目标」可查看场地实测颜色、语义实例及原始地图录像。「技能执行」可播放两段 MuJoCo 中的 SmolVLA 运行记录，分别演示抓取与递交。[技能录像来源](dist/assets/paper/vla-execution-provenance.json)

## 材料和时间轴

| 网页素材 | 项目源数据 | 制作方式 |
|---|---|---|
| RGB-D 探索录像 | `concept_official/data/arena06_part1/rgbd` | 西侧办公区实测 RGB 与深度，取同一段采集时间，深度用伪彩色显示 |
| 三维总览 | `concept_official/data/real2sim/site`、`concept_official/data/scene_all/surface_merged.npz` | 将场地模型与降采样的注册点云放入同一坐标系，展示用家具有细化网格 |
| 同机位对照 | `concept_official/data/real2sim/tools/r2s_common.py` 及对应采集序列 | 依据 D455 位姿和内参，将相邻帧 RGB 按实测深度重投影。部分颜色依赖模型表面，缺失处使用仿真几何。目标实拍 RGB 和深度均未参与该视图重建 |
| 办公室递水 | `Agent_system/logs/reconstructed_office_demo/坐姿递水拍摄工程.zip` 与 `坐姿递水运行记录.json` | 原始控制状态按 50 Hz 记录，25 fps 回放经剪辑，含导航加速和画面停留；各机位、机载 RGB、深度与路径图共用 57.36 秒展示时间轴 |
| 语义地图 | `Agent_system/data/nav_map/site_occ_5cm.npz`、`concept_official/data/real2sim/site/objects.json` | 5 cm 栅格、8 个区域与 133 个对象；对象尺寸与锚点以米为单位 |
| 方法与代码节选 | 项目方法汇报、`Agent_system/harness_core/skill_interface.py` | 以项目的技能接口和返回证据解释运行过程 |

## 仿真场地漫游

在「从实景到仿真」一节点击「进入仿真场地漫游」，也可以直接打开 `dist/environment/index.html`。可选择九个场地机位或鸟瞰，旋转、平移和缩放相机。场地、家具与照明来自项目仿真模型。无 WebGL 2 的设备会播放仿真场地导览。

递水任务回放的斜视、侧视、俯视和透视机位共用同一段 MuJoCo 仿真记录。主页面的同位姿相机对比还可查看 D455 实拍与配准结果。

## 本地实时仿真

在完整项目的根目录运行 `python nav-showcase/preview.py`，打开 [本地 Step 3](http://127.0.0.1:8768/Humanoid-Nav/#simulation)。任务进程使用本机项目的模型、配置和 MuJoCo 环境，默认解释器为 `~/anaconda3/bin/python`，可用 `ROBOAGENT_SIM_PYTHON` 指定。输入指令后点「运行任务」。本机每次运行一个任务；页面可停止任务，刷新后会重新连接当前任务。

实时画面以 800 × 450 输出，在独立渲染线程中按最高 30 帧/秒采样物理姿态，通过 MJPEG 长连接显示。地图和任务状态单独更新。G1 前往取物桌时后台加载抓取模型，若到桌边时模型仍在准备，页面会显示等待状态。完整任务结束后保留最后一帧。

GitHub Pages 与直接打开 HTML 支持离线录像和地图浏览。实时仿真依赖随项目运行的计算服务。

实时场地使用 `Agent_system/configs/semantic_map.yaml` 中的三个人物。家具区的女士坐在 (4.21, −0.65) m，医生站在 (3.75, 1.05) m，工人位于办公区。两种指令使用同一张取物桌、同一瓶水及同一机器人起点。系统按指令中的区域、称谓和坐站姿态查询场地；描述匹配多人或与地图矛盾时会提示补充。Nav2 以该人物的位置选择家具区入口，局部控制器对准手掌。女士在茶几南侧伸左手接瓶，使用原人物骨架生成的接水姿势。实时地图同时显示静态占据栅格上的全程预规划、Nav2 根据障碍物更新的当前路段，以及浏览器实测的位置轨迹。最后接近手掌的动作由局部控制器执行。上层规划器优先调用 Kimi，可用场景模板完成规划。Harness 依次调度导航、抓取、运送与交接。抓取先运行机载相机驱动的 SmolVLA；如触觉检查失败，仿真回到本次运行的桌边状态并用几何抓取控制器重试。最后，右臂根据瓶子与目标掌面的相对位置调整动作。收到持续的目标掌面承托、机器人双手脱离及瓶子稳定的接触证据后，网页才显示成功。

## 托管到 GitHub Pages

本目录可作为独立仓库的根目录。将本目录内容推送到 `main` 后，在仓库的 **Settings → Pages → Source** 选择 **GitHub Actions**，从 **Actions** 手动运行 **Deploy showcase to GitHub Pages**，或再向 `main` 推送更改。工作流只发布 `dist/`。相对资源路径支持账号域名及项目子路径。

也可以将 `dist/` 内的文件（含 `.nojekyll`）直接放在 GitHub Pages 的已配置发布目录中。这些静态展示资源可以直接托管；实时任务使用上文的仿真服务。

[GitHub Pages 工作流说明](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
