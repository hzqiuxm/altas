# Atlas · 知舆

一套可复用的项目逆向分析规范、机器可读知识协议与确定性离线 HTML 渲染器。AI 负责分析，程序负责呈现。三套主题：蓝色科技 `blue-tech`、橙色活力 `orange-energy`、黑金科技 `black-gold`。

## 安装与使用
解压，将完整 `atlas/` 目录放入你的智能体支持的 Skill 目录（以宿主工具当前配置为准），或在任意支持读取工作区文件的编码智能体中明确要求先读取 `atlas/SKILL.md` 并遵循其中的流程。无需仅复制 SKILL.md，必须保留 references、assets、scripts。

例如把目录放到项目下的 `.agents/skills/atlas/`（仅作为路径示例；不同工具的发现路径不同），然后在智能体中输入：

> 使用 Atlas Skill 对当前仓库进行深度分析，重点关注业务模型、概要设计、数据库、核心业务流程和规则。生成标准化知识 JSON、分析报告及 HTML 知识门户，采用 black-gold 主题。只读分析，不修改业务源代码。

对于不自动发现 Skills 的工具，直接指定实际的 SKILL.md 路径即可。未在所有 AI 宿主中进行安装验证。

## 手动体验（Python 3.9+，无第三方运行依赖）
在本 Skill 目录运行：

```bash
python scripts/atlas.py validate examples/project-knowledge.json --source-root .
python scripts/atlas.py build examples/project-knowledge.json --theme blue-tech --source-root . --out output/project-atlas.html
```

Windows 可将 `python` 替换为 `py -3`。打开输出的 HTML 文件即可；页面顶部主题选择器支持即时切换三套皮肤。重新构建时指定不同 `--theme` 可改变默认主题，不需要重新分析。将真实项目数据替换为生成的 `project-knowledge.json`，`--source-root` 指向对应真实仓库。

## 关系图谱 V2

从「关系图谱」进入工作台，切换全景、主链、追溯和影响视图。节点和连线都可以选中，查看关联知识、关系方向、证据状态与来源。缺少声明主链时，可以查看专题图集。影响视图按知识数据中的显式影响关系和已配置的传播规则提供候选线索。

`graph-profile.json` 是可选的图谱描述文件。它引用知识 JSON 里的对象和关系，定义视图范围、重点对象、主链和洞察。原有 Knowledge Schema 1.0.0 数据及旧专题图可直接重新构建。

以下命令从 Atlas 仓库运行。使用 `--source-root` 时，传入知识 JSON 中各证据相对路径的共同根目录。

```bash
python scripts/atlas.py validate examples/m1-m3/project-knowledge.json --graph-profile examples/m1-m3/graph-profile.json
python scripts/atlas.py build examples/m1-m3/project-knowledge.json --graph-profile examples/m1-m3/graph-profile.json --theme black-gold --out output/m1-m3/project-atlas.html
```

满员力 M1/M3 示例使用演示详单，匹配与记账规则引用分析报告和固定版本源码。 [图谱设计与 Profile 使用说明](references/graph-design-guide.md)

## 工程结构
- `SKILL.md`：AI 执行入口与约束
- `references/`：详细分析手册、知识协议、JSON Schema
- `assets/`：统一页面、CSS Design Tokens、JavaScript 渲染引擎
- `scripts/atlas.py`：校验与构建 CLI
- `scripts/test_atlas.py`：标准库校验测试
- `scripts/browser_test.py`：可选浏览器测试（需 Playwright 与 Chromium）
- `examples/`：虚构示例知识、证据、分析报告及可直接打开的三套 HTML

## 输出
`project-knowledge.json`、`analysis-report.md` 和可选的 `graph-profile.json` 由分析智能体生成，`project-atlas.html`、`manifest.json` 由渲染器生成。默认一份构建目录对应一个 manifest，多主题构建请使用不同目录。

## 当前版本与测试边界
支持 15 类知识对象、分类导航、全局文本搜索、状态筛选、三级阅读、双向关联、证据面板、字段表格和三套主题。专题图可表达架构、流程、依赖、ER、状态、数据流等关系，复杂模型可通过专题分图表达。分析依赖宿主模型读取源码和执行命令的能力。

本地校验使用 `python -B -m unittest discover -s scripts -p "test_*.py"`。浏览器验收应直接打开构建出的 `file://` 页面，检查图谱状态、主题、节点与边详情、文档返回、专题图和窄屏布局。知识、Profile、CSS 和 JS 均由构建器内嵌到 HTML。

## V1.1.0 视觉升级
保留 v1.0.0 知识协议与分析方法，重构主题、品牌图形、导航、指标矩阵、详情页排版和图谱画布。三个主题使用统一的布局与组件，分别采用星图、轨迹、等轴工程图形。可直接对已有 JSON 重新执行 build，无需重新分析。字体使用系统字体，不包含外部资源。
