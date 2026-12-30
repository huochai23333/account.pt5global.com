# 授信组件与数据库联测

在 PT5 Global Web 仓库根目录执行 `node scripts/pt5-credit/ui-tests/run.mjs`。需要本机已有 Chrome、项目依赖、Docker 与本地 Global 数据库容器。

脚本从本地 Global 仅读取数据库结构和角色名。它调用相邻的 `scripts/pt5-credit/tests/run-credit-db.mjs` 创建禁用网络、使用临时数据卷并禁用定时任务的数据库，导入合成账号、订单和 `../PT5-dropshipping-supabase/supabase/migrations/20261230113000_pt5_credit_facility.sql`。测试结束时校验容器标记并停止该容器，随后核实容器已移除。

浏览器渲染真实的 `CreditDashboard`、`CreditOrder`、共享组件、主题和中英文词典。Playwright 在浏览器内拦截所有请求，未启动 Web 服务器。合成用户以对应角色调用临时数据库的授信 RPC，测试独立查询申请、资料访问、用信、账单、延期和还款记录，并重新加载页面核对显示。文件字节保存在测试进程的内存中，文件元数据由临时数据库的 Storage 权限策略校验。

测试覆盖组件与 SQL 之间的交互。不覆盖正式登录、完整站点路由、真实 PostgREST、实际对象存储服务和生产部署。生成文件均位于 `output/pt5-credit/browser-report/`，其中包括 `screens/` 截图和 `observations.json` 浏览器检查记录。控制台最后一条数据库清理记录只代表清理成功，测试结果以进程退出码为准。
