# 批发团队管理

当前范围：启用。

## 业务与阅读顺序

管理员建组、指定组长、调整人员归属及办理交接或解散。团队名称由组长姓名加“团队”生成，交接或组长改名后自动更新。管理员和组长不能自定义团队名。业务组长可编辑本组简介，直接添加、移除业务员或跨组调入、调出，无需审批。组长可查看本组成员的线索、客户、订单和提成，跟踪联系进度。

数据流：/admin/wholesale/team 或 /manager/wholesale/team → TeamsClient → /api/wholesale/teams。get_wholesale_team_board、get_wholesale_team_member、get_wholesale_team_lead 读取名单和明细。change_wholesale_team 用 edit 编辑团队简介，用 move 调动业务员。审核中心通过 get_wholesale_team_requests 读取历史申请，管理员仍可用 review 处理有效的旧待审申请。新建申请的 request 操作已停用。

先阅读本模块的入口或服务导出，再沿 import 追到状态、读取、写入和展示。动态工作台的角色/业务/栏目不是三套重复页面。

## 权限与完成凭证

一人同时只能加入一个团队，组长本人也在名单中。组长可以把未分组或其他组的在职业务员调入本组，也可将本组业务员移至未分组或调至其他组。组长不能移动任何组长，也不能在两个外组之间调人。候选人名单不开放组外业务明细。组长保留 manager 身份和个人批发权限。

完成依据：按请求号和操作核对回执，再读取团队看板。建组、交接或组长改名后核对自动生成的名称。编辑简介不改变团队名。调动时核对成员编号和变动类型，检查归属与「变更记录」，确认没有新审批申请，冲突的旧申请已失效。刷新两组，确认原组失去明细权限、新组可查看该成员的历史业务，客户负责人、订单业务员和提成受益人保持原值。交接还要核对双方岗位、账号状态与 Auth 同步。

## 常见维护

先查 wholesale-team-server.ts 与 wholesale-team-client.ts。创建和编辑均不传 name，编辑时传入团队版本。同名团队按团队编号区分。调动时明确填写 from_team_id 和 to_team_id，未分组一侧用 null。断线后以原请求号重试，遇到归属冲突先刷新名单。日期按上海时区下单日筛选订单与对应提成，历史不按入组日截断。当前客户和有效认领按负责人统计。点成员的逾期数字直接筛选线索。明细按本次返回的 as_of 判断逾期，仅计原定跟进时间已过的有效认领。分页前将逾期线索按原定跟进时间从早到晚置顶，单独核对首联超时和认领到期。

验证入口：npm run test:followup 核对个人提成范围。在隔离环境运行 npm run test:learning:browser -- wholesale-teams 和后端 supabase/tests/wholesale_teams.sql、supabase/tests/wholesale_team_views.sql，验证自动命名、拒绝自定义名称、双向调动、旧申请处理、交接、停用、解散及越权拒绝。具体测试路径见下方源码表或[测试手册](../how-to/verification.md)。

## 数据库调用与关联测试

源码中直接调用的数据库函数：`change_wholesale_team`。

源码中直接引用的数据表/存储桶：本模块未发现字面量 from 调用。

这些引用由源码字面量提取，动态调用与授权仍需沿完整链路核对；历史定义见[后端索引](../../../../PT5-dropshipping-supabase/docs/onboarding/database-index.json)。

- [web: tests/learning/wholesale-teams-fixture.ts](../../../tests/learning/wholesale-teams-fixture.ts)
- [web: tests/learning/wholesale-teams-overdue.spec.ts](../../../tests/learning/wholesale-teams-overdue.spec.ts)
- [web: tests/learning/wholesale-teams-profile.ts](../../../tests/learning/wholesale-teams-profile.ts)
- [web: tests/learning/wholesale-teams.spec.ts](../../../tests/learning/wholesale-teams.spec.ts)
- [supabase: supabase/tests/wholesale_leader_sales_parity.sql](../../../../PT5-dropshipping-supabase/supabase/tests/wholesale_leader_sales_parity.sql)
- [supabase: supabase/tests/wholesale_team_views.sql](../../../../PT5-dropshipping-supabase/supabase/tests/wholesale_team_views.sql)
- [supabase: supabase/tests/wholesale_teams.sql](../../../../PT5-dropshipping-supabase/supabase/tests/wholesale_teams.sql)

## 源码定位

已审职责来自当前有效台账；待审候选只是文件类型提示，不代表已完成职责判断。完整理由、调用链及限制见[审查台账](../manual-review.json)。

### Web

| 文件 | 阅读重点 |
| --- | --- |
| [app/api/wholesale/teams/route.ts](../../../app/api/wholesale/teams/route.ts) | 已审保留：核对团队接口身份、岗位和可用操作；校验请求格式并返回私有响应 |
| [components/dashboard/teams/member-dialog.tsx](../../../components/dashboard/teams/member-dialog.tsx) | 已审保留：在共享工作台弹窗内显示所选成员身份和只读范围；将同一次成员查询的四类记录交给相应明细视图 |
| [components/dashboard/teams/member-leads.tsx](../../../components/dashboard/teams/member-leads.tsx) | 已审保留：按来源和跟进状态筛选成员线索并展示联系历史；展示成员负责的客户档案和获准查看的关联线索 |
| [components/dashboard/teams/member-orders.tsx](../../../components/dashboard/teams/member-orders.tsx) | 已审保留：展示成员订单的结汇、成本、费用和毛利明细；展示个人提成凭证并按现有提成状态筛选 |
| [components/dashboard/teams/member-read.tsx](../../../components/dashboard/teams/member-read.tsx) | 已审保留：管理成员和线索明细的异步读取、加载提示及失败重试；在嵌套读取被拒后隐藏父级旧数据并阻止旧响应覆盖 |
| [components/dashboard/teams/member-records.tsx](../../../components/dashboard/teams/member-records.tsx) | 已审保留：对当前分类的记录执行本地搜索、条件筛选和分页；控制单条明细的展开、收起与键盘焦点恢复 |
| [components/dashboard/teams/review-dialog.tsx](../../../components/dashboard/teams/review-dialog.tsx) | 已审保留：展示待决定的成员、来源组、目标组及审批影响并收集审核备注；控制同一决定的提交、重试与错误反馈 |
| [components/dashboard/teams/review-list.tsx](../../../components/dashboard/teams/review-list.tsx) | 已审保留：按待审核和审核历史筛选、搜索并分页显示成员变更申请；协调申请选择、确认弹窗与审批结果回传 |
| [components/dashboard/teams/review-row.tsx](../../../components/dashboard/teams/review-row.tsx) | 已审保留：在团队页和审核中心统一显示成员变更路径、申请说明和处理结果；将管理员对待审行的决定交给列表处理 |
| [components/dashboard/teams/team-candidate-picker.tsx](../../../components/dashboard/teams/team-candidate-picker.tsx) | 已审保留：对给定人员或团队候选项做搜索、分页和单选，允许清除后重选。 |
| [components/dashboard/teams/team-dialog-frame.tsx](../../../components/dashboard/teams/team-dialog-frame.tsx) | 已审保留：定义团队弹窗的编辑上下文与草稿类型，统一提交、取消、等待和错误反馈。 |
| [components/dashboard/teams/team-dialog.tsx](../../../components/dashboard/teams/team-dialog.tsx) | 已审保留：按候选组长只读预览名称并收集可选简介；交接、停用及解散前展示当前名单和影响范围 |
| [components/dashboard/teams/team-directory.tsx](../../../components/dashboard/teams/team-directory.tsx) | 已审保留：检索并分页展示团队和成员；汇总当前可见业绩；提供业务员调组及移除入口 |
| [components/dashboard/teams/team-display.ts](../../../components/dashboard/teams/team-display.ts) | 已审保留：把已裁剪的人员数据按当前团队分组并汇总指标。；为团队目录、申请和审核列表提供一致的文本匹配及本地化格式。 |
| [components/dashboard/teams/team-filters.tsx](../../../components/dashboard/teams/team-filters.tsx) | 已审保留：管理团队页搜索条件和业绩日期草稿的校验、应用与重置。 |
| [components/dashboard/teams/team-history.tsx](../../../components/dashboard/teams/team-history.tsx) | 已审保留：提供人员申请的只读检索、按状态筛选和审批入口。；按团队展示可见的历史变更及归档团队名称。 |
| [components/dashboard/teams/team-move-dialog.tsx](../../../components/dashboard/teams/team-move-dialog.tsx) | 已审保留：选择在职业务员或目标团队；显示原组、目标组和调动后的权限变化；提交直接调动 |
| [components/dashboard/teams/teams-client.tsx](../../../components/dashboard/teams/teams-client.tsx) | 已审保留：切换团队目录和本组成员视图；组织直接人员变更、编辑与历史申请入口；处理账号切换及成员详情 |
| [components/dashboard/teams/use-team-board.ts](../../../components/dashboard/teams/use-team-board.ts) | 已审保留：管理团队看板加载和编辑状态；用原请求号重试并重读最新名单；核对团队名称、成员归属和交接结果 |
| [lib/wholesale-team-client.ts](../../../lib/wholesale-team-client.ts) | 已审保留：团队读取请求；团队变更提交和失败分类 |
| [lib/wholesale-team-server.ts](../../../lib/wholesale-team-server.ts) | 已审保留：校验团队查询与操作字段；调用事务并核对写入回执和待同步人员 |
| [lib/wholesale-teams.ts](../../../lib/wholesale-teams.ts) | 已审保留：定义团队、成员、历史审批及业绩字段；区分直接调动和旧申请审核；列出业务错误码 |
