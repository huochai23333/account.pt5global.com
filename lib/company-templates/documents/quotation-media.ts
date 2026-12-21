import { installQuotationImages } from "./quotation-images";
import { installQuotationPrint } from "./quotation-print";

// 与原模板同一沙箱执行。不能改动原输入框数量、排序或旧文档记录的 DOM 路径。
export function quotationMediaScript(readOnly: boolean) {
  return `(${installQuotationMedia.toString()})(${readOnly},${installQuotationImages.toString()});(${installQuotationPrint.toString()})();`;
}

function installQuotationMedia(readOnly: boolean, installImages: typeof installQuotationImages) {
  type Extra = { photo?: string; link?: string };
  type Saved = { format: string; productExtras?: Record<string, Extra> };
  const q = window as typeof window & {
    PT5Template?: {
      exportState(): Saved | Promise<Saved>;
      importState(state: Saved): void | Promise<void>;
    };
    calc(): void;
    normUrl(value: string): string;
    syncPhotoLinks(): void;
    validate?(): void;
    pt5PendingPhotos?: () => Promise<void> | undefined;
    setPhotoData(cell: Element, data: string): void;
    setPhoto(input: HTMLInputElement): void;
    fieldOf(row: Element): { el: Element; kind?: string }[];
  };
  if (!document.querySelector("#sheet .prow .pwrap .photo") ||
      !document.querySelector("#sheet .prow .f-imgdata") ||
      !q.setPhotoData || !q.syncPhotoLinks || !q.fieldOf) return;

  const style = document.createElement("style");
  style.textContent = `
    #sheet .pwrap {display:flex;align-items:center;justify-content:center;gap:6px}
    #sheet .pwrap .photo {margin:0}
    #sheet .pt5-photo-2:empty::before {content:"+ Add photo";font-weight:600}
    #sheet .pt5-photo-2:empty {cursor:pointer}
    #sheet .pt5-link-2 {display:none}
    @media screen {
      #sheet .prow .pwrap {min-width:138px}
      #sheet .prow .photo {flex:none}
      #sheet .prow .clrphoto, #sheet .pt5-remove-2 {
        margin:5px 0 0 4px;padding:5px 0;width:32px;vertical-align:middle
      }
      #sheet .pwrap:has(.photo:first-of-type img) ~ .f-imgurl,
      #sheet .pwrap:has(.pt5-photo-2 img) ~ .pt5-extra-field {
        display:inline-block;width:calc(100% - 36px);min-width:0;vertical-align:middle
      }
      #sheet .pwrap ~ .f-imgurl {min-width:0}
      #sheet .pt5-copy-row {background:#f2f7fc;border-color:#c8d6e4;color:var(--navy);font-weight:600;padding:5px 12px}
      #sheet .pt5-copy-row:hover {background:#dfebf7}
    }
    @media print {
      #sheet .pwrap .photo:not(:has(img)), #sheet .pt5-extra-field {display:none!important}
      #sheet .pwrap:has(.pt5-photo-2 img):has(.photo:first-of-type img) {width:100%}
      #sheet .pwrap:has(.pt5-photo-2 img):has(.photo:first-of-type img) .photo {
        flex:1 1 0;min-width:0;width:0;min-height:8mm
      }
      #sheet .pwrap .photo {border-color:var(--line);outline:none;box-shadow:none}
      #sheet .pwrap .photo img {object-fit:contain}
      #sheet .pt5-link-2[href] {display:inline-block;color:inherit;font-size:var(--fs,9px);font-weight:700;text-decoration:underline}
    }`;
  document.head.append(style);
  const rows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>("#sheet tr.prow"));
  const data = (row: Element) => row.querySelector<HTMLInputElement>(".f-imgdata")!;
  const product = (row: HTMLTableRowElement) => row.cells[2].querySelectorAll("input")[1];
  const photoUrl = (row: Element) => row.querySelector<HTMLInputElement>(".f-imgurl")!;
  function webUrl(input = "") {
    const url = q.normUrl(input);
    return /^https?:\/\//i.test(url) ? url : "";
  }
  const local = (value: string) => /^data:image\/(png|jpeg|gif|bmp|webp);base64,/i.test(value);
  function changed() {
    q.calc();
    document.dispatchEvent(new Event("change"));
  }
  function extraField(cell: Element, label: string, update: (value: string) => void) {
    const host = document.createElement("span");
    host.className = "pt5-extra-field noprint";
    // 原版点击图片单元格会强制聚焦第一张图，保留新输入框内的光标。
    for (const name of ["click", "dblclick"]) host.addEventListener(name, event => event.stopPropagation());
    const root = host.attachShadow({mode: "open"});
    root.innerHTML = `<style>
      :host{display:block;margin-top:5px}
      input{box-sizing:border-box;width:100%;border:1px solid #e3e9f0;border-radius:7px;padding:6px 3px;font:11px "Segoe UI",sans-serif;color:var(--ink)}
      input:focus{outline:2px solid var(--orange)}
      input:invalid{border-color:#cc530c}
    </style><input inputmode="url" autocomplete="off" spellcheck="false">`;
    const field = root.querySelector("input")!;
    field.setAttribute("aria-label", label);
    field.placeholder = label + " (optional)";
    field.oninput = () => update(field.value);
    field.onblur = () => { if (field.value) update(q.normUrl(field.value)); };
    cell.insertBefore(host, cell.querySelector(".pt5-copy-row"));
    return field;
  }
  function setup(row: HTMLTableRowElement) {
    const cell = row.cells[1];
    const wrap = cell.querySelector(".pwrap")!;
    const second = document.createElement("div");
    second.className = "photo pt5-photo-2";
    second.tabIndex = 0;
    second.title = "Paste a photo, drop a file or double-click to browse";
    second.setAttribute("aria-label", "Product photo 2");
    wrap.append(second);
    const link = document.createElement("a");
    link.className = "pt5-link-2";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "Link 2 ↗";
    cell.append(link);
    const remove = cell.querySelector<HTMLButtonElement>(".clrphoto")!;
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "mini rem noprint pt5-remove-2";
    clear.textContent = "× 2";
    clear.title = "Remove photo 2";
    clear.onclick = () => { delete data(row).dataset.secondPhoto; changed(); };
    const image = extraField(cell, "Image URL 2", value => {
      if (value) data(row).dataset.secondPhoto = value;
      else delete data(row).dataset.secondPhoto;
      changed();
    });
    cell.append(clear);
    const address = extraField(row.cells[2], "Product link 2", value => {
      if (value) product(row).dataset.secondLink = value;
      else delete product(row).dataset.secondLink;
      changed();
    });
    photoUrl(row).setAttribute("aria-label", "Image URL 1");
    product(row).setAttribute("aria-label", "Product link 1");
    for (const name of ["click", "dblclick"]) {
      photoUrl(row).addEventListener(name, event => event.stopPropagation());
    }
    return { second, link, remove, clear, image, address };
  }
  const controls = new WeakMap<HTMLTableRowElement, ReturnType<typeof setup>>();
  function sync(row: HTMLTableRowElement) {
    let ui = controls.get(row);
    if (!ui) {
      ui = setup(row);
      controls.set(row, ui);
    }
    const { second, link, remove, clear, image, address } = ui;
    const photo = data(row).dataset.secondPhoto ?? "";
    const href = product(row).dataset.secondLink ?? "";
    const source = local(photo) ? photo : webUrl(photo);
    const target = webUrl(href);
    const primary = webUrl(product(row).value);
    const value = local(photo) ? "" : photo;
    if (image.value !== value) image.value = value;
    image.placeholder = local(photo) ? "Photo 2 added" : "Image URL 2 (optional)";
    if (address.value !== href) address.value = href;
    address.setCustomValidity(href && !target ? "Enter an HTTP or HTTPS product link." : "");
    image.setCustomValidity(photo && !source ? "Enter an HTTP or HTTPS image URL." : "");
    if (target) link.href = target;
    else link.removeAttribute("href");
    photoUrl(row).placeholder = data(row).value ? "Photo 1 added" : "Image URL 1";
    remove.textContent = "× 1";
    remove.setAttribute("aria-label", photo ? "Remove photo 1" : "× image");
    remove.title = "Remove photo 1";
    clear.setAttribute("aria-label", "Remove photo 2");
    clear.style.display = photo ? "inline-block" : "none";
    const old = second.querySelector("img");
    if (source !== (old?.getAttribute("src") ?? "")) {
      second.replaceChildren();
      second.classList.toggle("haspic", !!source);
      if (source) {
        const img = new Image();
        img.alt = "Product photo 2";
        img.src = source;
        second.append(img);
      }
    }
    const img = second.querySelector("img");
    if (img && (target || primary)) {
      let a = second.querySelector("a");
      if (!a) {
        a = document.createElement("a");
        a.target = "_blank";
        a.rel = "noopener";
        second.append(a);
        a.append(img);
      }
      a.href = target || primary;
      if (!a.querySelector(".plink")) {
        const badge = document.createElement("b");
        badge.className = "plink";
        badge.textContent = "↗";
        a.append(badge);
      }
    }
  }
  const originalLinks = q.syncPhotoLinks;
  q.syncPhotoLinks = () => {
    originalLinks();
    rows().forEach(sync);
  };
  // 未改动过的图片地址框失焦时，原模板会把已粘贴图片清空。
  const originalPhoto = q.setPhoto;
  q.setPhoto = input => {
    const row = input.closest("tr.prow");
    if (row && !input.value && data(row).value) return;
    originalPhoto(input);
  };
  const required = q.fieldOf;
  q.fieldOf = row => required(row).filter(item => {
    if (item.kind !== "photo" || data(row).value || photoUrl(row).value) return true;
    const extra = data(row).dataset.secondPhoto ?? "";
    return !local(extra) && !webUrl(extra);
  });
  q.syncPhotoLinks();
  // 只读预览直接打印，不经过编辑页的必填检查。
  if (readOnly) window.addEventListener("beforeprint", () => q.validate?.());

  let restoring = false;
  const ready = !readOnly ? installImages(changed, (cell, url) => q.setPhotoData(cell, url), () => restoring) : undefined;
  q.pt5PendingPhotos = ready;
  const api = q.PT5Template;
  if (!api) return;
  // 普通模板通过原字段 dataset 自动保存。早期内置接口只认固定数量的 controls，
  // 只给有扩展内容的行附带数据，保证旧单图快照往返后完全一致。
  const save = api.exportState.bind(api);
  api.exportState = async () => {
    await ready?.();
    const state = await save();
    if (state.format === "pt5-quotation-1") {
      rows().forEach((row, index) => {
        const photo = data(row).dataset.secondPhoto;
        const link = product(row).dataset.secondLink;
        if (photo || link) (state.productExtras ??= {})[index] = {
          ...(photo && { photo }),
          ...(link && { link }),
        };
      });
    }
    return state;
  };
  const load = api.importState.bind(api);
  api.importState = async state => {
    restoring = true;
    try {
      await load(state);
    } finally {
      restoring = false;
    }
    if (state.format === "pt5-quotation-1") {
      rows().forEach((row, index) => {
        const extra = state.productExtras?.[index];
        if (extra?.photo) data(row).dataset.secondPhoto = extra.photo;
        if (extra?.link) product(row).dataset.secondLink = extra.link;
      });
      q.syncPhotoLinks();
      document.dispatchEvent(new Event("change"));
    }
  };
}
