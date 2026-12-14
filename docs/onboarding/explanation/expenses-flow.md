# 公司费用与员工报销

公司费用登记对外支出，活跃的管理员或财务可访问 `/[workspace]/company-expenses`。管理员和财务均可为本人或其他员工登记、确认报销。运营无报销入口或数据权限。

| 维护任务 | 阅读入口 |
| --- | --- |
| 修改公司费用的月份、金额或币种 | [费用表单](../../../components/dashboard/company-expenses/company-expense-form-dialog.tsx)、[字段转换](../../../components/dashboard/company-expenses/company-expenses-form.ts)及[数据库服务](../../../lib/company-expenses.ts) |
| 追踪费用保存后断线 | [费用编辑 Hook](../../../components/dashboard/company-expenses/use-company-expense-editor.ts)保留同页草稿编号。按编号及数据库填写的创建人读回，核对月份、日期、分类、金额、币种和内容。 |
| 找到费用列表或合计 | [公司费用页面](../../../components/dashboard/company-expenses/company-expenses-client.tsx)组装区块，[费用视图模型](../../../components/dashboard/company-expenses/use-company-expenses-view-model.ts)管理读取、筛选与删除。汇总按当前筛选结果分币种计算。 |
| 排查报销 | [报销表单](../../../components/dashboard/company-expenses/company-claims.tsx)按员工及周期预览明细，费用服务用 company_expense_ledger 读取两张表。 |

新增费用先生成记录编号，数据库按当前账号记录创建人。网络响应丢失时尝试独立读回；仍待确认时，同页重开会恢复原表单和编号。修改表单内容时先处理待确认的原记录，避免提交成另一笔。同一份草稿已入库时，重试不会改写原行。刷新页面可用原名称核对记录。草稿保留范围是当前已打开的页面。

普通费用按原币种保存。报销按人民币、费用发生月归属，已报销计入总额，待报销单列。筛选影响列表和统计，不影响确认范围。

迁移 20261214041353 保留历史记录，旧 operator_user_id 表示报销人，新增 created_by_user_id 表示录入人，历史记录按原来的本人登记规则回填。确认人由服务器根据当前登录账号记录。旧接口和运营权限已移除，部署时先应用迁移再发布 Web。

新增使用同一草稿 UUID 重试。确认提交所选员工、周期、明细编号和总额，数据库在同一事务中核对整批更新结果。批次变更或重复确认会回滚。出现未知结果时刷新后核对，已报销的凭证不可修改、删除。

本地验证使用 npx playwright test company-expenses.spec.ts company-claims.spec.ts。使用专属测试记录，结束时清理并核对。
