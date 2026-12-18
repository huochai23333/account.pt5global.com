import assert from "node:assert/strict";
import test from "node:test";
import { formatWholesaleLogisticsDateTime as format } from "../components/dashboard/wholesale/wholesale-logistics-display.ts";

test("the logistics split at Shanghai midnight displays the same day on server and client", () => {
  const original = process.env.TZ;
  try {
    for (const zone of ["UTC", "Asia/Shanghai", "America/New_York"]) {
      process.env.TZ = zone;
      for (const locale of ["zh", "en"]) {
        const expected = new Intl.DateTimeFormat(locale, {
          dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai",
        });
        for (const instant of ["2026-12-17T15:59:59Z", "2026-12-17T16:00:00Z"]) {
          assert.equal(format(instant, locale), expected.format(new Date(instant)), zone);
        }
      }
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
