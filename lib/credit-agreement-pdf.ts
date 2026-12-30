const width = 1240;
const height = 1754;
const margin = 90;
const contentWidth = width - margin * 2;
const bottom = height - 125;
const ink = "#192f43";
const accent = "#106c68";
const font = 'Arial, "Microsoft YaHei", "PingFang SC", sans-serif';
const lossless = typeof CompressionStream !== "undefined";

// 每页在浏览器中合成一张图，保留本机字体、非拉丁文字和手写签名。
// PDF 结构中只写入固定指令和数字，用户输入不会作为 PDF 代码执行。
function assemblePdf(images: Blob[]) {
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let size = 0;
  function append(part: Blob | string) {
    const blob = typeof part === "string" ? new Blob([part]) : part;
    parts.push(blob);
    size += blob.size;
  }
  function object(...body: (Blob | string)[]) {
    offsets.push(size);
    append(`${offsets.length} 0 obj\n`);
    body.forEach(append);
    append("\nendobj\n");
  }

  append("%PDF-1.4\n%âãÏÓ\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const pages = images.map((_, i) => `${5 + 3 * i} 0 R`).join(" ");
  object(`<< /Type /Pages /Count ${images.length} /Kids [${pages}] >>`);
  const paint = new Blob(["q\n595 0 0 842 0 0 cm\n/Sheet Do\nQ\n"]);
  for (const image of images) {
    const id = offsets.length + 1;
    object(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${lossless ? "FlateDecode" : "DCTDecode"} /Length ${image.size} >>\nstream\n`,
      image,
      "\nendstream",
    );
    object(`<< /Length ${paint.size} >>\nstream\n`, paint, "\nendstream");
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Sheet ${id} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
  }
  const xref = size;
  const count = offsets.length + 1;
  append(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (const offset of offsets)
    append(`${String(offset).padStart(10, "0")} 00000 n \n`);
  append(
    `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return new Blob(parts, { type: "application/pdf" });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const result: string[] = [];
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = "";
    for (const word of paragraph.match(/\S+|\s+/gu) ?? []) {
      if (ctx.measureText(line + word).width > maxWidth && line) {
        result.push(line);
        line = "";
      }
      if (ctx.measureText(word).width <= maxWidth) {
        line += word;
        continue;
      }
      // 长证件号、链接和没有空格的地址也须完整输出。
      for (const char of word) {
        if (ctx.measureText(line + char).width > maxWidth) {
          result.push(line);
          line = "";
        }
        line += char;
      }
    }
    result.push(line);
  }
  return result;
}

export async function signedAgreementPdf(
  agreement: string,
  fields: Array<[string, string]>,
  signature: Blob,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: lossless,
  });
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.textBaseline = "top";
  const pages: Blob[] = [];
  let y = 0;

  const startPage = () => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = accent;
    ctx.font = `bold 24px ${font}`;
    ctx.fillText("PT5   /   CREDIT FACILITY AGREEMENT", margin, 60);
    ctx.fillRect(margin, 102, contentWidth, 3);
    ctx.fillStyle = "#c6d3d9";
    ctx.fillRect(margin, bottom + 28, contentWidth, 2);
    ctx.fillStyle = "#53687a";
    ctx.font = `20px ${font}`;
    ctx.fillText("CONFIDENTIAL", margin, bottom + 52);
    const page = String(pages.length + 1);
    ctx.fillText(
      page,
      width - margin - ctx.measureText(page).width,
      bottom + 52,
    );
    y = 142;
  };
  const finishPage = async () => {
    if (lossless) {
      // 纯文字页面无损压缩比 JPEG 更小。去除白底画布的透明通道后再压缩。
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const rgb = new Uint8Array(width * height * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4) {
        rgb[j++] = rgba[i];
        rgb[j++] = rgba[i + 1];
        rgb[j++] = rgba[i + 2];
      }
      const stream = new Blob([rgb])
        .stream()
        .pipeThrough(new CompressionStream("deflate"));
      pages.push(await new Response(stream).blob());
      return;
    }
    const image = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob?.type === "image/jpeg"
            ? resolve(blob)
            : reject(new Error("JPEG encoding failed")),
        "image/jpeg",
        0.93,
      );
    });
    pages.push(image);
  };
  const nextPage = async () => {
    await finishPage();
    startPage();
  };
  const write = async (
    text: string,
    style: string,
    color: string,
    spacing: number,
  ) => {
    ctx.font = `${style} ${font}`;
    for (const line of wrap(ctx, text, contentWidth)) {
      if (y + spacing > bottom) await nextPage();
      ctx.font = `${style} ${font}`;
      ctx.fillStyle = color;
      ctx.fillText(line, margin, y);
      y += spacing;
    }
  };

  startPage();
  await write("Electronic acceptance", "bold 36px", ink, 62);
  for (const [label, value] of fields) {
    if (y + 64 > bottom) await nextPage();
    await write(label, "bold 20px", accent, 28);
    await write(value, "24px", ink, 36);
    y += 14;
  }
  if (y + 205 > bottom) await nextPage();
  await write("Handwritten signature", "bold 20px", accent, 36);
  const bitmap = await createImageBitmap(signature);
  try {
    const scale = Math.min(contentWidth / bitmap.width, 160 / bitmap.height);
    ctx.drawImage(
      bitmap,
      margin,
      y,
      bitmap.width * scale,
      bitmap.height * scale,
    );
  } finally {
    bitmap.close();
  }

  await nextPage();
  for (const paragraph of agreement.split(/(?:\r?\n){2,}/)) {
    const isHeading = /^[A-Z][^a-z]+$|^\d+\.\s/.test(paragraph);
    if (isHeading && y + 90 > bottom) await nextPage();
    await write(
      paragraph,
      isHeading ? "bold 24px" : "23px",
      isHeading ? accent : ink,
      33,
    );
    y += 15;
  }
  await finishPage();
  return assemblePdf(pages);
}
