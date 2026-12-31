import { expect } from "@playwright/test";
import assert from "node:assert/strict";
import { setup } from "./browser.mjs";
import { isolated } from "./isolated-db.mjs";
import { application, approveApplication, button } from "./application.mjs";
import {
  directory,
  clientHome,
  applicationPriority,
  orderPriority,
} from "./landing.mjs";
import {
  threshold,
  documents,
  request,
  restrictions,
  reviewRequest,
  repay,
  extend,
  adjust,
  overlay,
  recovery,
} from "./flows.mjs";

async function apply(b, db) {
  const s = await b.open(db, { lang: "zh", width: 390 });
  await application(s, true);
  await s.page.reload();
  await expect(button(s.page, /查看签署资料/)).toBeVisible();
  await s.capture("submitted");
  assert.equal(
    db.inspect(
      "select count(*),count(*) filter (where status='pending') from credit_private.applications",
    ),
    "2|1",
  );
  assert.equal(
    db.inspect(
      "select count(*) from storage.objects where bucket_id='credit-evidence'",
    ),
    "6",
  );
  await s.finish();
}

async function review(b, db) {
  const s = await b.open(db, { role: "manager", lang: "en", width: 1440 });
  await approveApplication(s);
  await s.page.reload();
  await expect(s.page.getByText(/Synthetic Store/)).toBeVisible();
  await s.capture("approved");
  assert.equal(
    db.inspect(
      "select count(*),bool_and(status='approved'),max(cardinality(approved)) from credit_private.applications",
    ),
    "2|t|3",
  );
  await s.finish();
}

const b = await setup();
let db;
try {
  db = isolated();
  await recovery(b, db);
  await threshold(b, db);
  await applicationPriority(b, db);
  await apply(b, db);
  await documents(b, db);
  await review(b, db);
  await directory(b, db, "en", 1440);
  await directory(b, db, "zh", 390);
  await request(b, db, true);
  await restrictions(b, db);
  await reviewRequest(b, db, true);
  await repay(b, db);
  await request(b, db, false);
  await clientHome(b, db, "zh", 390);
  await reviewRequest(b, db, false);
  await clientHome(b, db, "en", 1440);
  await overlay(b, db, true);
  await overlay(b, db, false);
  await extend(b, db);
  await adjust(b, db);
  await orderPriority(b, db);
  assert.deepEqual(
    db.log.filter((c) => c.failure),
    [],
  );
} finally {
  try {
    await b.close();
  } finally {
    db?.close();
  }
}
assert.deepEqual(b.errors, []);
