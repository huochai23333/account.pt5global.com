# 逐文件审查覆盖快照

由 learning:refresh 按当前模块路径和有效人工摘要生成；check:learning 拒绝过期覆盖表。职责审查与运行验收分别记录。

| 模块 | 已审 | 待审 | 受阻 | 合计 |
| --- | ---: | ---: | ---: | ---: |
| [工作台路由与导航](../modules/workspace.md) | 24 | 15 | 0 | 39 |
| [认证与权限](../modules/auth.md) | 52 | 16 | 0 | 68 |
| [个人中心、账号切换与媒体](../modules/profile.md) | 24 | 24 | 0 | 48 |
| [首页与布局](../modules/home.md) | 31 | 8 | 0 | 39 |
| [共享控件、主题与动效](../modules/design-system.md) | 38 | 13 | 0 | 51 |
| [中英文文案](../modules/localization.md) | 7 | 3 | 0 | 10 |
| [帮助与公开内容](../modules/public-content.md) | 7 | 2 | 0 | 9 |
| [共享读取、恢复与格式工具](../modules/shared-utilities.md) | 23 | 2 | 0 | 25 |
| [汇率与金额换算](../modules/exchange-rates.md) | 45 | 2 | 0 | 47 |
| [线索大厅](../modules/sales-leads.md) | 19 | 16 | 0 | 35 |
| [批发客户、人员与推荐关系](../modules/wholesale-people.md) | 22 | 3 | 0 | 25 |
| [批发订单与费用](../modules/wholesale-orders.md) | 59 | 14 | 0 | 73 |
| [库存订单与专属信贷](../modules/inventory.md) | 23 | 6 | 0 | 29 |
| [物流同步与档案](../modules/logistics.md) | 18 | 2 | 0 | 20 |
| [结汇收款发布与分配](../modules/settlements.md) | 18 | 1 | 0 | 19 |
| [批发提成与推荐佣金](../modules/wholesale-commission.md) | 7 | 7 | 0 | 14 |
| [批发业务参数](../modules/business-settings.md) | 6 | 5 | 0 | 11 |
| [批发 VIP](../modules/vip.md) | 9 | 9 | 0 | 18 |
| [公司费用与员工报销](../modules/expenses.md) | 6 | 10 | 0 | 16 |
| [我的文档与资料文件夹](../modules/documents.md) | 61 | 0 | 0 | 61 |
| [公司模板与云端草稿](../modules/templates.md) | 73 | 5 | 0 | 78 |
| [系统邮件与外部连接](../modules/mail.md) | 105 | 19 | 0 | 124 |
| [工作台 AI 助手](../modules/assistant.md) | 17 | 2 | 0 | 19 |
| [审核中心](../modules/reviews.md) | 7 | 4 | 0 | 11 |
| [公告](../modules/announcements.md) | 12 | 0 | 0 | 12 |
| [账号、人员档案与私有备注](../modules/accounts.md) | 29 | 2 | 0 | 31 |
| [业务操作凭证与共享后台运行](../modules/operations.md) | 20 | 0 | 0 | 20 |
| [开发配置与本地启动](../modules/tooling.md) | 7 | 4 | 0 | 11 |
| [测试、合同与维护脚本](../modules/verification.md) | 682 | 53 | 2 | 737 |
| [数据库迁移与回滚资料](../modules/database-history.md) | 245 | 13 | 0 | 258 |
| **总计** | 1696 | 260 | 2 | 1958 |

逐文件理由见 [manual-review.json](../manual-review.json)。过期或不完整审查计为待审，受限入口只登记。完整门槛为 npm run check:learning:complete。

更新步骤见[逐文件职责审查](../how-to/source-review.md)，业务与环境结果见[改造报告](../implementation-report.md)。
