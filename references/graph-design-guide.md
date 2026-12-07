# Atlas 关系图谱 V2 使用指南

关系图谱读取知识 JSON 中已有的对象、关系、专题图和证据。可选的 `graph-profile.json` 提供阅读视角、主链和重点提示，使用独立 [Graph Profile Schema](graph-profile.schema.json)。现有 Knowledge Schema 1.0.0 文件可直接构建。

## 选择视角

| 视角 | 适合回答 | 可选 Profile 字段 |
| --- | --- | --- |
| 全景 | 系统的关键对象及协作关系是什么？ | `rootId`、`objectIds`、`nodeHints` |
| 主链 | 业务从哪里开始，经过哪些已知步骤和独立分支？ | `rootId`、`mainPaths` |
| 追溯 | 当前规则、对象或结果与哪些实现、接口、表和证据相连？ | `rootId`、`objectIds` |
| 影响 | 已有影响记录指向哪些对象？从哪些关系可以找出需验证的候选？ | `rootId`、知识数据中的 `affects`、可选 `propagationRules` |
| 专题图集 | 原分析指定的流程、时序、ER 等如何阅读？ | 原知识 JSON 的 `diagrams` |

对象、关系及洞察各自使用声明的状态。确认关系的占比由当前可见关系计算，分母为零时显示不适用。静态分析得到的候选影响仍需对应的运行、测试或评审证据确认。

## 写一份 Profile

1. 为各视角写清楚要回答的问题。使用 `objectIds` 限定专题范围，用 `rootId` 指明入口或当前阅读焦点。
2. 使用 `nodeHints` 标出当前视角的核心对象、支撑对象和证据对象，按业务域归组。节点权重仅影响该视图。
3. 在 `mainPaths[].relations` 按顺序写入关系引用。每条包含 `from`、`to`、`type`，须与知识 JSON 中的原始关系完全一致。上一条的终点与下一条的起点应一致。并行分支分别声明路径，可共享同一个起点。
4. 用 `insights` 记录确有依据的说明、风险和证据缺口。已确认洞察须包含证据条目。证据路径沿用知识 JSON 相对路径，行号与 `revision` 对应到分析使用的版本。
5. 给案例中的演示角色、流程条件和结论写清边界。Profile 不增加事实层的对象和关系，关系不足时使用专题图集或保留未知结论。

需要用关系推导影响候选时，逐项配置 `propagationRules`，指定关系原始 `type`、探索 `direction` 和适用理由。例如通过向外的 `triggers` 检查下游消费，通过向内的 `logical_ref` 检查引用方。每条规则以变更场景为依据，查得的路径仍是待验证候选。

满员力 [M1/M3 示例](../examples/m1-m3/graph-profile.json)从同一虚构助教课事实展开 M1、M3 任务和提成三条已声明路径。案例对象、匹配条件、关联字段及证据来自配套知识 JSON。 [满员力试点 Profile](../examples/graph-v2/manyuanli/graph-profile.json)引用全量项目知识，串起 POS 同步、OM 事实、任务与提成的独立消费。

## 构建与检查

```bash
python scripts/atlas.py validate project-knowledge.json --graph-profile graph-profile.json --source-root path/to/source-root
python scripts/atlas.py build project-knowledge.json --graph-profile graph-profile.json --theme black-gold --source-root path/to/source-root --out output/project-atlas.html
```

使用 `--source-root` 可检查本地证据路径和行范围。源材料来自多个仓库时，应先约定共同路径根目录，并保留各仓库的版本信息。构建产物包含 HTML 与同目录 manifest。直接打开 HTML，验证主链、证据、筛选、跳转和专题图仍能阅读，再分别检查桌面与手机布局。
