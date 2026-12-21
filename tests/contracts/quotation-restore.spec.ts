import { expect, test, type Page } from "@playwright/test";
import { documentBridge } from "../../lib/company-templates/documents/frame-bridge";

// 复现旧报价单的逐页必填检查。只使用本地合成的商品，实际恢复、监听和打印增强由产品代码负责。
const destination = (country: string, number: number) => `
  <section class="page">
    <span class="pnum">Page ${number} of 2</span>
    <input class="inc" type="checkbox" checked><input class="f-dest" value="${country}">
    <table><tbody><tr class="prow">
      <td>1</td><td><div class="pwrap"><div class="photo" tabindex="0">Photo</div></div>
        <input class="f-imgurl"><input class="f-imgdata" type="hidden"><button class="clrphoto">×</button></td>
      <td data-label="Product name"><input class="wide" placeholder="Product name / SKU"><input class="wide"></td>
      <td><input class="f-cny" type="number"><input class="f-pack" type="number" value="0.50"></td>
      <td class="print-value"></td>
    </tr></tbody></table>
  </section>`;

const html = `<!DOCTYPE html><html><head><style>
  .page { min-height: 110vh }
  @media print {
    body.incomplete #sheet, .print-hide, input { display:none!important }
    .page:not(:has(input.inc:checked)){display:none!important}
  }
</style></head><body>
<div class="bar"><button onclick="printScope('all')">Print all</button>
  <button onclick="printScope('selected')">Print selected</button>
  <button onclick="addDest()">Add destination</button><span id="needBadge"></span></div>
<main id="sheet">${destination("US", 1)}${destination("DE", 2)}</main>
<script>
  function addDest(){
    document.querySelector("#sheet").insertAdjacentHTML("beforeend",${JSON.stringify(destination("FR", 3))});
    calc();
  }
  function rowTemplate(){} function renderPhoto(){}
  function syncPhotoLinks(){} function setPhotoData(){} function normUrl(url){return url}
  var lastPhotoTd;
  function setLastPhoto(cell){lastPhotoTd=cell}
  function ensurePhotoFile(){
    const existing=document.getElementById("photoFileInput");
    if(existing)return existing;
    const input=document.createElement("input");
    input.id="photoFileInput"; input.type="file"; input.hidden=true;
    input.onclick=event=>{
      event.preventDefault();
      document.body.dataset.browsed="yes";
    };
    input.onchange=()=>{
      const reader=new FileReader(), cell=lastPhotoTd;
      reader.onload=()=>{cell.dataset.restoredPhoto=reader.result};
      reader.readAsDataURL(input.files[0]);
    };
    document.body.append(input);
    return input;
  }
  document.addEventListener("dblclick",event=>{
    if(!event.target.closest(".photo"))return;
    setLastPhoto(event.target.closest("td"));
    ensurePhotoFile().click();
  });
  function fieldOf(row){
    return [row.querySelector(".wide"), row.querySelector(".f-cny")].map(el=>({el}));
  }
  function reqTargets(){
    return Array.from(document.querySelectorAll("tr.prow")).flatMap(fieldOf);
  }
  function validate(){
    const missing=reqTargets().filter(item=>!item.el.value);
    document.body.classList.toggle("incomplete",missing.length>0);
    document.querySelector("#needBadge").textContent=String(missing.length);
    return missing;
  }
  function calc(){
    document.querySelectorAll("tr.prow").forEach(row=>{
      row.querySelector(".print-value").textContent=fieldOf(row).map(item=>item.el.value).join(" ");
    });
  }
  document.addEventListener("input",()=>{calc(); validate()});
  function guardPrint(){return !validate().length}
  function printScope(mode){
    document.body.dataset.attempted="yes";
    if(!guardPrint())return;
    document.querySelectorAll(".page").forEach(p=>p.classList.toggle("print-hide",mode!=="all"&&!p.querySelector(".inc").checked));
    window.print();
  }
  window.print=()=>{
    window.dispatchEvent(new Event("beforeprint"));
    document.body.dataset.printed="yes";
  };
  window.onafterprint=()=>document.querySelectorAll(".print-hide").forEach(p=>p.classList.remove("print-hide"));
  window.addEventListener("message",event=>{
    if(event.data.type==="pt5.document.ready")document.body.dataset.ready="yes";
    if(event.data.type==="pt5.document.dirty")document.body.dataset.dirty="yes";
  });
  calc();
</script></body></html>`;

const snapshot = (page: Page) => page.evaluate(async () => {
  const api = (window as typeof window & { PT5Template: {
    exportState(): Promise<{ fields: unknown[]; editable: unknown[]; images: unknown[]; actions: unknown[] }>;
  } }).PT5Template;
  return api.exportState();
});

async function openLegacy(page: Page) {
  const origin = "http://localhost:39887";
  const body = documentBridge(html, "fixture", origin);
  await page.route("**/*", route => route.request().url() === origin + "/"
    ? route.fulfill({ contentType: "text/html; charset=utf-8", body })
    : route.abort());
  await page.goto(origin);
  const pages = page.locator("#sheet .page");
  const blank = pages.first();
  const product = pages.last();
  await product.getByPlaceholder("Product name / SKU").fill("SKU-02");
  await product.locator(".f-cny").fill("112");
  const saved = await snapshot(page);
  const { fields, editable, images } = saved;
  // 旧版按 HTML 根节点起的子节点序号记录点击。1/0/0 指向工具栏中的打印按钮。
  const actions = Array.from({ length: 80 }, () => ({
    kind: "click", path: "1/0/0", before: { fields, editable, images }, answers: [],
  }));
  const legacy = { ...saved, actions };
  // 排除浏览器刷新时记住了测试填写最后一页时的滚动位置。
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.reload();
  await expect(product).not.toBeInViewport();
  await expect(product.locator(".f-cny")).toHaveValue("");
  await page.evaluate(state => window.postMessage({
    type: "pt5.document.initialize", token: "fixture", state,
  }, "*"), legacy);
  const root = page.locator("body");
  await expect(root).toHaveAttribute("data-ready", "yes");
  await expect(root).not.toHaveAttribute("data-attempted", "yes");
  await expect(product).toBeInViewport();
  await expect(product.getByPlaceholder("Product name / SKU")).toHaveValue("SKU-02");
  await expect(product.locator(".f-cny")).toHaveValue("112");
  await expect(blank).toBeVisible();
  return { legacy, blank, product, root };
}

// emulateMedia 只更改 CSS 媒体，窗口事件需要按实际打印顺序派发。
async function expectProductPrint(page: Page) {
  const pages = page.locator("#sheet .page");
  const number = pages.last().locator(".pnum");
  const checkbox = pages.last().locator(".inc");
  const checked = await checkbox.isChecked();
  const print = page.getByRole("button", { name: "Print all", exact: true });
  await print.click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
  await page.emulateMedia({ media: "print" });
  await expect(pages.first()).toBeHidden();
  await expect(checkbox).toBeChecked({ checked });
  await expect(number).toHaveText("Page 1 of 1");
  await expect(pages.last().locator(".print-value")).toBeVisible();
  await expect(pages.last().locator(".print-value")).toHaveText("SKU-02 112");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => { window.dispatchEvent(new Event("afterprint")); });
  await expect(number).toHaveText("Page 2 of 2");
  await expect(pages.first()).toBeVisible();
}

test("历史报价保留空目的地和点击记录，打印只呈现完整的商品页", async ({ page }) => {
  const { legacy, blank, product, root } = await openLegacy(page);
  await expectProductPrint(page);
  await expect(root).not.toHaveAttribute("data-dirty", "yes");
  expect(await snapshot(page)).toEqual(legacy);

  // 只填了商品名的页面仍需校验，不能把半填商品按空白目的地跳过。
  const print = page.getByRole("button", { name: "Print all", exact: true });
  await blank.getByPlaceholder("Product name / SKU").fill("Incomplete");
  await root.evaluate(el => el.removeAttribute("data-printed"));
  await print.click();
  await expect(root).toHaveClass(/incomplete/);
  await expect(root).not.toHaveAttribute("data-printed", "yes");

  await blank.getByPlaceholder("Product name / SKU").clear();
  await product.getByPlaceholder("Product name / SKU").clear();
  await product.locator(".f-cny").clear();
  await print.click();
  await expect(root).toHaveClass(/incomplete/);
  await expect(root).not.toHaveAttribute("data-printed", "yes");
});

test("只勾选空页时禁止打印所选，打印全部仍输出未勾选商品页并保留原选择", async ({ page }) => {
  const { blank, product, root } = await openLegacy(page);
  await product.locator(".inc").uncheck();
  const before = await snapshot(page);
  await page.getByRole("button", { name: "Print selected", exact: true }).click();
  await expect(root).not.toHaveAttribute("data-printed", "yes");
  await expectProductPrint(page);
  await expect(blank.locator(".inc")).toBeChecked();
  await expect(product.locator(".inc")).not.toBeChecked();
  await expect(root).not.toHaveClass(/pt5-explicit-print/);
  expect(await snapshot(page)).toEqual(before);
});

test("浏览器直接打印在没有勾选有效页时回退，有有效勾选时只打印这些页", async ({ page }) => {
  const { blank, product, root } = await openLegacy(page);
  await product.locator(".inc").uncheck();
  for (const selected of [false, true]) {
    if (selected) {
      await blank.getByPlaceholder("Product name / SKU").fill("SKU-01");
      await blank.locator(".f-cny").fill("52");
    }
    const before = await snapshot(page);
    await page.evaluate(() => window.print());
    await page.emulateMedia({ media: "print" });
    await expect(blank).toBeVisible({ visible: selected });
    await expect(product).toBeVisible({ visible: !selected });
    await expect((selected ? blank : product).locator(".pnum")).toHaveText("Page 1 of 1");
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => { window.dispatchEvent(new Event("afterprint")); });
    await expect(root).not.toHaveClass(/pt5-explicit-print/);
    expect(await snapshot(page)).toEqual(before);
  }
});

test("追加空白目的地后立即显示排除数量，不需要再输入或打印", async ({ page }) => {
  await openLegacy(page);
  const badge = page.locator("#needBadge");
  await expect(badge).toContainText("1 empty destination excluded");
  await page.getByRole("button", { name: "Add destination", exact: true }).click();
  await page.getByRole("textbox", { name: "New destination" }).fill("FR");
  await page.getByRole("button", { name: "Create destination" }).click();
  await expect(page.locator("#sheet .page")).toHaveCount(3);
  await expect(badge).toContainText("2 empty destinations excluded");
  await expect(page.locator("body")).not.toHaveAttribute("data-printed", "yes");
});

test("双击后取消选图不触发保存，历史选图只恢复文件和目标商品", async ({ page }) => {
  const { legacy, product, root } = await openLegacy(page);
  const photo = product.locator(".prow .photo[tabindex]").first();
  await photo.dblclick();
  await expect(root).toHaveAttribute("data-browsed", "yes");
  expect.soft(await root.getAttribute("data-dirty")).toBeNull();
  expect.soft((await snapshot(page)).actions).toHaveLength(legacy.actions.length);

  // 旧版双击时才追加 file 输入框，后续 change 依赖该节点和最后选中的商品格。
  const [photoPath, filePath] = await photo.evaluate(element => {
    function path(node: Element): string {
      if (!node.parentElement) return "";
      const parent = node.parentElement;
      return path(parent) + "/" + Array.prototype.indexOf.call(parent.children, node);
    }
    return [path(element).slice(1), path(document.querySelector("#photoFileInput")!).slice(1)];
  });
  const { fields, editable, images } = legacy;
  const before = { fields, editable, images };
  const file = { name: "test.gif", type: "image/gif", url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" };
  const state = { ...legacy, actions: [
    { kind: "dblclick", path: photoPath, before, answers: [] },
    { kind: "change", path: filePath, before, answers: [], files: [file] },
  ] };
  await page.reload();
  await expect(page.locator("#photoFileInput")).toHaveCount(0);
  await page.evaluate(saved => window.postMessage({
    type: "pt5.document.initialize", token: "fixture", state: saved,
  }, "*"), state);
  await expect(root).toHaveAttribute("data-ready", "yes");
  await expect(product.locator("td:has(.photo)")).toHaveAttribute("data-restored-photo", file.url);
  expect(await root.getAttribute("data-browsed")).toBeNull();
  expect(await snapshot(page)).toEqual(state);
});
