# 逐文件审查覆盖快照

由 learning:refresh 按当前模块路径和有效人工摘要生成；check:learning 拒绝过期覆盖表。职责审查与运行验收分别记录。

| 模块 | 已审 | 待审 | 受阻 | 合计 |
| --- | ---: | ---: | ---: | ---: |
| [工作台路由与导航](../modules/workspace.md) | 17 | 22 | 0 | 39 |
| [认证与权限](../modules/auth.md) | 43 | 25 | 0 | 68 |
| [个人中心、账号切换与媒体](../modules/profile.md) | 22 | 26 | 0 | 48 |
| [首页与布局](../modules/home.md) | 31 | 8 | 0 | 39 |
| [共享控件、主题与动效](../modules/design-system.md) | 31 | 21 | 0 | 52 |
| [中英文文案](../modules/localization.md) | 7 | 3 | 0 | 10 |
| [帮助与公开内容](../modules/public-content.md) | 7 | 2 | 0 | 9 |
| [共享读取、恢复与格式工具](../modules/shared-utilities.md) | 22 | 3 | 0 | 25 |
| [汇率与金额换算](../modules/exchange-rates.md) | 41 | 9 | 0 | 50 |
| [线索大厅](../modules/sales-leads.md) | 6 | 37 | 0 | 43 |
| [批发客户、人员与推荐关系](../modules/wholesale-people.md) | 14 | 12 | 0 | 26 |
| [批发团队管理](../modules/wholesale-teams.md) | 21 | 1 | 0 | 22 |
| [批发订单与费用](../modules/wholesale-orders.md) | 45 | 34 | 0 | 79 |
| [授信额度](../modules/credit.md) | 0 | 24 | 0 | 24 |
| [库存订单与授信额度](../modules/inventory.md) | 11 | 15 | 0 | 26 |
| [物流同步与档案](../modules/logistics.md) | 17 | 3 | 0 | 20 |
| [结汇收款发布与分配](../modules/settlements.md) | 12 | 9 | 0 | 21 |
| [批发提成与推荐佣金](../modules/wholesale-commission.md) | 2 | 12 | 0 | 14 |
| [批发业务参数](../modules/business-settings.md) | 4 | 7 | 0 | 11 |
| [批发 VIP](../modules/vip.md) | 8 | 10 | 0 | 18 |
| [公司费用与员工报销](../modules/expenses.md) | 2 | 14 | 0 | 16 |
| [我的文档与资料文件夹](../modules/documents.md) | 61 | 0 | 0 | 61 |
| [公司模板与云端草稿](../modules/templates.md) | 70 | 11 | 0 | 81 |
| [系统邮件与外部连接](../modules/mail.md) | 118 | 23 | 0 | 141 |
| [工作台 AI 助手](../modules/assistant.md) | 16 | 3 | 0 | 19 |
| [审核中心](../modules/reviews.md) | 7 | 4 | 0 | 11 |
| [公告](../modules/announcements.md) | 11 | 1 | 0 | 12 |
| [账号、人员档案与私有备注](../modules/accounts.md) | 23 | 8 | 0 | 31 |
| [业务操作凭证与共享后台运行](../modules/operations.md) | 19 | 1 | 0 | 20 |
| [开发配置与本地启动](../modules/tooling.md) | 6 | 5 | 0 | 11 |
| [测试、合同与维护脚本](../modules/verification.md) | 627 | 187 | 2 | 816 |
| [数据库迁移与回滚资料](../modules/database-history.md) | 256 | 26 | 0 | 282 |
| **总计** | 1577 | 566 | 2 | 2145 |

逐文件理由见 [manual-review.json](../manual-review.json)。过期或不完整审查计为待审，受限入口只登记。完整门槛为 npm run check:learning:complete。

更新步骤见[逐文件职责审查](../how-to/source-review.md)，业务与环境结果见[改造报告](../implementation-report.md)。
