# Atlas 知识图谱 V2 试点与发布说明

图谱 V2 使用原有 Atlas 知识 JSON 构建离线工作台。全景展示知识网络，主链依据 Profile 中声明的真实路径分层显示，追溯按方向和跳数展开关系，影响视图展示显式影响边和按配置传播的候选路径。对原有专题图的访问入口为「专题图集」，原有对象详情继续可用。

## 构建预览

在 Atlas 仓库根目录运行。

~~~powershell
python -B scripts/atlas.py build examples/m1-m3/project-knowledge.json --graph-profile examples/m1-m3/graph-profile.json --source-root D:/project/taimm --start-page graphs --theme black-gold --out examples/m1-m3/project-atlas.html
~~~

将主题替换为 `blue-tech` 或 `orange-energy` 可生成其他皮肤。也可在已生成 HTML 的顶栏切换主题。独立输出目录各有一份 manifest。

真实满员力试点复用原分析产物的 281 个对象和 1,338 条关系。Profile 从现有关系中选择 14 个对象提供首屏概览，完整对象列表仍覆盖整个项目。三条声明主路径分别覆盖 POS 同步到 OM 事实、任务消费和进度落表、持续性收益消费。可在范围内从「事实构建」进入影响模式查看候选路径。

~~~powershell
python -B scripts/atlas.py build 'D:/project/taimm/doc-req/满员力产品设计/atlas-output/project-knowledge.json' --graph-profile examples/graph-v2/manyuanli/graph-profile.json --start-page graphs --theme black-gold --out output/manyuanli/project-atlas.html
~~~

## 兼容性与验证

- 核心协议仍接受 Schema 1.0.0。旧知识 JSON 可以省略 Profile 构建；主链入口会提示缺少声明，专题图仍可打开。新版 Profile 独立校验对象、关系、路径连贯性和证据格式，manifest 单独记录 Profile 版本及摘要。
- 发布验收使用 Python 校验测试、Node 图谱模型测试及真实 Chromium 本地文件测试。浏览器用例覆盖节点与边、可见证据、筛选、文档跳转及返回、专题图、导出和窄屏。三套主题另行检查渲染效果。
- M1/M3 同时校验本地证据路径和行号。满员力全量试点的历史取证使用固定版本；当前工作区不能复现部分历史路径及行号，因此全量预览通过结构和交叉引用校验，仍需在原版本工作区复核证据文件。
- 当前支持 SVG 和 PNG 导出，以及 Profile 驱动的候选影响传播。ER 物理基数、参与者生命线等专用绘制依赖足够的源数据，当前专题图按原布局显示。Feature & Verify 的 RTM、一致性和测试结果仍依赖对应协议与分析产物。

详见 [图谱设计指南](../../references/graph-design-guide.md)。

~~~powershell
python -B -m unittest discover -s scripts -p 'test_*.py'
node --test scripts/test_graph_model.cjs
node scripts/graph_browser_test.cjs --chromium 'C:/path/to/chrome.exe' --pilot output/manyuanli/project-atlas.html examples/m1-m3/project-atlas.html
~~~
