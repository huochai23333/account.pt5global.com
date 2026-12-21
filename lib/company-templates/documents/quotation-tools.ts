export type QuotationShape = { page: number; rows: number; create: boolean };

// 该函数序列化到模板的独立窗口，所有运行时依赖均来自当前报价模板。
export function installQuotationTools(
  record: (shape: QuotationShape) => void,
  readOnly: boolean,
) {
  const q = window as typeof window & {
    addDest(): void;
    rowTemplate(): string;
    calc(): void;
    validate?(): void;
    pt5PendingPhotos?: () => Promise<void> | undefined;
    renderPhoto(cell: Element, src: string): void;
    normUrl(value: string): string;
    syncPhotoLinks?(): void;
  };
  const add = document.querySelector<HTMLButtonElement>(
    'button[onclick="addDest()"]',
  );
  if (
    !add ||
    !document.querySelector("#sheet .prow .f-cny") ||
    !q.rowTemplate ||
    !q.renderPhoto
  )
    return;
  const pages = () =>
    Array.from(document.querySelectorAll<HTMLElement>("#sheet .page"));
  const rows = (page: Element) =>
    Array.from(page.querySelectorAll<HTMLTableRowElement>("tr.prow"));
  const fields = (cell: Element) =>
    Array.from(
      cell.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
        "input,select",
      ),
    );
  function reshape(shape: QuotationShape) {
    if (shape.create) q.addDest();
    const page = pages()[shape.page];
    const count = rows(page).length;
    if (shape.rows > count) {
      page
        .querySelector("tbody")!
        .insertAdjacentHTML(
          "beforeend",
          q.rowTemplate().repeat(shape.rows - count),
        );
      q.calc(); // 模板会在输入框旁生成打印节点，定位快照字段之前必须完成。
    }
    return page;
  }
  function refreshPhoto(cell: Element) {
    const url = cell.querySelector<HTMLInputElement>(".f-imgurl");
    if (url)
      q.renderPhoto(
        cell,
        cell.querySelector<HTMLInputElement>(".f-imgdata")?.value ||
          q.normUrl(url.value),
      );
  }
  const restore = { reshape, refreshPhoto, calculate: () => q.calc(), syncPhotos: () => q.syncPhotoLinks?.() };
  if (readOnly) return restore;

  const readCell = (cell: Element) =>
    fields(cell).map((field) => ({
      value: field.value,
      touched: field.dataset.touched,
      secondPhoto: field.dataset.secondPhoto,
      secondLink: field.dataset.secondLink,
    }));
  type CellData = ReturnType<typeof readCell>;
  function writeCell(cell: Element, data?: CellData) {
    fields(cell).forEach((field, i) => {
      field.value = data?.[i]?.value ?? "";
      const touched = data?.[i]?.touched;
      if (touched === undefined) delete field.dataset.touched;
      else field.dataset.touched = touched;
      for (const key of ["secondPhoto", "secondLink"] as const) {
        const value = data?.[i]?.[key];
        if (value) field.dataset[key] = value;
        else delete field.dataset[key];
      }
    });
  }
  function duplicateProduct(row: HTMLTableRowElement) {
    if (!row.isConnected) return;
    const pending = q.pt5PendingPhotos?.();
    if (pending) {
      void pending.then(() => duplicateProduct(row));
      return;
    }
    const page = row.closest<HTMLElement>(".page")!;
    const shape = {
      page: pages().indexOf(page),
      rows: rows(page).length + 1,
      create: false,
    };
    // 原模板为每行另建一行打印说明，副本必须插在说明之后。快照按行序恢复字段。
    const info = row.nextElementSibling;
    const anchor = info?.matches(".pinfo") ? info : row;
    anchor.insertAdjacentHTML("afterend", q.rowTemplate());
    const target = anchor.nextElementSibling as HTMLTableRowElement;
    writeCell(target, readCell(row));
    refreshPhoto(target.cells[1]);
    q.calc();
    q.validate?.();
    record(shape);
    const name = target.cells[2].querySelector<HTMLInputElement>("input");
    name?.focus();
    name?.setSelectionRange(name.value.length, name.value.length);
  }
  function addCopyButtons() {
    for (const cell of document.querySelectorAll(
      '#sheet tr.prow td[data-label="Product name"]:not(:has(.pt5-copy-row))',
    )) {
      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "mini noprint pt5-copy-row";
      copy.dataset.pt5QuotationControls = "";
      copy.textContent = "Copy row";
      copy.title = "复制本行到下方 / Copy this product to the next row";
      copy.onclick = () => duplicateProduct(cell.closest("tr")!);
      cell.append(copy);
    }
  }
  // 原模板加行、加目的地、恢复旧文档都会在创建完字段后调用 calc。
  const calculate = q.calc;
  q.calc = () => {
    calculate();
    addCopyButtons();
  };
  addCopyButtons();
  // 工具栏控件放在 Shadow DOM，避免被原模板的打印镜像和字段快照采集。
  const host = document.createElement("span");
  host.dataset.pt5QuotationControls = "";
  add.parentElement!.append(host);
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = `<style>
    :host{font:14px system-ui;color:#242424} button,select,input{font:inherit;padding:7px 12px;border:1px solid #aaa;border-radius:5px;background:white;color:inherit;cursor:pointer}
    dialog{max-width:min(90vw,360px);border:1px solid #aaa;border-radius:8px;padding:20px} dialog::backdrop{background:#0005}
    dialog h2{margin:0 0 12px;font-size:18px} dialog button,dialog select{margin:4px 0} select,input{max-width:100%;box-sizing:border-box} dialog label{display:block;margin:8px 0} [aria-pressed=true]{background:#eef5fa;border-color:#2675ad} [hidden]{display:none!important}
    aside{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);width:max-content;max-width:94vw;padding:8px;background:white;border:1px solid #aaa;border-radius:7px;z-index:9999;box-shadow:0 3px 12px #0002}
    aside span{display:block;margin:4px} @media print{:host{display:none}}
    </style><button id="mode">Select cells</button>
    <dialog aria-labelledby="dest-title"><h2 id="dest-title">Add destination</h2><button id="blank" aria-pressed="true">New empty table</button>
    <button id="choose" aria-pressed="false">Copy table</button><div hidden id="sources"><label>Copy from <select></select></label></div>
    <form><label>New destination <input required placeholder="e.g. DE"></label><button type="submit">Create destination</button></form>
    <button id="cancel">Cancel</button></dialog>
    <aside hidden><span role="status"></span><button id="copy">Copy</button> <button id="cut">Cut</button>
    <button id="paste">Paste</button> <button id="done">Done</button></aside>`;
  const button = (id: string) => ui.querySelector<HTMLButtonElement>("#" + id)!;
  const dialog = ui.querySelector("dialog")!;
  const source = ui.querySelector("select")!;
  const country = ui.querySelector("input")!;
  const sources = ui.querySelector<HTMLElement>("#sources")!;
  window.addEventListener(
    "click",
    (event) => {
      const addProduct =
        event.target instanceof Element &&
        event.target.closest('button[onclick="addRow(this)"]');
      if (event.isTrusted && addProduct) {
        const page = addProduct.closest<HTMLElement>(".page")!;
        const shape = {
          page: pages().indexOf(page),
          rows: rows(page).length + 1,
          create: false,
        };
        event.stopImmediatePropagation();
        event.preventDefault();
        record(shape);
        reshape(shape);
        return;
      }
      // 历史文档的程序化点击仍运行原 addDest，恢复时不弹选择框。
      if (
        !event.isTrusted ||
        !(event.target instanceof Element) ||
        !add.contains(event.target)
      )
        return;
      event.stopImmediatePropagation();
      event.preventDefault();
      source.replaceChildren(
        ...pages().map(
          (page, i) =>
            new Option(
              i +
                1 +
                " · " +
                page.querySelector<HTMLInputElement>(".f-dest")!.value +
                " (" +
                rows(page).length +
                " products)",
              String(i),
            ),
        ),
      );
      chooseMode(false);
      country.value = "";
      country.setCustomValidity("");
      dialog.showModal();
    },
    true,
  );
  function chooseMode(copy: boolean) {
    sources.hidden = !copy;
    button("blank").setAttribute("aria-pressed", String(!copy));
    button("choose").setAttribute("aria-pressed", String(copy));
  }
  button("blank").onclick = () => {
    chooseMode(false);
    country.focus();
  };
  button("choose").onclick = () => {
    chooseMode(true);
    source.focus();
  };
  country.oninput = () => country.setCustomValidity("");
  button("cancel").onclick = () => dialog.close();
  function create(from?: Element) {
    const originals = from ? rows(from) : [];
    const shape = {
      page: pages().length,
      create: true,
      rows: originals.length || 1,
    };
    record(shape);
    const page = reshape(shape);
    page.querySelector<HTMLInputElement>(".f-dest")!.value =
      country.value.trim();
    if (from) {
      for (const selector of [".f-org", ".f-div", ".f-packcur"]) {
        const original = from.querySelector<
          HTMLInputElement | HTMLSelectElement
        >(selector);
        const target = page.querySelector<HTMLInputElement | HTMLSelectElement>(
          selector,
        );
        if (original && target) {
          target.value = original.value;
          if (target.matches(".f-packcur")) target.dataset.touched = "1";
        }
      }
    }
    const targets = rows(page);
    originals.forEach((row, i) => {
      Array.from(row.cells).forEach((cell, j) =>
        writeCell(targets[i].cells[j], readCell(cell)),
      );
      refreshPhoto(targets[i].cells[1]);
    });
    q.calc();
    dialog.close();
    const dest = page.querySelector<HTMLInputElement>(".f-dest")!;
    dest.focus();
    dest.select();
  }
  ui.querySelector("form")!.onsubmit = (event) => {
    event.preventDefault();
    if (!country.value.trim()) {
      country.setCustomValidity("Enter the new destination.");
      country.reportValidity();
      return;
    }
    create(sources.hidden ? undefined : pages()[Number(source.value)]);
  };

  const style = document.createElement("style");
  style.textContent =
    "@media screen{.pt5-copy-row{display:block;margin:6px auto 0}.pt5-select .pt5-copy-row{visibility:hidden}.pt5-select .bar{position:static}.pt5-select thead th{cursor:crosshair;user-select:none}.pt5-range{outline:2px solid #2675ad;outline-offset:-2px;background:#e3f2ff!important}.pt5-select .prow td{cursor:crosshair;user-select:none}.pt5-select .prow td>*{pointer-events:none}}";
  document.head.append(style);
  const bar = ui.querySelector("aside")!;
  const status = ui.querySelector('[role="status"]')!;
  let anchor: HTMLTableCellElement | undefined,
    end: HTMLTableCellElement | undefined;
  let dragging = false;
  let selected: HTMLTableCellElement[][] = [];
  let clip:
    | {
        cells: HTMLTableCellElement[][];
        data: CellData[][];
        column: number;
        cut: boolean;
      }
    | undefined;
  function clear() {
    selected.flat().forEach((cell) => cell.classList.remove("pt5-range"));
    selected = [];
  }
  function highlight(cell: HTMLTableCellElement) {
    if (!anchor || anchor.closest("table") !== cell.closest("table")) return;
    end = cell;
    clear();
    const all = rows(cell.closest("table")!);
    const a = all.indexOf(anchor.closest("tr")!),
      b = all.indexOf(cell.closest("tr")!);
    const left = Math.min(anchor.cellIndex, cell.cellIndex),
      right = Math.max(anchor.cellIndex, cell.cellIndex);
    selected = all
      .slice(Math.min(a, b), Math.max(a, b) + 1)
      .map((row) => Array.from(row.cells).slice(left, right + 1));
    selected.flat().forEach((td) => td.classList.add("pt5-range"));
    status.textContent =
      selected.length + " rows × " + (right - left + 1) + " columns";
  }
  function toggle(on: boolean) {
    clear();
    anchor = end = undefined;
    dragging = false;
    document.body.classList.toggle("pt5-select", on);
    bar.hidden = !on;
    status.textContent =
      "Drag across cells or click a column header. Shift-click to extend.";
    if (!on) clip = undefined;
  }
  button("mode").onclick = () => toggle(bar.hidden);
  button("done").onclick = () => toggle(false);
  function productCell(target: EventTarget | null) {
    return target instanceof Element
      ? target.closest<HTMLTableCellElement>("#sheet .prow > td")
      : null;
  }
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (bar.hidden || e.pointerType !== "mouse") return;
      const header =
        e.target instanceof Element &&
        e.target.closest<HTMLTableCellElement>("#sheet thead th");
      if (header && e.button === 0) {
        e.preventDefault();
        const table = header.closest("table")!;
        const products = rows(table);
        if (!products.length) return;
        if (!e.shiftKey || anchor?.closest("table") !== table)
          anchor = products[0].cells[header.cellIndex];
        else anchor = products[0].cells[anchor.cellIndex];
        highlight(products[products.length - 1].cells[header.cellIndex]);
        button("done").focus({ preventScroll: true });
        return;
      }
      const cell = productCell(e.target);
      if (e.button !== 0 || !cell) return;
      e.preventDefault();
      button("done").focus({ preventScroll: true });
      if (!e.shiftKey || anchor?.closest("table") !== cell.closest("table"))
        anchor = cell;
      dragging = true;
      highlight(cell);
    },
    true,
  );
  window.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerType !== "mouse") return;
    const cell = productCell(document.elementFromPoint(e.clientX, e.clientY));
    if (cell && cell !== end) {
      highlight(cell);
    }
  });
  for (const name of ["pointerup", "pointercancel"])
    window.addEventListener(name, () => {
      dragging = false;
    });
  window.addEventListener(
    "click",
    (e) => {
      if (!bar.hidden && productCell(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  function copy(cut: boolean) {
    if (!selected.length) return;
    clip = {
      cells: selected,
      data: selected.map((row) => row.map(readCell)),
      column: selected[0][0].cellIndex,
      cut,
    };
    status.textContent = "Select the destination row, then paste.";
  }
  function paste() {
    const first = selected[0]?.[0];
    if (!clip || !first?.isConnected) return;
    // 同一报价共用一份列定义。起始格只决定目标行，列仍取自来源。
    if (
      clip.cut &&
      clip.cells.some((row, i) =>
        row.some(
          (cell, j) =>
            !cell.isConnected ||
            JSON.stringify(readCell(cell)) !== JSON.stringify(clip!.data[i][j]),
        ),
      )
    ) {
      status.textContent = "The source changed. Select and cut it again.";
      return;
    }
    const page = first.closest<HTMLElement>(".page")!;
    const start = rows(page).indexOf(first.closest("tr")!);
    const shape = {
      page: pages().indexOf(page),
      rows: start + clip.data.length,
      create: false,
    };
    record(shape);
    reshape(shape);
    const targets = rows(page);
    const written = new Set<Element>();
    const photos = new Set<Element>();
    clip.data.forEach((row, i) =>
      row.forEach((data, j) => {
        const cell = targets[start + i].cells[clip!.column + j];
        writeCell(cell, data);
        written.add(cell);
        photos.add(cell);
      }),
    );
    if (clip.cut) {
      for (const cell of clip.cells.flat()) {
        if (written.has(cell)) continue;
        writeCell(cell);
        photos.add(cell);
      }
    }
    photos.forEach(refreshPhoto);
    q.calc();
    if (clip.cut) clip = undefined;
    status.textContent = "Pasted.";
  }
  button("copy").onclick = () => copy(false);
  button("cut").onclick = () => copy(true);
  button("paste").onclick = paste;
  window.addEventListener("keydown", (e) => {
    if (bar.hidden || dialog.open) return;
    if (e.key === "Escape") {
      toggle(false);
      return;
    }
    if (
      !(e.ctrlKey || e.metaKey) ||
      e.altKey ||
      !selected.length ||
      (e.target instanceof Element && e.target.matches("input,textarea,select"))
    )
      return;
    const key = e.key.toLowerCase();
    if (!["c", "x", "v"].includes(key)) return;
    e.preventDefault();
    if (key === "v") paste();
    else copy(key === "x");
  });
  return restore;
}
