# 批发 VIP

当前范围：启用。

## 业务与阅读顺序

从批发工作台查看资格和开通、续期记录，为获授权客户办理 VIP。

数据流：批发 vip 路由 → 查询函数和显示投影 → 页面操作 Hook → POST /api/business-vip → 批发会员与收费记录。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

管理员、财务、业务组长和业务员可进入并开通续期。已开通批发的运营、招聘员可由数据库读取目录，但无 VIP 页面和写入权限。客户仅能读取本人关联，地推的批发未启用。旅游请求先拒绝。

完成依据：同一客户的会员编号、状态、期限、收费编号和处理人独立读回；响应不明时刷新并核对记录。

## 常见维护

从[批发 VIP 数据流](../explanation/business-vip-flow.md)定位提交确认、显示格式、记录映射和数据库期限规则。

验证入口：npm run test:learning:browser -- business-vip-receipts wholesale-vip-access；固定角色或历史数据库测试在隔离实例执行。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`list_wholesale_vip_management`、`manage_wholesale_vip_membership`、`manage_wholesale_vip_once`。

源码中直接引用的数据表/存储桶：本模块未发现字面量 from 调用。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: tests/learning/business-vip-receipts.spec.ts](../../../tests/learning/business-vip-receipts.spec.ts)
- [web: tests/learning/wholesale-vip-access-fixture.ts](../../../tests/learning/wholesale-vip-access-fixture.ts)
- [web: tests/learning/wholesale-vip-access.spec.ts](../../../tests/learning/wholesale-vip-access.spec.ts)
- [supabase: supabase/tests/wholesale_vip_receipts.sql](../../../../PT5-dropshipping-supabase/supabase/tests/wholesale_vip_receipts.sql)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [app/api/business-vip/route.ts](../../../app/api/business-vip/route.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/business-vip/business-vip-client.tsx](../../../components/dashboard/business-vip/business-vip-client.tsx) | 待审候选：页面组装或客户端交互入口 |
| [components/dashboard/business-vip/business-vip-display.ts](../../../components/dashboard/business-vip/business-vip-display.ts) | 已审拆分：筛选及统计；金额时间格式；状态语气 |
| [components/dashboard/business-vip/business-vip-record-projection.ts](../../../components/dashboard/business-vip/business-vip-record-projection.ts) | 已审保留：总记录和单客户开通续期投影 |
| [components/dashboard/business-vip/business-vip-row-shared.tsx](../../../components/dashboard/business-vip/business-vip-row-shared.tsx) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [components/dashboard/business-vip/business-vip-sections.tsx](../../../components/dashboard/business-vip/business-vip-sections.tsx) | 待审候选：列表、卡片或页面区块展示 |
| [components/dashboard/business-vip/business-vip-wholesale-dialogs.tsx](../../../components/dashboard/business-vip/business-vip-wholesale-dialogs.tsx) | 已审拆分：开通续期确认；客户开通续期历史 |
| [components/dashboard/business-vip/business-vip-wholesale-list.tsx](../../../components/dashboard/business-vip/business-vip-wholesale-list.tsx) | 已审保留：批发客户桌面与手机列表；会员操作入口 |
| [components/dashboard/business-vip/business-vip-wholesale-records.tsx](../../../components/dashboard/business-vip/business-vip-wholesale-records.tsx) | 已审拆分：操作历史分页；表格卡片显示 |
| [components/dashboard/business-vip/use-business-vip-mutation.ts](../../../components/dashboard/business-vip/use-business-vip-mutation.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [components/dashboard/business-vip/use-business-vip-view-model.ts](../../../components/dashboard/business-vip/use-business-vip-view-model.ts) | 待审候选：交互状态、请求调度或恢复 Hook |
| [lib/business-vip-management.errors.ts](../../../lib/business-vip-management.errors.ts) | 已审保留：将服务端错误映射为固定结果码 |
| [lib/business-vip-management.mutations.ts](../../../lib/business-vip-management.mutations.ts) | 待审候选：写入或请求处理；核验权限与最终凭证 |
| [lib/business-vip-management.normalizers.ts](../../../lib/business-vip-management.normalizers.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/business-vip-management.queries.ts](../../../lib/business-vip-management.queries.ts) | 已审保留：按会话读取批发 VIP 页 |
| [lib/business-vip-management.ts](../../../lib/business-vip-management.ts) | 待审候选：领域服务或共享实现；从导出与调用方追踪职责 |
| [lib/business-vip-management.types.ts](../../../lib/business-vip-management.types.ts) | 待审候选：数据形状与输入输出类型 |
| [lib/vip-memberships.ts](../../../lib/vip-memberships.ts) | 已审保留：零售服务 VIP 术语与数据形状 |
