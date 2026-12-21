// 在报价单沙箱中运行。一次读完所选图片再更新整行，连续两次 Ctrl+V 也按粘贴顺序落位。
export function installQuotationImages(
  changed: () => void,
  setPrimary: (cell: Element, url: string) => void,
  restoring: () => boolean,
) {
  const q = window as typeof window & {
    ensurePhotoFile(): HTMLInputElement;
    lastPhotoTd: HTMLTableCellElement | null;
    printScope(mode: string, button?: Element): void;
  };
  const picker = q.ensurePhotoFile;
  q.ensurePhotoFile = () => {
    const input = picker();
    input.multiple = true;
    return input;
  };
  async function read(file: File) {
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = url;
    await image.decode();
    // 整份报价的保存上限为 10 MiB。小截图保留原字节，大图按比例缩放，保留透明背景。
    const longest = Math.max(image.naturalWidth, image.naturalHeight);
    if ((file.size <= 350 * 1024 || longest <= 1280) && /^image\/(png|jpeg|gif|webp|bmp)$/i.test(file.type)) return url;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / longest);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.9);
  }
  let pending: Promise<void> | undefined;
  function add(cell: Element, files: File[], preferSecond = false) {
    const hidden = cell.querySelector<HTMLInputElement>(".f-imgdata")!;
    const url = cell.querySelector<HTMLInputElement>(".f-imgurl")!;
    async function apply() {
      if (!cell.isConnected) return;
      const first = hidden.value || url.value.trim();
      const second = hidden.dataset.secondPhoto;
      if (files.length > Number(!first) + Number(!second)) {
        alert("Up to two photos per product. Remove a photo before adding another.");
        return;
      }
      const images = await Promise.all(files.map(read));
      if (!cell.isConnected) return;
      if (first !== (hidden.value || url.value.trim()) || second !== hidden.dataset.secondPhoto) {
        alert("The photos changed. Please add your images again.");
        return;
      }
      if (!first && (!preferSecond || second || files.length > 1)) setPrimary(cell, images.shift()!);
      if (images.length) hidden.dataset.secondPhoto = images[0];
      changed();
    }
    const work = (pending ?? Promise.resolve()).then(apply).catch(() => {
      alert("Unable to read the photo. Try a PNG or JPEG file.");
    });
    pending = work;
    void work.then(() => { if (pending === work) pending = undefined; });
  }
  const images = (list: FileList) => Array.from(list).filter((file) => file.type.startsWith("image/"));
  function destination(event: Event) {
    return event.target instanceof Element ? event.target.closest("tr.prow td:has(.f-imgdata)") : null;
  }
  function consume(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  let selected: Element | null = null;
  function secondSlot(event: Event) {
    return event.target instanceof Element ? event.target.closest(".pt5-photo-2") : null;
  }
  window.addEventListener("click", event => {
    if (event.isTrusted) selected = secondSlot(event);
  }, true);
  window.addEventListener("paste", (event) => {
    const data = event.clipboardData;
    if (!data) return;
    const files = images(data.files);
    if (!files.length) return;
    const cell = destination(event) ?? q.lastPhotoTd;
    if (!cell?.isConnected) return;
    consume(event);
    add(cell, files, !!secondSlot(event) || cell.contains(selected));
  }, true);
  window.addEventListener("drop", (event) => {
    const cell = destination(event);
    if (!cell || !event.dataTransfer) return;
    const files = images(event.dataTransfer.files);
    if (!files.length) return;
    consume(event);
    add(cell, files, !!secondSlot(event));
  }, true);
  window.addEventListener("change", (event) => {
    const input = event.target;
    // 历史快照中的合成 change 仍交给原模板恢复；新文件只保存解码后的结果。
    if (restoring() || !(input instanceof HTMLInputElement) || input.id !== "photoFileInput") return;
    const files = input.files && images(input.files);
    const cell = q.lastPhotoTd;
    if (!cell || !files?.length) return;
    consume(event);
    input.value = "";
    add(cell, files, cell.contains(selected));
  }, true);
  const print = q.printScope;
  q.printScope = (mode, button) => {
    if (pending) void pending.then(() => print(mode, button));
    else print(mode, button);
  };
  return () => pending;
}
