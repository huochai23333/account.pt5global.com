import { expect, test, type Page } from "@playwright/test";
import { documentBridge } from "../../lib/company-templates/documents/frame-bridge";

const origin = "http://localhost:39888";
const token = "path-fixture";
const logo = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
const photo = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12'/%3E";
const savedId = "a".repeat(32);
const liveId = "b".repeat(32);
const channel = (id: string) => id + "-content-script-message-with-host-web-app";
const injected = `<input type="hidden" data-package="chrome-store" data-id="${liveId}" data-version="1.3.0"
  data-content-script-message-host-web-app-channel-id="${channel(liveId)}" value="installed">`;
const marker = {
  path: "1/0", value: "installed", edited: false, checked: false,
  data: { package: "chrome-store", id: savedId, version: "1.2.6", contentScriptMessageHostWebAppChannelId: channel(savedId) },
};

// 旧版按实际 body 子节点序号存储每次点击前的商品、备注和图片。
function legacyState(withMarker: boolean) {
  const root = withMarker ? "1/1" : "1/0";
  const values = (value: string) => ({
    fields: [
      ...(withMarker ? [marker] : []),
      { path: root + "/0", value, edited: true, checked: false, data: {} },
    ],
    editable: [{ path: root + "/1", text: "box" }],
    images: [{ path: root + "/3", src: photo, style: "", className: "", parentClass: "" }],
  });
  return {
    format: "pt5.form.v1", assets: [],
    actions: [4, 5, 6].map(index => ({
      kind: "click", path: root + "/" + index, before: values("before-" + index), answers: [],
    })),
    ...values("SKU-07"),
  };
}

async function load(page: Page, withMarker: boolean) {
  const html = `<!doctype html><html><head></head><body>${withMarker ? injected : ""}
    <section>
      <input id="product"><div contenteditable="true"></div><img id="logo" src="${logo}"><img id="photo">
      <button onclick="printScope('all')"><span>Print all</span></button>
      <button id="needBadge" onclick="document.body.dataset.badge='yes'">Required</button>
      <button onclick="document.body.dataset.copied=document.getElementById('product').value">Copy row</button>
      <button onclick="printScope('selected')">Print selected</button>
    </section>
    <script>
      function printScope(scope){ document.body.dataset.printed=scope; }
      window.addEventListener("message",event=>{
        if(event.data.type==="pt5.document.ready")document.body.dataset.ready="yes";
        if(event.data.type==="pt5.document.error")document.body.dataset.ready=event.data.reason;
        if(event.data.type==="pt5.document.dirty")document.body.dataset.dirty="yes";
      });
    </script></body></html>`;
  const body = documentBridge(html, token, origin);
  await page.route("**/*", route => route.request().url() === origin + "/"
    ? route.fulfill({ contentType: "text/html; charset=utf-8", body }) : route.abort());
  await page.goto(origin);
}

async function initialize(page: Page, state: unknown) {
  await page.evaluate(({ token, state }) => window.postMessage({
    type: "pt5.document.initialize", token, state,
  }, "*"), { token, state });
  await expect(page.locator("body")).toHaveAttribute("data-ready", "yes");
}

const snapshot = (page: Page) => page.evaluate(() => {
  const api = (window as typeof window & { PT5Template: {
    exportState(): Promise<ReturnType<typeof legacyState>>;
  } }).PT5Template;
  return api.exportState();
});

for (const saved of [true, false]) {
  for (const live of [false, true]) {
    test(`报价单旧存档${saved ? "有" : "无"}扩展，当前浏览器${live ? "有" : "无"}扩展，恢复后打印不改动文档`, async ({ page }) => {
      await load(page, live);
      const original = legacyState(saved);
      const body = page.locator("body");
      await initialize(page, original);
      await expect(page.locator("#product")).toHaveValue("SKU-07");
      await expect(page.locator("[contenteditable]")).toHaveText("box");
      await expect(page.locator("#photo")).toHaveAttribute("src", photo);
      await expect(page.locator("#logo")).toHaveAttribute("src", logo);
      await expect(body).toHaveAttribute("data-copied", "before-6");
      await expect(body).not.toHaveAttribute("data-printed", "all");
      await expect(body).not.toHaveAttribute("data-badge", "yes");
      const extension = page.locator("body > input");
      await expect(extension).toHaveCount(live ? 1 : 0);
      if (live) {
        await expect(extension).toHaveAttribute("data-id", liveId);
        await expect(extension).toHaveAttribute("data-version", "1.3.0");
      }
      await page.getByText("Print all").click();
      await expect(body).toHaveAttribute("data-printed", "all");
      await page.getByText("Print selected").click();
      await expect(body).toHaveAttribute("data-printed", "selected");
      await page.getByText("Required").click();
      await expect(body).toHaveAttribute("data-badge", "yes");
      await expect(body).not.toHaveAttribute("data-dirty", "yes");
      expect(await snapshot(page)).toEqual(original);

      await page.locator("#product").fill("SKU-08");
      await page.getByText("Copy row").click();
      await expect(body).toHaveAttribute("data-dirty", "yes");
      const edited = await snapshot(page);
      expect(edited.actions).toHaveLength(original.actions.length + 1);
      expect(edited.actions.at(-1)?.path).toBe(original.actions.at(-1)?.path);
      await page.reload();
      await initialize(page, edited);
      await expect(page.locator("#product")).toHaveValue("SKU-08");
      await expect(body).toHaveAttribute("data-copied", "SKU-08");
      expect(await snapshot(page)).toEqual(edited);
    });
  }
}

test("新文档忽略扩展字段，即使扩展在编辑过程中移除也不改变原路径", async ({ page }) => {
  await load(page, true);
  await initialize(page, {});
  const initial = await snapshot(page);
  expect(initial.fields).toEqual([{ path: "1/0/0", value: "", edited: false, checked: false, data: {} }]);
  await page.locator("body > input").evaluate(el => el.remove());
  expect(await snapshot(page)).toEqual(initial);
  // 相似但不匹配的普通字段仍需采集。
  await page.locator("body").evaluate((body, input) => body.insertAdjacentHTML("afterbegin", input),
    injected.replace(channel(liveId), "ordinary"));
  const visible = await snapshot(page);
  expect(visible.fields.map(field => field.path)).toEqual(["1/0", "1/1/0"]);
});

test("历史操作和最终快照的扩展状态不同，逐次按各自的路径重放", async ({ page }) => {
  await load(page, false);
  const original = legacyState(true);
  original.actions = legacyState(false).actions;
  await initialize(page, original);
  await expect(page.locator("body")).toHaveAttribute("data-copied", "before-6");
  await expect(page.locator("#product")).toHaveValue("SKU-07");
  expect(await snapshot(page)).toEqual(original);
  await page.locator("body").evaluate((body, input) => body.insertAdjacentHTML("afterbegin", input), injected);
  expect(await snapshot(page)).toEqual(original);
});
