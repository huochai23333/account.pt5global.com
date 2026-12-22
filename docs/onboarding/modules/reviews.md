# 审核中心

当前范围：共享。

## 业务与阅读顺序

处理管理员可见的资料修改、隐私资料及媒体审核。

数据流：管理员审核入口 → 三类待审集合 → 同行确认与锁 → 审核回执及列表更新。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

管理员审核权限与用户本人申请能力分开；审核时重新确认当前目标状态。

完成依据：媒体和隐私读回原编号、目标状态、审核人和时间；资料修改核对原申请编号和状态。

## 常见维护

见[审核中心链路](../explanation/review-center-flow.md)。新增审核类型沿各自的列表、动作和回执服务维护。

验证入口：npm run test:learning:browser -- admin-review-receipts profile-maintenance；原审核套件按准入执行。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`approve_user_media_asset`、`approve_user_privacy_request`、`deny_user_media_asset`、`deny_user_privacy_request`、`get_wholesale_team_requests`。

源码中直接引用的数据表/存储桶：`pending_user_media_assets`、`pending_user_privacy_requests`、`user_media_assets`、`user_privacy_requests`。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: tests/e2e/review-center-entrypoint.spec.ts](../../../tests/e2e/review-center-entrypoint.spec.ts)
- [web: tests/learning/admin-review-receipts.spec.ts](../../../tests/learning/admin-review-receipts.spec.ts)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [app/(workspace)/[workspace]/reviews/page.tsx](../../../app/%28workspace%29/%5Bworkspace%5D/reviews/page.tsx) | 待审候选：页面组装或客户端交互入口 |
| [components/dashboard/admin-reviews/admin-review-media-preview.tsx](../../../components/dashboard/admin-reviews/admin-review-media-preview.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/admin-reviews/admin-reviews-client.tsx](../../../components/dashboard/admin-reviews/admin-reviews-client.tsx) | 已审保留：组装审核中心的准入提示、页签和四类申请列表；连接媒体列表的预览选择与预览弹窗 |
| [components/dashboard/admin-reviews/admin-reviews-shared-ui.tsx](../../../components/dashboard/admin-reviews/admin-reviews-shared-ui.tsx) | 已审保留：提供审核字段展示及姓名回退；呈现同一行的批准和拒绝动作 |
| [components/dashboard/admin-reviews/admin-reviews-ui.tsx](../../../components/dashboard/admin-reviews/admin-reviews-ui.tsx) | 已审拆分：展示隐私待审卡片、列头及空状态；把选中的行和操作交给调用方 |
| [components/dashboard/admin-reviews/media-review-list.tsx](../../../components/dashboard/admin-reviews/media-review-list.tsx) | 待审候选：列表、卡片或页面区块展示 |
| [components/dashboard/admin-reviews/types.ts](../../../components/dashboard/admin-reviews/types.ts) | 已审保留：限定审核中心可选页签、原有审核动作的适用范围和行内处理中状态 |
| [components/dashboard/admin-reviews/use-admin-review-actions.ts](../../../components/dashboard/admin-reviews/use-admin-review-actions.ts) | 已审拆分：管理每条记录的确认与同步锁；分派三类审核及最终反馈 |
| [components/dashboard/admin-reviews/use-admin-reviews-page.ts](../../../components/dashboard/admin-reviews/use-admin-reviews-page.ts) | 已审保留：维护审核中心页签、预览选择和各类待审数量；在工作台刷新与审批读回之间同步页面状态 |
| [lib/admin-review-mutations.ts](../../../lib/admin-review-mutations.ts) | 已审保留：按当前审核人提交媒体、隐私和团队成员申请的决定；将写入回执与独立读取的审批终态逐项比对 |
| [lib/admin-reviews.ts](../../../lib/admin-reviews.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
