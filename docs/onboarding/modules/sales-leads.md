# 线索大厅

当前范围：启用。

## 业务与阅读顺序

分别查看合作伙伴、Discord 社群和国际站线索，认领后跟进并按现有建档流程转为客户。国际站沿用来源编码 legacy。

数据流：双仓同步或私有 Excel 导入 → 线索大厅按来源和国际站客户阶段筛选 → 认领、联系 → 添加为客户并绑定本次认领。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

管理员可见完整联系方式，并在系统设置调整分来源的每人每日上限。默认 Discord 1 条、国际站 5 条、合作伙伴 5 条。业务员和业务组长仅可读取本人有效认领或本人已转客户的完整资料。认领满 30 天仍未转为客户的线索退回大厅。组长在团队管理中另按当前成员归属查阅跟进记录。同步入口另核验管理员或计划任务。

完成依据：按线索编号读回认领周期、负责人、联系记录、结束人、结束原因及关联客户。按上海自然日和来源核对本人当天退回后仅恢复一个名额，历史仍保留。跟进工作台按上海日期计算提醒，按认领月份统计首次联系效率和转化率。导入按来源路径与 SHA 核对终态、计数及冲突。

## 常见维护

从[线索数据流](../explanation/sales-lead-flow.md)定位列表、权限、写入凭证和客户绑定。双仓补发及私有导入见[后端函数指南](../../../../PT5-dropshipping-supabase/docs/onboarding/functions.md#线索同步示例)。

验证入口：npm run test:followup 和 npm run test:learning:browser -- sales-lead-receipts。专属环境另跑 sales-lead-sources 页面测试及后端 sales_lead_followup、sales_lead_source_imports、sales_lead_visibility SQL。双仓与 Excel 的离线测试见后端函数指南。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`claim_sales_lead_sync`、`convert_sales_lead_to_customer`、`current_user_can_manage_sales_lead_sync`、`decide_sales_lead_review`、`finish_sales_lead_sync`、`get_sales_lead_detail`、`get_sales_lead_followup`、`get_sales_lead_page`、`import_discord_lead_batch`、`import_sales_lead_batch`、`record_sales_lead_import_failure`、`renew_sales_lead_sync`、`request_sales_lead_sync`、`submit_sales_lead_review`。

源码中直接引用的数据表/存储桶：`internal_job_request_secrets`、`mail_shared_mailboxes`、`mail_threads`、`sales_lead_daily_limits`、`sales_lead_import_runs`、`wholesale_customers`。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: scripts/learning/sales-lead-conversion-fixture.test.mjs](../../../scripts/learning/sales-lead-conversion-fixture.test.mjs)
- [web: scripts/sales-lead-followup.test.mjs](../../../scripts/sales-lead-followup.test.mjs)
- [web: tests/contracts/helpers/compile-sales-lead-screen.ts](../../../tests/contracts/helpers/compile-sales-lead-screen.ts)
- [web: tests/contracts/helpers/sales-lead-screen.tsx](../../../tests/contracts/helpers/sales-lead-screen.tsx)
- [web: tests/contracts/sales-lead-email.spec.ts](../../../tests/contracts/sales-lead-email.spec.ts)
- [web: tests/e2e/helpers/sales-lead-conversion-fixture.ts](../../../tests/e2e/helpers/sales-lead-conversion-fixture.ts)
- [web: tests/e2e/helpers/sales-lead-conversion.ts](../../../tests/e2e/helpers/sales-lead-conversion.ts)
- [web: tests/e2e/sales-lead-admin-claim.spec.ts](../../../tests/e2e/sales-lead-admin-claim.spec.ts)
- [web: tests/e2e/sales-lead-conversion.spec.ts](../../../tests/e2e/sales-lead-conversion.spec.ts)
- [web: tests/e2e/sales-lead-daily-limit.spec.ts](../../../tests/e2e/sales-lead-daily-limit.spec.ts)
- [web: tests/e2e/sales-lead-details.spec.ts](../../../tests/e2e/sales-lead-details.spec.ts)
- [web: tests/e2e/sales-lead-limits-settings.spec.ts](../../../tests/e2e/sales-lead-limits-settings.spec.ts)
- [web: tests/e2e/sales-lead-sources.spec.ts](../../../tests/e2e/sales-lead-sources.spec.ts)
- [web: tests/e2e/sales-lead-views.spec.ts](../../../tests/e2e/sales-lead-views.spec.ts)
- [web: tests/e2e/sales-leads.spec.ts](../../../tests/e2e/sales-leads.spec.ts)
- [web: tests/learning/sales-lead-receipts.spec.ts](../../../tests/learning/sales-lead-receipts.spec.ts)
- [web: tests/test-support/lead-sources-fixture.ts](../../../tests/test-support/lead-sources-fixture.ts)
- [web: tests/test-support/sales-lead-conversion-cleanup-sql.ts](../../../tests/test-support/sales-lead-conversion-cleanup-sql.ts)
- [web: tests/test-support/sales-lead-conversion-proof.ts](../../../tests/test-support/sales-lead-conversion-proof.ts)
- [web: tests/test-support/sales-lead-conversion-store.ts](../../../tests/test-support/sales-lead-conversion-store.ts)
- [supabase: scripts/import-legacy-leads.test.py](../../../../PT5-dropshipping-supabase/scripts/import-legacy-leads.test.py)
- [supabase: supabase/tests/discord_lead_sync.test.mjs](../../../../PT5-dropshipping-supabase/supabase/tests/discord_lead_sync.test.mjs)
- [supabase: supabase/tests/sales_lead_admin_claim.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_admin_claim.sql)
- [supabase: supabase/tests/sales_lead_claimed_email.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_claimed_email.sql)
- [supabase: supabase/tests/sales_lead_conversion.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_conversion.sql)
- [supabase: supabase/tests/sales_lead_conversion_concurrency.mjs](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_conversion_concurrency.mjs)
- [supabase: supabase/tests/sales_lead_conversion_migration_guard.mjs](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_conversion_migration_guard.mjs)
- [supabase: supabase/tests/sales_lead_customer_profile.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_customer_profile.sql)
- [supabase: supabase/tests/sales_lead_daily_limit.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_daily_limit.sql)
- [supabase: supabase/tests/sales_lead_directory_identity.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_directory_identity.sql)
- [supabase: supabase/tests/sales_lead_followup.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_followup.sql)
- [supabase: supabase/tests/sales_lead_hall.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_hall.sql)
- [supabase: supabase/tests/sales_lead_review.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_review.sql)
- [supabase: supabase/tests/sales_lead_source_imports.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_source_imports.sql)
- [supabase: supabase/tests/sales_lead_sync_source.test.mjs](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_sync_source.test.mjs)
- [supabase: supabase/tests/sales_lead_visibility.sql](../../../../PT5-dropshipping-supabase/supabase/tests/sales_lead_visibility.sql)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [app/api/sales-leads/followup/route.ts](../../../app/api/sales-leads/followup/route.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-action-dialog.tsx](../../../components/dashboard/sales-leads/sales-lead-action-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/sales-leads/sales-lead-cards.tsx](../../../components/dashboard/sales-leads/sales-lead-cards.tsx) | 待审候选：列表、卡片或页面区块展示 |
| [components/dashboard/sales-leads/sales-lead-contact-info.tsx](../../../components/dashboard/sales-leads/sales-lead-contact-info.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-customer-dialog.tsx](../../../components/dashboard/sales-leads/sales-lead-customer-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/sales-leads/sales-lead-customer-draft.ts](../../../components/dashboard/sales-leads/sales-lead-customer-draft.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-detail-dialog.tsx](../../../components/dashboard/sales-leads/sales-lead-detail-dialog.tsx) | 待审候选：弹窗或表单展示与字段关联 |
| [components/dashboard/sales-leads/sales-lead-followup-panel.tsx](../../../components/dashboard/sales-leads/sales-lead-followup-panel.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-history-section.tsx](../../../components/dashboard/sales-leads/sales-lead-history-section.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-limit-settings.tsx](../../../components/dashboard/sales-leads/sales-lead-limit-settings.tsx) | 已审保留：维护三个来源的额度草稿；校验非负整数并显示保存结果 |
| [components/dashboard/sales-leads/sales-lead-list-row.tsx](../../../components/dashboard/sales-leads/sales-lead-list-row.tsx) | 待审候选：列表、卡片或页面区块展示 |
| [components/dashboard/sales-leads/sales-lead-list.tsx](../../../components/dashboard/sales-leads/sales-lead-list.tsx) | 已审保留：线索表格布局 |
| [components/dashboard/sales-leads/sales-lead-progress-section.tsx](../../../components/dashboard/sales-leads/sales-lead-progress-section.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-public-info.tsx](../../../components/dashboard/sales-leads/sales-lead-public-info.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-rules.tsx](../../../components/dashboard/sales-leads/sales-lead-rules.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-source.tsx](../../../components/dashboard/sales-leads/sales-lead-source.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-lead-value.tsx](../../../components/dashboard/sales-leads/sales-lead-value.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-leads-client.tsx](../../../components/dashboard/sales-leads/sales-leads-client.tsx) | 待审候选：页面组装或客户端交互入口 |
| [components/dashboard/sales-leads/sales-leads-display.ts](../../../components/dashboard/sales-leads/sales-leads-display.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-leads-results-section.tsx](../../../components/dashboard/sales-leads/sales-leads-results-section.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-leads-sync-status.tsx](../../../components/dashboard/sales-leads/sales-leads-sync-status.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/sales-leads-toolbar.tsx](../../../components/dashboard/sales-leads/sales-leads-toolbar.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/sales-leads/use-sales-lead-access.ts](../../../components/dashboard/sales-leads/use-sales-lead-access.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/sales-leads/use-sales-lead-actions.ts](../../../components/dashboard/sales-leads/use-sales-lead-actions.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/sales-leads/use-sales-lead-customer.ts](../../../components/dashboard/sales-leads/use-sales-lead-customer.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/sales-leads/use-sales-leads-display.ts](../../../components/dashboard/sales-leads/use-sales-leads-display.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/sales-leads/use-sales-leads-list.ts](../../../components/dashboard/sales-leads/use-sales-leads-list.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/sales-leads/use-sales-leads-page.ts](../../../components/dashboard/sales-leads/use-sales-leads-page.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [lib/sales-lead-customer.ts](../../../lib/sales-lead-customer.ts) | 已审拆分：客户转化请求；独立读回 |
| [lib/sales-lead-daily-limits.ts](../../../lib/sales-lead-daily-limits.ts) | 已审保留：校验分来源上限；按版本更新配置并核验回执 |
| [lib/sales-lead-email.ts](../../../lib/sales-lead-email.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/sales-lead-followup.ts](../../../lib/sales-lead-followup.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/sales-lead-write.ts](../../../lib/sales-lead-write.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/sales-leads-types.ts](../../../lib/sales-leads-types.ts) | 待审候选：数据形状与输入输出类型 |
| [lib/sales-leads.ts](../../../lib/sales-leads.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |

### Supabase

| 文件 | 阅读重点 |
| --- | --- |
| [scripts/import-legacy-leads.py](../../../../PT5-dropshipping-supabase/scripts/import-legacy-leads.py) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/discord-source.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/discord-source.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/import-daily-files.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/import-daily-files.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/index.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/index.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/request-auth.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/request-auth.ts) | 已审保留：计划任务鉴权；管理员鉴权 |
| [supabase/functions/sales-lead-sync/source.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/source.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/sync-sources.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/sync-sources.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [supabase/functions/sales-lead-sync/types.ts](../../../../PT5-dropshipping-supabase/supabase/functions/sales-lead-sync/types.ts) | 已审保留：定义 SalesLeadSourceItem、SalesLeadSourceDocument 等3项同模块类型合同 |
