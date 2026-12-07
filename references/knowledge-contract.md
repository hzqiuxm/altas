# Atlas Knowledge Contract v1.0.0

数据顶层：`schemaVersion`、`project`、`objects`、`relations`、`diagrams`、`coverage`。具体结构见同目录 JSON Schema 与示例。JSON 使用 UTF-8。

- `project`：name、summary 必需；version、commit、branch、analyzedAt、scope、stack 可选。
- `objects`：稳定 ID、type、name、summary、status、sections、evidence；可选 `details`（模板字段，字符串/数组/表格），`tags`。ID 建议 `DOM-order`、`BR-order-amount` 等，禁止空白；不要用会随排序变化的序号。
- `status`：confirmed（证据确认）、inferred（合理推断）、unknown（待确认）、proposed（建议）。confirmed 必须有证据；状态不是概率，也不保证线上行为已验证。
- `sections`：每项 title、level（1 概览/2 设计/3 实现）、text，可选 `table`（columns、rows）、`code`（纯文本）。渲染器显示所有类型共同的渐进层级；按 type 使用固定模板字段顺序；额外说明放 sections。
- `details`：值可为字符串、字符串数组或表格对象（columns、rows）。缺失字段省略。字段以以下类型表为准；额外扩展字段可显示，但应优先采用标准字段。
- `evidence`：kind（source_code/ddl/config/document/test/git/other）、path、note，选填 symbol、startLine、endLine、revision。路径以项目根为基准，不能含敏感信息。行号从 1 开始，必须成对出现。confirmed 至少一条证据。`--source-root` 检查本地文件存在及行范围，不验证语义真实性；Git 类型不检查路径。
- `relations`：from、to、type、label；可选 status、evidence。禁止悬空引用。每条逻辑边只写一次；自动生成反向导航。建议关系类型 belongs_to、implements、calls、reads、writes、depends_on、governs、triggers、physical_fk、logical_ref 等。推断关系明确状态。
- `diagrams`：id、title、kind、nodes、edges，可选 ownerId、description。节点 id、label，可选 objectId、group、x、y（0–1，节点中心相对坐标，成对使用）；边 from、to，可选 label/status。kind 支持 architecture、domain、flow、sequence、state、er、dependency、dataflow。通用节点图用于表达关系；需要严格 UML/泳道语义时补充 sections 表格。节点无坐标时自动按输入顺序网格排布；复杂图建议分图并明确坐标。
- 单一事实向多个业务分支展开时，可选 `display: "trace"`。保留且仅保留一个没有 `group` 的起始节点，后续节点用 `group` 标记分支，入边的起点排在终点之前。每个分支节点需要入边，起始节点只向外连。该视图将同一分支中依赖层级相同的节点并排展示。
- 需要点击核对的边提供 `label` 和 `inspect`。`inspect.condition` 写实际匹配条件，`inspect.fields` 写关联字段列表，每项含 `name`、`meaning`，`inspect.evidence` 复用现有证据结构。用示例值演示结果时，在图描述及条件中明示示例条件。
- `project.startPage` 可选 `home` 或 `graphs`，省略时打开项目全景。独立图谱示例可用 `graphs` 直接打开关系图谱。
- `coverage`：included、excluded、unknown、conflicts 字符串数组；可选 scannedFiles、totalFiles（明确口径）。统计仅基于对象计数，不将其当成覆盖率。

## 类型与标准 details 字段（固定展示顺序）
| type | 页面模板 | 字段 |
|---|---|---|
| business_architecture | 业务架构 | goals, roles, valueChain, capabilities |
| domain | 业务领域 | purpose, boundaries, capabilities, objects, collaboration |
| capability | 业务能力 | purpose, actors, inputs, outputs, constraints |
| entity | 业务对象 | attributes, behaviors, lifecycle, invariants |
| architecture | 系统架构 | context, containers, components, deployment, mechanisms |
| module | 功能模块 | responsibility, upstream, downstream, functions, mechanisms |
| workflow | 核心流程 | trigger, actors, preconditions, steps, branches, exceptions, postconditions, transaction, idempotency |
| rule | 业务规则 | purpose, trigger, inputs, conditions, expression, output, priority, examples, boundaries |
| table | 数据库表 | tableName, purpose, columns, indexes, constraints, lifecycle |
| api | API 接口 | method, path, auth, request, response, errors, processing |
| state_machine | 状态机 | initial, states, transitions, terminal |
| implementation | 工程实现 | path, symbol, callChain, mechanisms |
| glossary | 术语 | definition, context, aliases |
| metric | 数据指标 | definition, formula, dimensions, source, window, deduplication |
| risk | 技术风险 | severity, impact, evidenceSummary, recommendation, priority |

`details.columns` 等表格示例：`{"columns":["字段","类型","含义"],"rows":[["id","bigint","订单ID"]]}`。单元格使用字符串/数字/布尔/null。所有文本作为纯文本展示，不支持任意 HTML 注入。图表标签和标题也是纯文本。
