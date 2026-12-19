import assert from "node:assert/strict";
import test from "node:test";

test("邮件首屏和详情在不同时区渲染相同的北京时间，覆盖跨年和零点", async () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["UTC", "Asia/Shanghai", "America/Los_Angeles"]) {
      process.env.TZ = zone;
      // 分别初始化服务端和客户端的格式化器，避免复用第一个环境的默认时区。
      const { formatMailTime } = await import(
        `../components/dashboard/mail/mail-display.ts?zone=${encodeURIComponent(zone)}`
      );
      assert.equal(formatMailTime("2026-12-31T16:05:00Z"), "01/01 00:05", zone);
      assert.equal(formatMailTime("2026-12-19T09:11:00+00:00"), "12/19 17:11", zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
