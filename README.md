# RoboAgent

多阶段协同调度机器人系统 · A Robotic System for Multi-Stage Coordination and Scheduling

[浏览项目网页 · Open the project site](https://southstring-k.github.io/RoboAgent/)

首页展示 Unitree G1 在 Blender 实验室里的递水任务，以及 G1 与行人交错行走的[真机测试](https://southstring-k.github.io/RoboAgent/#real-world)。递水演示按 MuJoCo 记录的姿态渲染。[方法页](https://southstring-k.github.io/RoboAgent/project-demo.html#simulation)保留多机位回放、任务路线和机载画面。实时下达指令需要完整的本地仿真环境。

在演示电脑上打开[准备离线演示](https://southstring-k.github.io/RoboAgent/present/index.html)，用 Chrome 或 Edge 常规窗口点击「保存到本机」。首次下载约 269 MB，支持暂停和继续。显示「离线演示已就绪」后点击「开始演示」，收藏打开的页面。请使用同一浏览器和用户配置，保留站点数据。离线版可以看录像、模型和任务回放。实时运行 MuJoCo 仍需本地服务。

静态网站位于 `nav-showcase/dist`。GitHub Pages 从 `gh-pages` 分支根目录发布。改动网站后，先在仓库根目录运行 `python nav-showcase/tools/pack_presentation.py nav-showcase/dist` 更新离线校验清单。将清单和网页一起提交到主分支后，可在本仓库执行以下命令同步发布分支。

```sh
git subtree push --prefix=nav-showcase/dist origin gh-pages
```
