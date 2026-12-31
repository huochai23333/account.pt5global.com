# 授信额度

当前范围：开发中。

## 业务与阅读顺序

同一客户档案共用授信账户。客户老板填写姓名、在线确认协议、手写签名并提交开通申请。客户可在普通批发或库存订单中逐笔申请用信，订单显示批准金额和自付金额。收款和退款在线下办理。

数据流：[客户授信列表](../../../components/dashboard/credit/credit-directory.tsx)仅显示已注册并绑定账号的客户。管理员可筛选已申请授信的客户并查看详情。已开通授信的客户可查看已用信订单，从普通批发或库存订单申请用信。滑块和金额输入框同步，提交时预留额度，审批后按批准值入账。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

管理员、财务或所属业务组长任一人可审批并确认到账。组长的审批范围限本组，含本人负责的订单。管理员、财务和所有业务组长均可查看与下载敏感资料。业务员不能审批，运营没有授信入口。

完成依据：用订单类型、订单编号和客户档案核对预留、批准与自付金额。到账后核对本金、费用和额度恢复记录。金额、权限和资料访问须独立读回验证。

## 常见维护

从[订单入口](../../../components/dashboard/credit/credit-order.tsx)、[授信工作台](../../../components/dashboard/credit/credit-dashboard.tsx)和[数据库迁移](../../../../PT5-dropshipping-supabase/supabase/migrations/20261230113000_pt5_credit_facility.sql)追踪写入与权限。库存订单付款登记与授信还款的关系见[库存订单说明](../explanation/customer-inventory-flow.md)。

验证入口：在本地隔离环境运行[授信数据库测试](../../../scripts/pt5-credit/tests/README.md)和[授信组件联测](../../../scripts/pt5-credit/ui-tests/README.md)，再核对六个岗位的授信入口。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`credit_action`、`credit_customers`、`credit_directory`、`credit_documents`、`credit_orders`、`credit_snapshot`。

源码中直接引用的数据表/存储桶：`credit-evidence`。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: scripts/pt5-credit/tests/01-access.test.sql](../../../scripts/pt5-credit/tests/01-access.test.sql)
- [web: scripts/pt5-credit/tests/02-application.test.sql](../../../scripts/pt5-credit/tests/02-application.test.sql)
- [web: scripts/pt5-credit/tests/03-orders.test.sql](../../../scripts/pt5-credit/tests/03-orders.test.sql)
- [web: scripts/pt5-credit/tests/04-history.test.sql](../../../scripts/pt5-credit/tests/04-history.test.sql)
- [web: scripts/pt5-credit/tests/05-fees.test.sql](../../../scripts/pt5-credit/tests/05-fees.test.sql)
- [web: scripts/pt5-credit/tests/06-currency.test.sql](../../../scripts/pt5-credit/tests/06-currency.test.sql)
- [web: scripts/pt5-credit/tests/07-directory.test.sql](../../../scripts/pt5-credit/tests/07-directory.test.sql)
- [web: scripts/pt5-credit/tests/concurrency.sql](../../../scripts/pt5-credit/tests/concurrency.sql)
- [web: scripts/pt5-credit/tests/fixtures.sql](../../../scripts/pt5-credit/tests/fixtures.sql)
- [web: scripts/pt5-credit/tests/run-credit-db.mjs](../../../scripts/pt5-credit/tests/run-credit-db.mjs)
- [web: scripts/pt5-credit/tests/setup.sql](../../../scripts/pt5-credit/tests/setup.sql)
- [web: scripts/pt5-credit/ui-tests/application.mjs](../../../scripts/pt5-credit/ui-tests/application.mjs)
- [web: scripts/pt5-credit/ui-tests/browser.mjs](../../../scripts/pt5-credit/ui-tests/browser.mjs)
- [web: scripts/pt5-credit/ui-tests/build.mjs](../../../scripts/pt5-credit/ui-tests/build.mjs)
- [web: scripts/pt5-credit/ui-tests/entry.tsx](../../../scripts/pt5-credit/ui-tests/entry.tsx)
- [web: scripts/pt5-credit/ui-tests/flows.mjs](../../../scripts/pt5-credit/ui-tests/flows.mjs)
- [web: scripts/pt5-credit/ui-tests/isolated-db.mjs](../../../scripts/pt5-credit/ui-tests/isolated-db.mjs)
- [web: scripts/pt5-credit/ui-tests/landing.mjs](../../../scripts/pt5-credit/ui-tests/landing.mjs)
- [web: scripts/pt5-credit/ui-tests/run.mjs](../../../scripts/pt5-credit/ui-tests/run.mjs)
- [web: scripts/pt5-credit/ui-tests/transpile.mjs](../../../scripts/pt5-credit/ui-tests/transpile.mjs)
- [web: scripts/pt5-credit/ui-tests/transport.ts](../../../scripts/pt5-credit/ui-tests/transport.ts)
- [web: tests/e2e/credit-navigation.spec.ts](../../../tests/e2e/credit-navigation.spec.ts)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [components/dashboard/credit/application-copy.ts](../../../components/dashboard/credit/application-copy.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/application-evidence.ts](../../../components/dashboard/credit/application-evidence.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/application-form.tsx](../../../components/dashboard/credit/application-form.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/credit/application-panel.tsx](../../../components/dashboard/credit/application-panel.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/application-record.tsx](../../../components/dashboard/credit/application-record.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/application-signature.tsx](../../../components/dashboard/credit/application-signature.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/approval-common.tsx](../../../components/dashboard/credit/approval-common.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/approval-copy.ts](../../../components/dashboard/credit/approval-copy.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/approval-panel.tsx](../../../components/dashboard/credit/approval-panel.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/credit-copy.ts](../../../components/dashboard/credit/credit-copy.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/credit-dashboard.tsx](../../../components/dashboard/credit/credit-dashboard.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/credit-directory.tsx](../../../components/dashboard/credit/credit-directory.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/credit-management.tsx](../../../components/dashboard/credit/credit-management.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/credit-order.tsx](../../../components/dashboard/credit/credit-order.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/invoice-copy.ts](../../../components/dashboard/credit/invoice-copy.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/invoice-dialog.tsx](../../../components/dashboard/credit/invoice-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/credit/invoice-panel.tsx](../../../components/dashboard/credit/invoice-panel.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/invoice-periods.ts](../../../components/dashboard/credit/invoice-periods.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/credit/use-credit-account.ts](../../../components/dashboard/credit/use-credit-account.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/credit/use-credit-orders.ts](../../../components/dashboard/credit/use-credit-orders.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [lib/credit-agreement-pdf.ts](../../../lib/credit-agreement-pdf.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/credit-agreement.ts](../../../lib/credit-agreement.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/credit-invoice-types.ts](../../../lib/credit-invoice-types.ts) | 待审候选：数据形状与输入输出类型 |
| [lib/credit-types.ts](../../../lib/credit-types.ts) | 待审候选：数据形状与输入输出类型 |
