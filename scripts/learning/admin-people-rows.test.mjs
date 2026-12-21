import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import test from "node:test";
import ts from "typescript";

const root = new URL("../../", import.meta.url);
const library = new URL("lib/", root).href;
const display = new URL("components/dashboard/admin-people/admin-people-display.ts", root).href;
// 与应用一致，解析这两组真实模块的路径别名及 TS 导入，不模拟账号和展示层。
const resolver = registerHooks({
  resolve(specifier, context, next) {
    if ((context.parentURL?.startsWith(library) || context.parentURL === display) && !extname(specifier)) {
      if (specifier.startsWith("@/lib/")) return next(new URL(specifier.slice(2) + ".ts", root).href, context);
      if (specifier.startsWith(".")) return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== display && !(url.startsWith(library) && url.endsWith(".ts"))) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return { format: "module", shortCircuit: true, source };
  },
});
const { normalizeAdminPeopleRows } = await import("../../lib/admin-people-rows.ts");
const { personMatchesSearch, formatPeopleDate } = await import(display);
resolver.deregister();

const account = {
  user_id: "example",
  name: "Example",
  email: "mail@example.org",
  status: "active",
  created_at: "2026-03-11T11:53:00Z",
};

test("历史手机号误填邮箱时，保留真实邮箱供搜索，忽略错误手机号", () => {
  for (const phone of [account.email, " wrong@example.org ", "wrong＠example.org", "", null]) {
    const [person] = normalizeAdminPeopleRows([{ ...account, phone }]);
    assert.equal(person.phone, null);
    assert.equal(person.email, account.email);
    assert.equal(personMatchesSearch(person, "mail@example.org"), true);
    assert.equal(personMatchesSearch(person, "wrong"), false);
  }
});

test("真实电话保留格式，账号创建时间与同名账号或后续操作互不干扰", () => {
  const [first, other] = normalizeAdminPeopleRows([
    { ...account, phone: " +44 123-456 ", latest_change_at: "2026-09-21T05:40:00Z" },
    { ...account, user_id: "other", created_at: "2026-12-31T16:05:00Z" },
  ]);
  assert.equal(first.phone, "+44 123-456");
  assert.equal(personMatchesSearch(first, "123-456"), true);
  assert.equal(first.created_at, account.created_at);
  assert.equal(formatPeopleDate(first.created_at, "zh", "—"), "2026年3月11日 19:53");
  assert.equal(formatPeopleDate(first.latest_change_at, "zh", "—"), "2026年9月21日 13:40");
  assert.equal(formatPeopleDate(other.created_at, "zh", "—"), "2027年1月1日 00:05");
  assert.match(formatPeopleDate(other.created_at, "en", "—"), /Jan 1, 2027.*12:05\sAM/);
});
