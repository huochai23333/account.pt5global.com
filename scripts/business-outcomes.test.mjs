import assert from "node:assert/strict";
import test from "node:test";
import { checkMatrix, guide, pageRoutes, reviewEvidence, reviewFile } from "./business-outcomes.mjs";

// 这里只检查判定逻辑。文档中的固定样例、模拟输入均不构成上线证据。
const example = () => JSON.parse(guide.match(/```json\s+([\s\S]*?)```/)[1]);
const routes = pageRoutes();
const flows = checkMatrix(guide, routes);

test("验收矩阵包含全部实际页面、批发分区和跨模块发件结果", () => {
  assert.equal(flows.get("mail-lead"), "R3");
  assert.ok(routes.includes("/@/wholesale/leads"));
  assert.throws(() => checkMatrix(guide, [...routes, "/@/wholesale/new"]), /缺少验收场景/);
  assert.throws(() => checkMatrix(guide.replace("| mail-lead |", "| mail-out |")), /重复/);
});

test("独立预期为 1，页面、刷新和数据库都为 0 仍然失败", () => {
  const report = example();
  const item = report.cases[0];
  assert.match(reviewEvidence(report), /^线上只读/);
  item.authority = item.actual = item.reload = { count: 0, first: null };
  assert.throws(() => reviewEvidence(report), /actual.*\n.*reload.*\n.*authority/);
  item.expected = item.authority;
  assert.throws(() => reviewEvidence(report), /发件事件复算失败/);
  item.source = item.target;
  assert.throws(() => reviewEvidence(report), /原始事件/);
});

test("按领取时间、实际发件人和唯一匹配去重，取最早有效发件", () => {
  const report = example();
  const { claim, mail } = report.cases[0];
  const message = mail[0];
  mail.push({ ...message }, { ...message, time: "2026-12-02T01:00:00Z" });
  assert.match(reviewEvidence(report), /^线上只读/);
  for (const change of [
    { sent: false }, { sender: "other" }, { candidates: [] }, { candidates: ["assignment-A", "B"] },
    { time: "2026-12-01T07:59:59Z" }, { time: claim.end },
  ]) {
    report.cases[0].mail = [{ ...message, ...change }];
    assert.throws(() => reviewEvidence(report), /发件事件复算失败/);
  }
  report.cases[0].mail = [{ ...message, time: claim.start }, message];
  for (const field of ["expected", "actual", "reload", "authority"]) report.cases[0][field].first = claim.start;
  assert.match(reviewEvidence(report), /^线上只读/);
});

test("普通保存核对刷新结果，关键金额另核对独立读回，模拟证据不可混入线上", () => {
  const report = example();
  report.environment = "online-write";
  report.scope = ["todos"];
  const item = {
    flow: "todos", scenario: "success", role: "administrator", key: "one",
    source: "提交前清单和本次新增项", target: "个人待办", rule: "新增一条", cleanup: "已恢复原清单",
    expected: { count: 1 }, actual: { count: 1 }, reload: { count: 1 },
  };
  report.cases = [item];
  assert.match(reviewEvidence(report), /^线上写入/);
  item.reload.count = 0;
  assert.throws(() => reviewEvidence(report), /reload/);
  report.scope = ["expenses"];
  Object.assign(item, {
    flow: "expenses", source: "原始费用单", target: "本月费用增量", rule: "按分汇总",
    expected: { cents: 1 }, actual: { cents: 1 }, reload: { cents: 1 },
  });
  assert.throws(() => reviewEvidence(report), /authority/);
  item.authority = { cents: 1 };
  item.environment = "simulated";
  assert.throws(() => reviewEvidence(report), /不同环境/);
});

test("未执行的链路、缺失的权威证据、未核对的清理均不能通过", () => {
  const report = example();
  report.environment = "online-write";
  assert.throws(() => reviewEvidence(report), /清理/);
  report.cases[0].cleanup = "测试记录和总量已恢复";
  delete report.cases[0].authority;
  assert.throws(() => reviewEvidence(report), /authority/);
  report.cases[0].blocked = "缺少独立读回";
  report.scope.push("orders");
  assert.throws(() => reviewEvidence(report), /未验证 缺少独立读回\norders\/success 未验证/);
});

test("模拟和隔离验收检查失败不写入、重试不重复计人", () => {
  const report = example();
  const success = report.cases[0];
  const unchanged = { count: 0, first: null };
  report.environment = "isolated";
  assert.throws(() => reviewEvidence(report), /rejected.*未验证\n.*retry.*未验证/);
  report.cases.push({
    ...success, scenario: "rejected", source: "未发出的邮件", rule: "失败保留原值",
    mail: [{ ...success.mail[0], sent: false }],
    before: unchanged, expected: unchanged, actual: unchanged, reload: unchanged, authority: unchanged,
  }, { ...success, scenario: "retry", before: success.expected });
  assert.match(reviewEvidence(report), /^隔离/);
  report.environment = "simulated";
  assert.match(reviewEvidence(report), /^模拟/);
  report.cases[2].authority = { ...success.expected, count: 2 };
  assert.throws(() => reviewEvidence(report), /retry.*authority/);
  report.cases[1].before = success.expected;
  assert.throws(() => reviewEvidence(report), /rejected.*before/);
});

if (process.env.PT5_OUTCOME_EVIDENCE) {
  test("复核本次验收报告", () => console.log(reviewFile(process.env.PT5_OUTCOME_EVIDENCE)));
}
