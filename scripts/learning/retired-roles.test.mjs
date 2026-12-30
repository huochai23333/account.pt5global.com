import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import test from "node:test";
import ts from "typescript";

// 直接运行工作台和登录模块，只在测试内提供 Supabase 回执与浏览器存储。
const libRoot = new URL("../../lib/", import.meta.url).href;
const resolver = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(libRoot) && specifier.startsWith(".") && !extname(specifier)) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(libRoot) || !url.endsWith(".ts")) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return { format: "module", shortCircuit: true, source };
  },
});
const { getVerifiedLoginContext } = await import("../../lib/login-context.ts");
const { getRoleFromAuthClaims } = await import("../../lib/auth-session-client.ts");
const { getCurrentSessionContext } = await import("../../lib/current-session-context.ts");
const { getAllowedWorkspaceBasePaths } = await import("../../lib/auth-routing.ts");
const { getWorkspaceConfigForPathname } = await import("../../lib/workspace-config.ts");
const { isAdminPeopleRole } = await import("../../lib/admin-people-contract.ts");
const storage = await import("../../lib/account-switcher-storage.ts");
resolver.deregister();

const retired = ["promoter", "recruiter"];
function fixture(role, oldRole, accessResponse) {
  const user = { id: "synthetic", app_metadata: { role: oldRole, status: "active" } };
  const session = { user };
  const supabase = {
    auth: {
      getUser: async () => ({ data: { user } }),
      getSession: async () => ({ data: { session } }),
      getClaims: async () => ({ data: { claims: { sub: user.id, app_metadata: user.app_metadata } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    rpc: async (name) => {
      if (name === "get_current_workspace_business_access") return { data: [{ business_key: "wholesale" }] };
      assert.equal(name, "get_current_app_access_context");
      return accessResponse ?? { data: role === undefined ? [] : [{ role, status: "active" }] };
    },
  };
  return { session, supabase };
}

test("旧令牌保留已撤岗位时，登录和服务端渲染仍按数据库现职进入财务工作台", async () => {
  const { session, supabase } = fixture("finance", "promoter");
  assert.equal((await getVerifiedLoginContext(supabase, session)).destination, "/finance/home");
  assert.equal((await getCurrentSessionContext(supabase)).role, "finance");
  assert.equal(await getRoleFromAuthClaims(supabase, session.user), "finance");
});

test("已撤岗位或无岗位绑定时拒绝登录，刷新不能从旧令牌恢复管理员或默认成为客户", async (t) => {
  const previous = globalThis.window;
  globalThis.window = {};
  t.after(() => { globalThis.window = previous; });
  for (const role of [...retired, null, undefined]) {
    const { session, supabase } = fixture(role, "administrator");
    await assert.rejects(getVerifiedLoginContext(supabase, session), {
      kind: role ? "invalidSession" : "accessUnavailable",
    });
    assert.equal(await getRoleFromAuthClaims(supabase, session.user), null);
    assert.equal((await getCurrentSessionContext(supabase)).role, null);
    assert.deepEqual(getAllowedWorkspaceBasePaths(role), []);
    assert.equal(isAdminPeopleRole(role), false);
    assert.equal(getWorkspaceConfigForPathname(`/${role}/home`), null);
  }
});

test("权限 RPC 在 error 外返回 HTTP 401 时，服务端与浏览器都不能恢复旧管理员岗位", async (t) => {
  const { session, supabase } = fixture(null, "administrator", {
    status: 401,
    data: null,
    error: { code: "PGRST301", message: "JWT expired", details: null, hint: null },
  });
  await assert.rejects(getVerifiedLoginContext(supabase, session), { kind: "invalidSession" });
  const verified = await getCurrentSessionContext(supabase);
  assert.equal(verified.user, null);
  assert.equal(verified.role, null);

  const previous = globalThis.window;
  globalThis.window = {};
  t.after(() => { globalThis.window = previous; });
  assert.equal(await getRoleFromAuthClaims(supabase, session.user), null);
  const browser = await getCurrentSessionContext(supabase);
  assert.equal(browser.role, null);
  assert.equal(browser.status, null);
});

test("权限 RPC 暂时不可用时保留可重试错误，不把财务会话判为失效", async () => {
  const error = { code: "PGRST000", message: "Service unavailable" };
  const { session, supabase } = fixture(null, "finance", { status: 503, data: null, error });
  await assert.rejects(getCurrentSessionContext(supabase), (cause) => cause === error);
  assert.equal(await getRoleFromAuthClaims(supabase, session.user), "finance");
});

test("切换账号时清除旧岗位及失效路径的缓存，保留有效财务账号", (t) => {
  const values = new Map();
  const localStorage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const previous = globalThis.window;
  globalThis.window = { localStorage, sessionStorage: localStorage };
  t.after(() => { globalThis.window = previous; });
  const account = storage.createReadyStoredAccount({
    role: "finance", defaultPath: "/finance/home", userId: "synthetic", displayName: "A",
    email: "a@example.invalid", session: { accessToken: "synthetic", refreshToken: "synthetic" },
  });
  for (const role of retired) {
    const old = { ...account, role, defaultPath: `/${role}/home` };
    storage.writeStoredAlternateAccount(old);
    storage.writePendingAccountSwitcherLogin({ createdAt: Date.now(), kind: "add", currentAccount: old });
    assert.equal(storage.readStoredAlternateAccount(), null);
    assert.equal(storage.readPendingAccountSwitcherLogin(), null);
    assert.equal(values.size, 0);
    storage.writeStoredAlternateAccount({ ...account, defaultPath: old.defaultPath });
    assert.equal(storage.readStoredAlternateAccount(), null);
  }
  storage.writeStoredAlternateAccount(account);
  assert.deepEqual(storage.readStoredAlternateAccount(), account);
});
