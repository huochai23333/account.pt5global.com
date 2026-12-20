import { spawn } from "node:child_process";

// 每项检查独立收集结果。只在所有检查成功后，才由外层脚本启动构建和端到端测试。
const checks = [
  "lint",
  "typecheck",
  "check:i18n",
  "check:dashboard-ui",
  "check:operation-contracts",
  "scripts/business-outcomes.test.mjs",
  "check:learning",
  "test:learning",
  "test:recording",
  "test:contracts",
  "test:assistant-stream",
  "test:operation-receipts",
  "test:document-upload-recovery",
  "test:media-preview-cache",
  "test:mail-intake",
  "test:mail-security",
  "test:login-recovery",
  "test:security-dependencies",
  "test:admin-auth-sync",
  "test:company-exchange-rate",
  "test:settlement-unallocated",
  "test:public-site-origin",
  "test:server-request-body",
  "test:mail-outbound-reconciliation",
  "test:mail-inbound-recovery",
  "test:mail-google-push",
  "test:e2e-fixture-policy",
  "test:template-content-sandbox",
  "check:edge",
  "test:followup",
];
const cli = process.env.npm_execpath;
if (!cli) throw new Error("请通过 npm run test:checks 调用");
const failed = [];
async function run(name) {
  const args = name.endsWith(".test.mjs") ? ["--test", name] : [cli, "run", name];
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    windowsHide: true,
  });
  const code = await new Promise((resolve) => {
    child.once("error", (error) => {
      console.error(name, error.message);
      resolve(1);
    });
    child.once("close", resolve);
  });
  if (code !== 0) failed.push(name);
  console.log(code === 0 ? "✓" : "✗", name);
}
let index = 0;
async function worker() {
  while (index < checks.length) await run(checks[index++]);
}
await Promise.all([worker(), worker()]);
console.log(`通过 ${checks.length - failed.length}/${checks.length}`);
if (failed.length) {
  console.error("失败项", failed.join(", "));
  process.exitCode = 1;
}
