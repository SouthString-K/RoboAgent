# RoboAgent

面向多阶段任务的机器人协同调度系统 · Multi-stage Coordination and Scheduling Robot System

[浏览项目网页 · Open the project site](https://southstring-k.github.io/RoboAgent/)

项目网页提供中英文切换，可浏览场地语义地图、实景与仿真对照、抓取与递交演示，以及仿真任务录像。第三步可选择给家具区的女士或医生递水，播放真实运行记录；拖动视频时，机器人位置、规划路线和任务阶段同步更新。实时自然语言任务需要在装有完整 RoboAgent 工程、模型与 MuJoCo 环境的计算机上运行。

静态网站位于 `nav-showcase/dist`。GitHub Pages 从 `gh-pages` 分支根目录发布。更新主分支的网站内容后，可在本仓库执行以下命令同步发布分支。

```sh
git subtree push --prefix=nav-showcase/dist origin gh-pages
```
