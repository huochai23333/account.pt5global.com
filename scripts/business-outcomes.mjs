import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");
export const guide = read("docs/reference/business-outcomes.md");

export function pageRoutes() {
  const moduleConfig = read("lib/workspace-business-modules.ts");
  const sections = moduleConfig.match(/workspaceWholesaleSectionKeys\s*=\s*\[([^\]]+)\]/)?.[1];
  const keys = [...(sections ?? "").matchAll(/["']([\w-]+)["']/g)].map(([, key]) => key);
  if (!keys.length) throw new Error("未能读取批发分区");
  return readdirSync(join(root, "app"), { recursive: true })
    .filter((file) => /(^|[/\\])page\.[jt]sx?$/.test(file))
    .flatMap((file) => {
      const parts = file.split(/[/\\]/).slice(0, -1).filter((part) => !/^\(.*\)$/.test(part));
      const route = "/" + parts.join("/").replace("[workspace]", "@");
      return route === "/@/wholesale/[section]" ? keys.map((key) => "/@/wholesale/" + key) : route;
    });
}

export function checkMatrix(markdown = guide, pages = pageRoutes()) {
  const flows = new Map();
  const covered = new Set();
  for (const row of markdown.split(/\r?\n/).filter((line) => /^\| [a-z]/.test(line))) {
    const fields = row.split("|").slice(1, -1).map((value) => value.trim());
    const [flow, risk, routes, , , , spec] = fields;
    if (fields.length !== 7 || fields.some((value) => !value) || !/^R[123]$/.test(risk) || flows.has(flow))
      throw new Error("矩阵存在遗漏、重复或风险等级错误 " + flow);
    if (!existsSync(join(root, "tests/e2e", spec + ".spec.ts"))) throw new Error("测试入口失效 " + spec);
    flows.set(flow, risk);
    for (const route of routes.split(/\s+/)) covered.add(route);
  }
  for (const route of pages) if (!covered.has(route)) throw new Error("缺少验收场景 " + route);
  for (const route of covered) if (!pages.includes(route)) throw new Error("已失效页面 " + route);
  return flows;
}

const levels = new Map([
  ["simulated", "模拟"], ["isolated", "隔离"], ["online-read", "线上只读"], ["online-write", "线上写入"],
]);
const filled = (value) => typeof value === "string" && value.trim().length > 0;
const isProjection = (value) => value && typeof value === "object" && !Array.isArray(value)
  && Object.values(value).some((v) => filled(v) || typeof v === "boolean" || Number.isFinite(v));

// 每个样本从一次领取和独立发件凭证复算，绝不读取业务侧的派生联系字段。
function verifyContact({ key, claim, mail, expected, scenario }) {
  const timestamp = (value) => filled(value) && /(Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
  const start = timestamp(claim?.start);
  const end = timestamp(claim?.end);
  if (!filled(claim?.owner) || !(start < end) || !Array.isArray(mail) || !mail.length) return false;
  const eligible = [];
  for (const event of mail) {
    const time = timestamp(event?.time);
    if (!Number.isFinite(time) || !filled(event.sender) || typeof event.sent !== "boolean"
      || !Array.isArray(event.candidates) || !event.candidates.every(filled)) return false;
    if (event.sent && event.sender === claim.owner && time >= start && time < end
      && event.candidates.length === 1 && event.candidates[0] === key) eligible.push(time);
  }
  if (!eligible.length) return scenario === "rejected" && expected?.count === 0 && expected.first === null;
  return expected?.count === 1 && timestamp(expected.first) === Math.min(...eligible);
}

export function reviewEvidence(report, flows = checkMatrix()) {
  const { revision, environment, scope, cases } = report;
  if (!filled(revision) || !levels.has(environment) || !Array.isArray(scope) || !scope.length
    || !Array.isArray(cases) || new Set(scope).size !== scope.length)
    throw new Error("缺少版本、环境、唯一的验收范围或证据列表");
  const errors = [];
  const required = new Set();
  const online = environment.startsWith("online-");
  for (const flow of scope) {
    if (!flows.has(flow)) throw new Error("未知链路 " + flow);
    required.add(flow + "/success");
    if (!online) {
      required.add(flow + "/rejected");
      if (flows.get(flow) !== "R1") required.add(flow + "/retry");
    }
  }
  for (const item of cases) {
    const { flow, scenario, expected, source, target } = item;
    const label = flow + "/" + scenario;
    const fail = (reason) => errors.push(label + " " + reason);
    if (!scope.includes(flow) || !["success", "rejected", "retry"].includes(scenario)) {
      fail("链路不在范围内或场景无效");
      continue;
    }
    if ("environment" in item && item.environment !== environment) fail("不同环境的证据不能混用");
    required.delete(label);
    if ("blocked" in item) {
      fail("未验证 " + (item.blocked || "缺少原因"));
      continue;
    }
    const risk = flows.get(flow);
    if (![item.role, item.key, source, item.rule, target].every(filled) || source.trim() === target.trim())
      fail("缺少角色、关联键或独立于结果的原始事件和规则");
    if (!isProjection(expected)) fail("缺少可核算的独立预期");
    if (flow === "mail-lead" && !verifyContact(item)) fail("发件事件复算失败");
    const checks = ["actual", "reload"];
    if (risk === "R3") checks.push("authority");
    if (scenario !== "success") checks.push("before");
    for (const field of checks) {
      if (!isDeepStrictEqual(expected, item[field])) fail(field + " 缺失或与独立预期不符");
    }
    if (environment === "online-write" && !filled(item.cleanup)) fail("缺少线上清理凭证");
  }
  for (const missing of required) errors.push(missing + " 未验证");
  if (errors.length) throw new Error(errors.join("\n"));
  return levels.get(environment) + "证据格式和结果核对通过 " + scope.join(", ");
}

export const reviewFile = (path) => reviewEvidence(JSON.parse(readFileSync(path, "utf8")));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!process.argv[2]) throw new Error("请提供验收报告路径");
    console.log(reviewFile(process.argv[2]));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
