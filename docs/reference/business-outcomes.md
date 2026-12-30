# 业务结果验收

每次修复沿着「原始事件 → 业务规则 → 受影响的记录和统计 → 刷新后的界面」验收。先记录独立预期，再运行原来会失败的反例。页面和查询同读一个派生字段时，即使一致也可能同时出错。邮件回归必须从发件动作进入，禁止预填联系时间再证明邮件生效。

## 风险和证据

- R1 只读体验。用已知角色和原始清单核对可达性、内容、刷新及拒绝路径。涉及界面时实点桌面和手机，检查刚打开即关闭、返回、空结果、中英文长文本和重复点击。
- R2 普通保存。增加真实提交、刷新后从服务端重读、失败保持原值、相同请求重试只生效一次。检查相邻对象、其他用户、过滤列表与全局统计的范围。
- R3 权限、金额、外部服务和跨模块写入。再用独立连接核对数据库、Auth、Storage 或提供商凭证，按同一业务键跨模块核对归属、时间、数量和金额。覆盖越权、超时丢回执、并发、历史数据重算及重复执行。没有成功凭证的异步任务保持待核实。
- 取所有受影响链路的最高风险。修复需保留有缺陷时失败、修复后通过的回归用例。历史数据另列总量、命中、歧义、排除和未处理原因，核算分组之和及重复运行后增量。禁止把失败查询当作空集。
- 模拟只证明固定输入，隔离环境用实际应用及独立测试库，线上只报告已部署版本的实测范围。未执行、跳过、权限不足或外部依赖不可用均列为未验证。隔离环境遵循[夹具要求](../real-e2e-blockers.md)。线上优先只读抽核，写入按授权范围操作，独立核对测试对象和关联统计已恢复，记录不可清除的审计痕迹。

## 验收矩阵

@ 代表角色工作区。末列对应 tests/e2e 下的 .spec.ts，供定位已有用例。入口存在只代表有相关测试，具体覆盖和缺口按本次执行证据报告。

| 链路 | 风险 | 页面 | 独立起点及操作 | 要核对的下游结果 | 反例或边界 | 相关用例 |
| --- | --- | --- | --- | --- | --- | --- |
| public | R1 | / /help /terms /privacy | 访客从入口打开帮助和条款 | 目标内容及返回路径符合语言选择 | 身份过期不暴露工作区 | public-redirects |
| identity | R3 | /login /register /forgot-password /auth/sign-out/confirm /access-limited /business-unavailable /@ | 从角色授权表核对注册登录、恢复和退出 | 会话主体和可访问工作区对应同一账号 | 限制账号直达页面和接口均拒绝 | auth |
| accounts | R3 | /@/accounts /@/wholesale/people | 调整指定人员的角色或业务 | Auth、权限表、重新进入后的导航与接口对应同一目标版本 | 同步失败后重试不覆盖较新版本 | admin-auth-sync-recovery |
| profile | R3 | /@/my | 本人变更双语姓名 | 个人资料与工作区展示相符 | 失败后原值保留且不改他人 | profile-operation-receipts |
| todos | R2 | /@/home | 本人新增带日期待办 | 刷新后该用户仅新增一条且日期相符 | 错误日期不落库，另一用户不可见 | design-system-todo-form |
| reviews | R3 | /@/reviews /@/home | 从待审原单完成审核 | 同一单状态和对应角色首页待办数同时变化 | 重复审核不重复计数 | home-role-task-counts |
| announcements | R2 | /@/announcements /@/home | 发布目标公告 | 目标账号公告栏可见本次内容 | 无正文不发布，撤下后不再展示 | dashboard-framework |
| mail-in | R3 | /@/mail | 按原始邮件标识接收带附件的来信 | 正确邮箱仅一条，附件对象可读取 | 重放事件不重复，越权下载失败 | mail-inbound |
| mail-out | R3 | /@/mail | 从撰写到提供商成功凭证 | 发件身份、收件人、附件及已发送记录对应 | 丢回执先对账，重试不二次投递 | mail-outbound |
| mail-lead | R3 | /@/mail /@/wholesale/leads | 从领取记录和同一负责人成功发件的收件人、时间独立推算 | 与匹配的领取记录、最早联系时间、明细及已联系数逐项比对 | 失败、领取前、他人发件及歧义不得误记，重复发送不重复计数 | sales-leads |
| mail-review | R3 | /@/mail /@/wholesale/leads | 业务员或业务组长从本人发件中选择发信时已认领且仍持有的线索，逐条确认关联 | 按原发信时间记入所选认领周期，同一封邮件对该周期只记一次，刷新后核对联系记录及邮件状态 | 管理员或他人不能代办，转派、重复操作、批量忽略和恢复均不新增联系 | mail-permissions |
| conversion | R3 | /@/wholesale/leads /@/wholesale/customers | 两名业务员竞争认领再转客户 | 唯一负责人、额度变化、来源和客户档案关联正确 | 重试不新建第二个客户 | sales-lead-conversion |
| expenses | R3 | /@/company-expenses | 从原始金额、日期和币种新增费用 | 刷新后费用明细与当期合计增量符合独立计算 | 跨月筛选或重复提交不串账 | company-expenses |
| claims | R3 | /@/company-expenses | 从报销原单批量确认 | 同批状态和按分计算的合计一致 | 批中失败整批回滚，已确认不可重写 | company-claims |
| navigation | R1 | /@/wholesale/team /@/settings /@/wholesale/settings | 对照管理员和业务员的桌面及手机菜单 | 管理员保留团队入口和一个全局系统设置入口，业务员保留只读汇率入口 | 批发菜单不重复展示设置，业务员看不到团队入口 | wholesale-navigation-order |
| rates | R3 | /@/home /@/settings | 核对首页与完整汇率，按来源日期和牌价更新汇率 | 历史和有效汇率符合单位换算和精度 | 旧日期不得覆盖新值，非管理员不可改 | exchange-rate-history |
| parameters | R3 | /@/settings /@/wholesale/settings | 在系统设置的业务设置标签变更生效参数后新建订单，旧路径跳转到该标签 | 新单使用新参数，锁定旧单数值保留 | 非管理员调用写入接口失败 | business-parameter-order-lock |
| orders | R3 | /@/wholesale/orders | 按客户和原始金额创建订单 | 订单、客户视图和月度统计仅增加一次 | 提交超时重试不产生重复单 | wholesale-order-creation-idempotency |
| inventory | R3 | /@/wholesale/inventory-orders | 录入库存订单总额，客户在自己的订单中申请用信 | 订单、申请和自付金额匹配 | 非法金额和无权限操作不改余额 | customer-inventory-orders |
| credit | R3 | /@/wholesale/credit | 从已授权工作区进入授信额度并刷新，核对角色和客户范围 | 菜单与直接访问权限一致，申请、预留、用信和还款按原单核对 | 运营无入口且直接访问被拒，未授权操作和重复提交不改变余额 | credit-navigation |
| settlement | R3 | /@/wholesale/settlement-releases /@/wholesale/orders | 按原收款、分配明细和汇率独立计算 | 有效分配加未分配等于收款，逐单与月度汇总一致 | 撤回后排除冲销记录，拒绝超额分配 | wholesale-order-settlements |
| assistant | R3 | /@/wholesale/settlement-releases | 从助手确认指定收款 | 核对生成的收款编号、币种和金额 | 取消或重复确认不额外入账 | ai-assistant-settlement-release |
| logistics | R3 | /@/wholesale/logistics | 按店铺和生效日期调整历史归属 | 期间内的业务员、客户和分币种运费汇总准确 | 期间外归属保持原值，取消或失败不改档案 | wholesale-logistics |
| customers | R3 | /@/wholesale/customers | 选择已有客户建立关联，再单独测试新增档案 | 关联操作保留原客户编号，新建才增加档案数 | 同名或别名不误合并 | wholesale-customer-management |
| referrals | R3 | /@/wholesale/referrals | 按已知父子关系调整推荐 | 正确归入公司或推荐人分支，人数无重复 | 拒绝自荐和循环关系 | referral-tree-company-branch |
| commission | R3 | /@/wholesale/commission | 用原订单和生效费率重算佣金提成 | 按人员汇总等于逐笔应计，合并后金额守恒 | 无权结算和重复结算均不入账 | wholesale-commission-merge |
| vip | R3 | /@/wholesale/vip | 按指定客户原到期日开通或续费 VIP | 刷新后新有效期和操作历史一致 | 未启用业务不能新增资格，重试不重复延期 | legacy-tourism-disabled |
| documents | R3 | /@/documents /@/documents/drafts/[draftId] /@/documents/templates/[documentId] /@/documents/templates/[documentId]/guide | 上传文件后重开草稿、模板和指南 | 目录、修订、对象内容和访问权限相符 | 中断恢复不产生孤儿文件，撤权后旧链接拒绝 | document-library |
| templates | R3 | /@/company-templates /@/company-templates/[templateId] /@/company-templates/[templateId]/guide | 用已知版本和含图片的输入保存报价 | 重开、打印、导出对应同一版本和金额 | 新版本发布不篡改旧文档，超限保存保留原值 | company-template-document-restoration |

## 执行

`npm run test:checks` 自动比对实际页面、批发动态分区、矩阵和用例入口，并运行验收判定的反例。它不登录、不发送邮件，也不证明业务已经通过。按受影响行另跑真实场景并记录结果。

`node scripts/business-outcomes.mjs <报告.json>` 离线复核本次证据。每份报告只描述一个版本和一种环境。scope 先列出受影响链路，cases 每项填链路、场景、角色、脱敏业务键、原始事件出处、预期算法、下游出处和统一单位的结果。expected 由原始事件按规则独立计算，禁止复制 actual。R3 的 authority 使用独立读回。文件只存本地，勿放入账号、令牌、邮件正文和个人信息。

以下仅演示一次线上只读抽查的格式。mail-lead 用无手工联系的单次领取样本，claim.end 取结束、到期和硬期限中的最早值。按原始收件人和当时有效的负责人、邮箱独立列出候选领取编号 candidates，禁止从匹配结果反推。脚本从凭证复算该样本贡献的已联系数及首次联系时间。含手动联系、后续补算等混合情形另核对最早与最晚时间、原提醒和归属。

线上只读未覆盖真实写入和故障分支，需另附隔离报告。脚本能检查缺项及值的矛盾，证据出处与实际执行仍需核实。

```json
{
  "revision": "example-build",
  "environment": "online-read",
  "scope": ["mail-lead"],
  "cases": [{
    "flow": "mail-lead", "scenario": "success", "role": "salesman", "key": "assignment-A",
    "claim": {"owner": "S", "start": "2026-12-01T08:00:00Z", "end": "2026-12-31T08:00:00Z"},
    "mail": [{"sender": "S", "time": "2026-12-01T09:30:00Z", "sent": true, "candidates": ["assignment-A"]}],
    "source": "领取事件 A 与已发送凭证 M", "rule": "同一负责人在领取后首次成功发送到该唯一邮箱，按领取编号去重",
    "target": "线索详情与本次筛选统计",
    "expected": {"count": 1, "first": "2026-12-01T09:30:00Z"},
    "actual": {"count": 1, "first": "2026-12-01T09:30:00Z"},
    "reload": {"count": 1, "first": "2026-12-01T09:30:00Z"},
    "authority": {"count": 1, "first": "2026-12-01T09:30:00Z"}
  }]
}
```

- simulated（模拟）、isolated（隔离）按每行提供 success、rejected，R2 和 R3 另提供 retry。失败与重试用 before 列出应保持不变的关键结果。线上用 online-read（只读）或 online-write（授权写入），写入另附 cleanup 清理凭证。
- 无法完成的场景填 flow、scenario、blocked（具体原因），会列为未验证并返回非零。例行检查可设置 PT5_OUTCOME_EVIDENCE 指向本次报告。报告范围外的链路不能据此标为通过。
