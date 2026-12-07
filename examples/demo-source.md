# 虚构演示系统：订单交易中心
本文件是示例证据，不是实际项目资料。
订单交易域负责下单、核价、支付及结算。
业务流程：创建订单 → 计算应收 → 确认支付 → 完成结算。
计算规则：应收 = max(0, 原价 - 有效优惠)，以分为单位。
订单表 demo_order：id bigint 主键，amount_cent bigint，status varchar(20)。
支付表 demo_payment：id bigint 主键，order_id bigint 逻辑关联订单，amount_cent bigint。
接口 POST /demo/orders/{id}/settle 接收 paymentRef，返回 status。
状态：PENDING → PAID → SETTLED；支付失败保留 PENDING。
模块：交易编排、计价、支付适配器；存储关系数据库。
示例未提供可执行代码、支付渠道真实行为、并发事务实现或部署拓扑。
