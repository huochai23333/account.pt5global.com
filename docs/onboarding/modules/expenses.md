# 公司费用与员工报销

当前范围：共享。

## 业务与阅读顺序

记录公司费用及员工报销和处理结果。

数据流：公司费用页面 → 费用与报销表单 → 费用服务及报销 RPC → 费用或报销凭证。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

仅启用的管理员和财务可为本人或他人录入和确认报销。

完成依据：费用/报销编号、版本、金额和实际影响行数与刷新后列表一致。

## 常见维护

见[公司费用与员工报销链路](../explanation/expenses-flow.md)。公司费用按实际币种登记，员工报销按报销人和周期核对。

验证入口：npm run test:learning:browser -- company-expense-recovery；npx playwright test company-claims.spec.ts；npm run test:operation-receipts；原费用与报销用例按准入执行。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`company_expense_ledger`、`confirm_company_claims`、`create_company_claim`、`delete_company_claim`。

源码中直接引用的数据表/存储桶：`company_expenses`。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: scripts/learning/operator-reimbursement-fixture.test.mjs](../../../scripts/learning/operator-reimbursement-fixture.test.mjs)
- [web: scripts/operator-reimbursement-receipts.test.mjs](../../../scripts/operator-reimbursement-receipts.test.mjs)
- [web: tests/e2e/company-claims.spec.ts](../../../tests/e2e/company-claims.spec.ts)
- [web: tests/e2e/company-expenses.spec.ts](../../../tests/e2e/company-expenses.spec.ts)
- [web: tests/e2e/helpers/operator-reimbursement-fixture.ts](../../../tests/e2e/helpers/operator-reimbursement-fixture.ts)
- [web: tests/test-support/operator-reimbursement-fixture.ts](../../../tests/test-support/operator-reimbursement-fixture.ts)
- [supabase: supabase/tests/operator_reimbursement_sharing.sql](../../../../PT5-dropshipping-supabase/supabase/tests/operator_reimbursement_sharing.sql)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [app/(workspace)/[workspace]/company-expenses/page.tsx](../../../app/%28workspace%29/%5Bworkspace%5D/company-expenses/page.tsx) | 已审保留：导出共享页面入口与标题信息 |
| [components/dashboard/company-expenses/company-claims.tsx](../../../components/dashboard/company-expenses/company-claims.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/company-expenses/company-expense-form-dialog.tsx](../../../components/dashboard/company-expenses/company-expense-form-dialog.tsx) | 已审拆分：显示新增和编辑费用字段；发出表单修改和提交回调 |
| [components/dashboard/company-expenses/company-expenses-client.tsx](../../../components/dashboard/company-expenses/company-expenses-client.tsx) | 待审候选：页面组装或客户端交互入口 |
| [components/dashboard/company-expenses/company-expenses-copy.ts](../../../components/dashboard/company-expenses/company-expenses-copy.ts) | 已审拆分：将本模块的双语字典映射到区块属性 |
| [components/dashboard/company-expenses/company-expenses-display.ts](../../../components/dashboard/company-expenses/company-expenses-display.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/company-expenses/company-expenses-filters.tsx](../../../components/dashboard/company-expenses/company-expenses-filters.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/company-expenses/company-expenses-form.ts](../../../components/dashboard/company-expenses/company-expenses-form.ts) | 已审拆分：构造新增或编辑费用表单；验证和转换表单输入；将已知错误映射为用户反馈 |
| [components/dashboard/company-expenses/company-expenses-header.tsx](../../../components/dashboard/company-expenses/company-expenses-header.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/company-expenses/company-expenses-list.tsx](../../../components/dashboard/company-expenses/company-expenses-list.tsx) | 待审候选：列表、卡片或页面区块展示 |
| [components/dashboard/company-expenses/company-expenses-sections.tsx](../../../components/dashboard/company-expenses/company-expenses-sections.tsx) | 已审保留：统一导出费用展示区块 |
| [components/dashboard/company-expenses/company-expenses-summary.tsx](../../../components/dashboard/company-expenses/company-expenses-summary.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/company-expenses/use-company-expense-editor.ts](../../../components/dashboard/company-expenses/use-company-expense-editor.ts) | 已审拆分：维护新增及修改弹窗草稿；锁定提交及恢复原新增编号；通知上层保存结果或给出错误反馈 |
| [components/dashboard/company-expenses/use-company-expenses-view-model.ts](../../../components/dashboard/company-expenses/use-company-expenses-view-model.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [lib/company-expenses.ts](../../../lib/company-expenses.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/operator-reimbursement-receipts.ts](../../../lib/operator-reimbursement-receipts.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
