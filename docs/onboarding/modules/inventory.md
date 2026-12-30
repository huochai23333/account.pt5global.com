# 库存订单与授信额度

当前范围：启用。

## 业务与阅读顺序

为已关联账号的客户维护库存订单、商品和附件。客户可逐单申请用信，批准后查看用信金额与自付金额。

数据流：工作台批发 inventory-orders → wholesale-section-page → getCustomerInventoryPageData → CustomerInventoryClient → 专用弹窗与数据库规则。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

管理员、业务组长、业务员和财务可维护。客户仅能对自己的订单申请用信。管理员、财务或所属业务组长任一人可审批。业务员不能审批。

完成依据：订单编号和 revision、余额及审核或还款记录共同证明写入。附件要核对同一订单和路径的登记及 Storage 对象。

## 常见维护

见[库存订单数据流](../explanation/customer-inventory-flow.md)。筛选按原订单付款状态执行。额度、管理费和还款在[授信额度](credit.md)维护。[原库存信贷审查记录](../reference/retired-inventory-credit-reviews.json)仅供追溯。

验证入口：node --experimental-strip-types --test scripts/learning/customer-choices.test.mjs 和 npm run test:learning:browser -- customer-inventory-attachment-recovery。库存订单端到端用例在隔离实例执行。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`cancel_customer_inventory_order`、`create_customer_inventory_order`、`delete_customer_inventory_order_list_attachment`、`manage_customer_inventory_order_credit`、`mark_customer_inventory_order_paid_in_full`、`record_customer_inventory_credit_repayment`、`register_customer_inventory_order_list_attachments`、`replace_customer_inventory_order_items`、`review_customer_inventory_credit_batch`、`review_customer_inventory_credit_extension`、`submit_customer_inventory_credit_applications`、`submit_customer_inventory_credit_extension`、`update_customer_inventory_order`、`update_customer_inventory_order_notes`。

源码中直接引用的数据表/存储桶：`customer_inventory_order_items`、`customer_inventory_order_list_attachments`、`customer_inventory_orders`、`wholesale_customers`。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: scripts/learning/customer-inventory-salespeople.test.mjs](../../../scripts/learning/customer-inventory-salespeople.test.mjs)
- [web: tests/e2e/customer-inventory-orders.spec.ts](../../../tests/e2e/customer-inventory-orders.spec.ts)
- [web: tests/learning/customer-inventory-attachment-recovery.spec.ts](../../../tests/learning/customer-inventory-attachment-recovery.spec.ts)
- [supabase: supabase/tests/customer_inventory_orders_and_credit.sql](../../../../PT5-dropshipping-supabase/supabase/tests/customer_inventory_orders_and_credit.sql)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [components/dashboard/customer-inventory/customer-inventory-attachments-dialog.tsx](../../../components/dashboard/customer-inventory/customer-inventory-attachments-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-client.tsx](../../../components/dashboard/customer-inventory/customer-inventory-client.tsx) | 待审候选：页面组装或客户端交互入口 |
| [components/dashboard/customer-inventory/customer-inventory-credit-application-dialog.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-application-dialog.tsx) | 已审保留：推导可申请档位及展示预估；组装申请表单并提交档位 |
| [components/dashboard/customer-inventory/customer-inventory-credit-dialog-types.ts](../../../components/dashboard/customer-inventory/customer-inventory-credit-dialog-types.ts) | 已审保留：定义 InventoryCreditDialogState、CreditDecision 等3项同模块类型合同 |
| [components/dashboard/customer-inventory/customer-inventory-credit-dialogs.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-dialogs.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-credit-lifecycle-dialogs.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-lifecycle-dialogs.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-credit-manage-dialog.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-manage-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-credit-review-card.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-review-card.tsx) | 已审保留：初始化审核档位输入；展示和更新单档决定 |
| [components/dashboard/customer-inventory/customer-inventory-credit-review-dialog.tsx](../../../components/dashboard/customer-inventory/customer-inventory-credit-review-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-dialog-utils.ts](../../../components/dashboard/customer-inventory/customer-inventory-dialog-utils.ts) | 已审保留：转换共享表单值；拒绝空数据库操作回执 |
| [components/dashboard/customer-inventory/customer-inventory-display.ts](../../../components/dashboard/customer-inventory/customer-inventory-display.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/customer-inventory/customer-inventory-filter-empty-state.tsx](../../../components/dashboard/customer-inventory/customer-inventory-filter-empty-state.tsx) | 已审保留：渲染筛选无结果提示 |
| [components/dashboard/customer-inventory/customer-inventory-items-dialog.tsx](../../../components/dashboard/customer-inventory/customer-inventory-items-dialog.tsx) | 已审保留：按维护能力组装商品列表或编辑表单；调度按修订号提交整组商品 |
| [components/dashboard/customer-inventory/customer-inventory-order-card-parts.tsx](../../../components/dashboard/customer-inventory/customer-inventory-order-card-parts.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/customer-inventory/customer-inventory-order-dialogs.tsx](../../../components/dashboard/customer-inventory/customer-inventory-order-dialogs.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/customer-inventory/customer-inventory-order-filters.tsx](../../../components/dashboard/customer-inventory/customer-inventory-order-filters.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/customer-inventory/customer-inventory-order-item-editor.tsx](../../../components/dashboard/customer-inventory/customer-inventory-order-item-editor.tsx) | 已审保留：维护商品行输入与稳定标识；序列化整组商品 |
| [components/dashboard/customer-inventory/customer-inventory-orders-section.tsx](../../../components/dashboard/customer-inventory/customer-inventory-orders-section.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/customer-inventory/use-customer-inventory-actions.ts](../../../components/dashboard/customer-inventory/use-customer-inventory-actions.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/customer-inventory/use-customer-inventory-order-filters.ts](../../../components/dashboard/customer-inventory/use-customer-inventory-order-filters.ts) | 已审保留：维护订单筛选与日期快捷范围；构造商品检索并派生匹配订单 |
| [components/dashboard/customer-inventory/use-inventory-attachment-upload.ts](../../../components/dashboard/customer-inventory/use-inventory-attachment-upload.ts) | 已审保留：维护订单关联的选中文件与待核对路径；提交上传或核对原批 |
| [lib/customer-inventory-attachment-registration.ts](../../../lib/customer-inventory-attachment-registration.ts) | 已审保留：区分数据库明确拒绝与回执不确定；按订单及路径独立核对登记和对象 |
| [lib/customer-inventory-attachments.ts](../../../lib/customer-inventory-attachments.ts) | 已审拆分：校验并上传表格对象；处理登记失败的安全补偿；生成私有下载链接并验证删除 |
| [lib/customer-inventory-salespeople.ts](../../../lib/customer-inventory-salespeople.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/customer-inventory-types.ts](../../../lib/customer-inventory-types.ts) | 待审候选：数据形状与输入输出类型 |
| [lib/customer-inventory.ts](../../../lib/customer-inventory.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
