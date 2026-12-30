import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dist, output, build } from "./build.mjs";

const host = "https://credit.invalid";
const html =
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="/styles.css"><body><main style="margin:0 auto;padding:16px;max-width:1200px"></main><script src="/app.js"></script></body>';
const results = resolve(output, "screens");

export async function setup() {
  await mkdir(results, { recursive: true });
  await build();
  const script = await readFile(resolve(dist, "app.js"));
  const css = await readFile(resolve(dist, "styles.css"));
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--disable-background-networking"],
  });
  const errors = [],
    records = [];
  console.log("Chrome", browser.version());
  async function open(
    db,
    {
      role = "client",
      lang = "zh",
      width = 1440,
      view = "dashboard",
      order = 2,
      fail = false,
    } = {},
  ) {
    const context = await browser.newContext({
      viewport: { width, height: width < 800 ? 844 : 960 },
      isMobile: width < 800,
      hasTouch: width < 800,
      locale: lang === "zh" ? "zh-CN" : "en-US",
      timezoneId: "Asia/Shanghai",
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.process = { env: { NODE_ENV: "development" } };
    });
    const tag = [role, lang, width, view].join("-");
    page.setDefaultTimeout(5200);
    page.on("pageerror", (e) => errors.push(tag + " " + e.stack));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning")
        errors.push(tag + " " + m.text().slice(0, 320));
    });
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin === host) {
        if (url.pathname === "/")
          return route.fulfill({ contentType: "text/html", body: html });
        if (url.pathname === "/styles.css")
          return route.fulfill({ contentType: "text/css", body: css });
        if (url.pathname === "/app.js")
          return route.fulfill({
            contentType: "application/javascript",
            body: script,
          });
        if (url.pathname === "/transport" && req.method() === "POST") {
          const op = req.postDataJSON();
          if (
            fail &&
            op.method ===
              (role === "administrator"
                ? "credit_directory"
                : "credit_customers")
          ) {
            fail = false;
            return route.fulfill({
              json: { data: null, error: { message: "credit_forbidden" } },
            });
          }
          return route.fulfill({ json: db.dispatch(role, op) });
        }
      }
      errors.push("Blocked request " + url.origin + url.pathname);
      return route.abort("blockedbyclient");
    });
    await page.goto(
      host +
        "/?" +
        new URLSearchParams({ lang, view, role, order: String(order) }),
    );
    const finish = () => context.close();
    const capture = async (label, image = true) => {
      await page.evaluate(() => document.fonts.ready);
      const check = await page.evaluate(() => {
        const doc = document.documentElement;
        // Shared file pickers expose an absolutely positioned sr-only input.
        // Verify the modal by its visible controls, not that invisible width.
        const nodes = [
          doc,
          ...document.querySelectorAll(
            'main,[role="dialog"] form, [role="dialog"] fieldset',
          ),
        ];
        const clipped = [
          ...document.querySelectorAll(
            '[role="dialog"] :is(button,input,textarea,canvas):not(.sr-only)',
          ),
        ]
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            const frame = el.closest('[role="dialog"]').getBoundingClientRect();
            return (
              rect.width > 0 &&
              (rect.left < frame.left - 2 || rect.right > frame.right + 2)
            );
          })
          .map((el) => [el.tagName, el.getAttribute("name")]);
        return {
          text: document.body.innerText.slice(0, 140),
          overflows: nodes
            .filter(
              (el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2,
            )
            .map((el) => [el.tagName, el.clientWidth, el.scrollWidth])
            .concat(clipped),
          overlay: !!document.querySelector(
            "nextjs-portal, [data-nextjs-dialog-overlay]",
          ),
        };
      });
      const record = {
        role,
        lang,
        width,
        view,
        label,
        url: page.url(),
        ...check,
      };
      records.push(record);
      if (image)
        await page.screenshot({
          path: resolve(results, tag + "-" + label + ".png"),
          animations: "disabled",
          fullPage: true,
        });
      assert(check.text.length > 2, "Expected rendered content");
      assert(!check.overlay);
      assert.deepEqual(
        check.overflows,
        [],
        tag + " " + label + " overflow " + JSON.stringify(check.overflows),
      );
      console.log("PASS", tag, label);
    };
    return { page, finish, capture };
  }
  async function close() {
    for (const page of browser.contexts().flatMap((c) => c.pages())) {
      console.log(
        "Last page",
        page.url(),
        (await page.locator("body").innerText()).slice(-1000),
      );
      await page
        .screenshot({ path: resolve(results, "failure.png"), fullPage: true })
        .catch(() => {});
    }
    await browser.close();
    await writeFile(
      resolve(output, "observations.json"),
      JSON.stringify({ records, errors }, null, 2),
    );
    if (errors.length) console.error(errors.slice(0, 6));
  }
  return { open, close, errors };
}
