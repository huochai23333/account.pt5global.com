import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Run the draft route and its emitted sandbox script with synthetic form fields.
// The origin and template data are fixtures; no browser, credentials or network.
function load(file, dependencies) {
  const source = readFileSync(new URL("../../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  runInNewContext(outputText, { exports, URL, Response, require(id) {
    assert.ok(Object.hasOwn(dependencies, id), "unexpected dependency " + id);
    return dependencies[id];
  } });
  return exports;
}

const bridge = load("lib/company-templates/documents/frame-bridge.ts", {
  "./generic-adapter": { installGenericTemplateAdapter: function () {} },
  "./quotation-tools": { installQuotationTools: function () {} },
  "./quotation-media": { quotationMediaScript: () => "" },
});
const origin = "https://workspace.test";
const token = "12345678-0000-4000-8000-000000000001";
const initializers = {
  qDate: 'document.getElementById("qDate").value=new Date().toISOString().slice(0,10);',
  piDate: "document.getElementById('piDate').valueAsDate=new Date();",
};

async function open({ field = "qDate", time = "2026-12-20T17:23:00Z", revision = 1,
  state = {}, editorState = state, savedDocument = false, defaultValue, other = false } = {}) {
  const html = "<script>" + (other ? "" : initializers[field]) + "</script>";
  const route = load("app/api/company-template-document-drafts/[draftId]/content/route.ts", {
    "@/lib/company-templates/documents/api": {
      documentAccess: async () => ({}), documentFailure: (error) => { throw error; },
    },
    "@/lib/company-templates/documents/draft-repository": {
      readDraft: async () => ({ revision, state, updated_at: time }),
    },
    "@/lib/company-templates/documents/repository": { readDocumentHtml: async () => html },
    "@/lib/company-templates/documents/frame-bridge": bridge,
    "@/lib/public-site-origin": { getRequestPublicOrigin: () => origin },
    "@/lib/company-templates/content-security": { TEMPLATE_CONTENT_SECURITY_POLICY: "sandbox allow-scripts" },
  });
  const body = savedDocument ? bridge.documentBridge(html, token, origin) : await (
    await route.GET(new Request(origin + "/draft?loadToken=" + token), { params: { draftId: "probe" } })
  ).text();
  assert.ok(body.startsWith(html), "the hash-checked source remains untouched");
  const fieldValue = { type: "date", value: defaultValue ?? time.slice(0, 10), dispatchEvent() {} };
  const shipment = { type: "date", value: "" };
  const fields = { [field]: fieldValue, piShptDate: shipment };
  const handlers = {};
  const replies = [];
  const parent = { postMessage(value) { replies.push(value); } };
  const window = {
    addEventListener(name, handler) { handlers[name] = handler; },
    PT5Template: {
      version: 1,
      exportState: () => ({ date: fieldValue.value }),
      importState: (data) => { fieldValue.value = data.date; },
      subscribe() {},
    },
  };
  class Clock extends Date { constructor() { super(time); } }
  const document = { getElementById: (id) => fields[id] };
  runInNewContext(body.slice(html.length + "<script>".length, -"</script>".length), {
    parent, window, document, Date: Clock, Event,
  });
  await handlers.message({ source: parent, origin, data: {
    token, type: "pt5.document.initialize", state: editorState,
  } });
  assert.equal(replies.at(-1).type, "pt5.document.ready");
  assert.equal(shipment.value, "");
  return replies.at(-1).state.date;
}

test("新建报价和形式发票按北京日历初始化，跨月和跨年仍正确", async () => {
  for (const field of ["qDate", "piDate"]) {
    assert.equal(await open({ field }), "2026-12-21");
    assert.equal(await open({ field, time: "2026-12-31T16:00:00Z" }), "2027-01-01");
    assert.equal(await open({ field, time: "2026-12-31T15:59:59Z" }), "2026-12-31");
    assert.equal(await open({ field, time: "2024-02-28T18:20:00Z" }), "2024-02-29");
  }
});

test("已存草稿、重试中的编辑、正式文档及其他模板不重置日期", async () => {
  for (const field of ["qDate", "piDate"]) {
    assert.equal(await open({ field, revision: 2 }), "2026-12-20");
    assert.equal(await open({ field, state: { date: "2024-01-02" } }), "2024-01-02");
    assert.equal(await open({ field, editorState: { date: "" } }), "");
    assert.equal(await open({ field, defaultValue: "2027-02-02" }), "2027-02-02");
    assert.equal(await open({ field, savedDocument: true }), "2026-12-20");
    assert.equal(await open({ field, other: true }), "2026-12-20");
  }
});

test("另存为列表的文件夹、文件和模板日期与上海资料库一致", () => {
  const { SaveAsFiles } = load("components/dashboard/company-templates/documents/save-as-files.tsx", {
    "react/jsx-runtime": jsx,
    "lucide-react": { Folder: () => null, FileText: () => null, LoaderCircle: () => null },
    "@/components/ui/button": { Button: () => null, InteractiveButton: ({ children }) => children },
    "next-intl": {
      useTranslations: () => (key) => key,
      useFormatter: () => ({
        dateTime: (value, options) =>
          new Intl.DateTimeFormat("zh-CN", { timeZone: "UTC", ...options }).format(value),
      }),
    },
  });
  const instant = "2026-12-20T17:23:00Z";
  const items = ["folder", "file", "template"].map((kind) => ({
    id: kind, name: kind, path: [], kind,
    [kind === "template" ? "document" : kind]:
      kind === "template" ? { updated_at: instant } : { created_at: instant },
  }));
  const html = renderToStaticMarkup(jsx.jsx(SaveAsFiles, {
    browser: { folder: {}, items, page: 1, total: 3 }, busy: false, setName() {},
  }));
  assert.equal(html.match(/2026\/12\/21/g)?.length ?? 0, 3);
});
