# RoboAgent

多阶段协同调度机器人系统 · A Robotic System for Multi-Stage Coordination and Scheduling

[浏览项目网页 · Open the project site](https://southstring-k.github.io/RoboAgent/)

首页展示 Unitree G1 在 Blender 实验室里的递水任务，以及 G1 与行人交错行走的[真机测试](https://southstring-k.github.io/RoboAgent/#real-world)。递水演示按 MuJoCo 记录的姿态渲染。[方法页](https://southstring-k.github.io/RoboAgent/project-demo.html#simulation)保留多机位回放、任务路线和机载画面。实时下达指令需要完整的本地仿真环境。

静态网站位于 `nav-showcase/dist`。GitHub Pages 从 `gh-pages` 分支根目录发布。更新主分支的网站内容后，可在本仓库执行以下命令同步发布分支。

```sh
git subtree push --prefix=nav-showcase/dist origin gh-pages
```
