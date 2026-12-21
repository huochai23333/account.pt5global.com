/** 在旧版报价 HTML 内运行。空目的地保留在编辑器中，不修改字段、勾选状态或原模板。 */
export function installQuotationPrint() {
  type Required = { el?: Element };
  const q = window as typeof window & {
    reqTargets: () => Required[];
    validate: () => Required[];
    calc: () => void;
    printScope: (mode: string, button?: Element) => void;
    pt5PendingPhotos?: () => Promise<void> | undefined;
    PT5Template?: { importState(state: unknown): Promise<void> | void };
  };
  if (!document.querySelector("#sheet .page .prow .f-cny") ||
      !q.reqTargets || !q.validate || !q.printScope || !q.calc) return;
  const pages = () => Array.from(document.querySelectorAll<HTMLElement>("#sheet .page"));
  const blank = "pt5-empty-destination";
  const explicit = "pt5-explicit-print";
  const included = (page: Element) => !!page.querySelector("input.inc:checked");
  const style = document.createElement("style");
  style.textContent = `
    @media print {
      #sheet .page.pt5-empty-destination { display:none!important }
      body.pt5-explicit-print:not(.incomplete) #sheet .page:not(.print-hide):not(.pt5-empty-destination) {
        display:block!important
      }
    }`;
  document.head.append(style);

  // 任何一项有内容都必须走原校验，含仅粘贴的图、第二个链接和数字 0。新建行自带 0.50 包装费。
  function hasProduct(page: Element) {
    return Array.from(page.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      "tr.prow input, tr.prow select, tr.prow textarea",
    )).some(field => {
      if (field.dataset.secondPhoto || field.dataset.secondLink) return true;
      if (field instanceof HTMLInputElement && field.classList.contains("f-pack") &&
          field.defaultValue === "0.50" && field.value === field.defaultValue) return false;
      return field.value.trim() !== "" || field.validity.badInput;
    });
  }
  const targets = q.reqTargets;
  q.reqTargets = () => {
    const all = pages();
    const populated = new Set(all.filter(hasProduct));
    // 全空单仍保留原来的缺项提示。页内有半填行时也不得跳过。
    for (const page of all) page.classList.toggle(blank, populated.size > 0 && !populated.has(page));
    return targets().filter(item => !item.el?.closest("." + blank));
  };
  const validate = q.validate;
  q.validate = () => {
    const missing = validate();
    const count = document.querySelectorAll("#sheet ." + blank).length;
    const badge = document.getElementById("needBadge");
    if (badge && count) badge.textContent += " · " + count + " empty destination" +
      (count === 1 ? "" : "s") + " excluded from print";
    return missing;
  };
  // 旧版增删目的地和商品行只重算金额，不触发 input。等到本次插入及复制字段全部结束再更新提示。
  const sheet = document.getElementById("sheet")!;
  new MutationObserver(changes => {
    if (changes.some(change => change.target === sheet || change.target.nodeName === "TBODY")) q.validate();
  }).observe(sheet, { childList: true, subtree: true });

  // 历史 addDest 的滚动和旧打印动作的隐藏标记不能影响打开时的视口。
  const api = q.PT5Template;
  if (api) {
    const load = api.importState.bind(api);
    api.importState = async state => {
      await load(state);
      document.querySelectorAll(".print-hide").forEach(element => element.classList.remove("print-hide"));
      q.calc();
      q.validate();
      const first = pages().find(hasProduct);
      const table = first?.querySelector("tr.prow")?.closest("table");
      const align = () => {
        const offset = table ? table.getBoundingClientRect().top + window.scrollY -
          (document.querySelector(".bar")?.getBoundingClientRect().height ?? 0) - 8 : 0;
        window.scrollTo({ top: Math.max(0, offset), left: 0, behavior: "instant" });
      };
      align();
      // Chrome 可能在下一帧才提交旧 addDest 的平滑滚动。校正一次，不阻塞后台标签的恢复。
      if (table) requestAnimationFrame(align);
    };
  }

  const print = q.printScope;
  let mode = "";
  const numbers = new Map<Element, string>();
  function finish() {
    document.body.classList.remove(explicit);
    numbers.forEach((text, element) => { element.textContent = text; });
    numbers.clear();
    mode = "";
  }
  q.printScope = (scope, button) => {
    const pending = q.pt5PendingPhotos?.();
    if (pending) {
      void pending.then(() => q.printScope(scope, button));
      return;
    }
    finish();
    q.validate();
    const selected = pages().filter(page =>
      !page.classList.contains(blank) && (scope === "all" ||
        (scope === "one" ? page === button?.closest(".page") : included(page))));
    if (!selected.length) {
      window.alert("Select a destination with products before printing.");
      return;
    }
    mode = scope;
    if (scope === "all" || scope === "one") document.body.classList.add(explicit);
    try {
      print(scope, button);
    } finally {
      if (document.body.classList.contains("incomplete")) finish();
    }
  };
  window.addEventListener("beforeprint", () => {
    q.validate();
    if (document.body.classList.contains("incomplete")) return;
    const products = pages().filter(page => !page.classList.contains(blank));
    // 只读打印和 Ctrl+P 没有显式范围。保留有效勾选；没有勾选商品时不能只打印条款。
    if (!mode && !products.some(included)) {
      mode = "all";
      document.body.classList.add(explicit);
    }
    const printed = products.filter(page => mode ? !page.classList.contains("print-hide") : included(page));
    printed.forEach((page, index) => {
      const number = page.querySelector(".pnum");
      if (!number) return;
      if (!numbers.has(number)) numbers.set(number, number.textContent ?? "");
      number.textContent = "Page " + (index + 1) + " of " + printed.length;
    });
  });
  window.addEventListener("afterprint", finish);
  q.validate();
}
