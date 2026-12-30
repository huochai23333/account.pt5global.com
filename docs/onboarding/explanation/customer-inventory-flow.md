# 库存订单、附件与授信额度

库存订单和普通批发订单分别登记。库存订单保存订单总额、币种、商品、付款登记和修订号。客户在自己的订单列表申请用信，两类订单共用一套授信规则。审批通过后，订单列出批准的用信金额和客户自付金额。系统不代收、代退货款。

| 我想维护什么 | 从哪里开始 |
| --- | --- |
| 找到页面和数据 | 工作台的「库存订单」进入 `/[workspace]/wholesale/inventory-orders`。[批发工作台渲染](../../../app/%28workspace%29/%5Bworkspace%5D/wholesale/%5Bsection%5D/wholesale-section-page.tsx)用当前会话调用[数据装载器](../../../lib/customer-inventory.ts)，再交给[页面组装](../../../components/dashboard/customer-inventory/customer-inventory-client.tsx)。 |
| 改订单筛选 | [订单筛选 Hook](../../../components/dashboard/customer-inventory/use-customer-inventory-order-filters.ts)按上海业务日、原订单付款状态及其他条件筛选客户可见的记录。 |
| 调整商品表单 | [商品编辑器](../../../components/dashboard/customer-inventory/customer-inventory-order-item-editor.tsx)将整组商品整理为同一个请求。[商品弹窗](../../../components/dashboard/customer-inventory/customer-inventory-items-dialog.tsx)提交当前订单和修订号，数据库确认后刷新。 |
| 排查附件上传 | [上传 Hook](../../../components/dashboard/customer-inventory/use-inventory-attachment-upload.ts)按订单持有选中文件和待核对路径。[附件服务](../../../lib/customer-inventory-attachments.ts)先写私有桶 `customer-inventory-order-lists`，[登记核对](../../../lib/customer-inventory-attachment-registration.ts)再按订单和本次路径查登记及对象。 |
| 核对用信和自付金额 | [订单金额和状态](../../../components/dashboard/customer-inventory/customer-inventory-order-card-parts.tsx)与[批发订单](../../../components/dashboard/wholesale/wholesale-orders-section.tsx)都按订单类型、订单 ID 和客户 ID 关联[授信记录](../../../components/dashboard/credit/credit-order.tsx)。 |
| 查看审批和还款 | 在 `/[workspace]/wholesale/credit` 查看客户、用信、延期和还款。原库存信贷弹窗不再装载，旧档位和利息计算不参与新业务。 |

管理员、业务组长、业务员和财务可以维护库存订单。客户仅能查看与自己账号关联的订单、商品和附件。业务员建单后，客户可针对订单申请用信。业务员不能批准或直接启用授信。管理员、财务或客户所属业务组长任一人可审批。客户在线下还款后，以上授权人员确认到账即可恢复相应额度。

建单和改单均须至少包含一件商品。商品替换会产生新商品编号并推进订单修订号。订单已结清后仍可修改商品和备注，取消后不可修改。待审批和已批准用信的订单禁止直接换客户、改金额和币种或作废。审批生效无需另外确认首付。

用信待审或仍有本金未还时，不能从库存订单直接登记全额实付。全额用信订单还清本金后显示已付清。部分用信订单还清本金后，自付部分依旧按原订单的线下付款登记核对。实际全部付清后，员工可沿用原有的全额实付登记。

附件登记如果明确被数据库拒绝，仅清理本次未登记对象。回执或读回不确定时保留对象和原路径。当前页面点「核对本次上传」会重新核对，避免重复上传。已登记附件可以通过刷新后的订单读取。浏览器完全关闭后，尚无登记的待核对路径需要专项恢复验证。

核对金额时使用授信记录的批准值，部分批准后客户在线下补足差额。原订单的付款登记不代表授信还款，核对还款需查看授信流水。订单筛选仍按原付款状态，授信中的订单另外显示用信状态。

使用专属本地夹具运行 `npm run test:learning:browser -- customer-inventory-attachment-recovery`。运行 `node --experimental-strip-types --test scripts/learning/customer-choices.test.mjs` 验证两种订单与授信的金额、身份和操作限制。

## 维护库存浏览器用例

从[库存订单用例入口](../../../tests/e2e/customer-inventory-orders.spec.ts)找到场景，再按实际路径选择维护文件。

| 维护内容 | 文件 |
| --- | --- |
| 管理员建单与筛选、业务员商品维护和组长入口 | [订单页面场景](../../../tests/e2e/helpers/inventory-order-pages.ts) |
| 客户订单授信入口和财务工作台 | [授信入口场景](../../../tests/e2e/helpers/inventory-credit-pages.ts) |
| 手机订单卡片与只读弹窗 | [只读页面场景](../../../tests/e2e/helpers/inventory-order-read-pages.ts) |
| 页面写入与数据库确认 | [页面凭证](../../../tests/e2e/helpers/inventory-order-page-receipts.ts)与[夹具状态](../../../tests/test-support/inventory-order-fixture.ts) |
| 精确清理和清理结果 | [事务 SQL](../../../tests/test-support/inventory-order-fixture-sql.ts) |

先在专属项目确认种子订单和隔离状态。页面发起操作后，以请求中的精确目标、创建返回的 ID 和数据库审计行为准。列表和卡片使用数据库订单号定位，金额相同也能区分。收到写入结果后还需核对订单修订号、商品或用信状态，并刷新页面验证。

清理前锁定夹具涉及的表，再核对已确认快照和影响行数。发现附件、额外事务或不明响应时保留专属实例，按审计 ID 查询实际提交结果。此测试的附件场景只读，清理也保留 Storage 对象和登记行。

`node --test scripts/learning/inventory-order-fixture.test.mjs` 可以独立验证夹具逻辑。[旧版回归记录](../reference/verification-2026-11-11-inventory-web.md)
