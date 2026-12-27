import sanitizeHtml from "sanitize-html";

// 旧发送器会移除注释、保留换行。新签名即使输入了 HTML 或实体也始终按原文显示。
const textMarker = "<!--pt5:signature:text:v1-->";
const blocks = ["p", "div", "ul", "ol", "li", "blockquote", "pre", "table", "thead", "tbody", "tr"];

function textHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>");
}

// 只还原一层文本节点转义。sanitize-html 已解析旧 HTML 的命名实体和数字实体。
function unescapeText(value: string) {
  return value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

export function storeMailSignature(text: string): string {
  return text.trim() ? textMarker + textHtml(text.replace(/\r\n?/g, "\n")) : "";
}

function legacySignature(value: string) {
  // 历史签名常在姓名后用尖括号包住邮箱，HTML 解析器会将其误判为标签。
  const source = value.replace(/<([^<>@\s]+@[^<>@\s]+)>/g, "&lt;$1&gt;");
  const clean = sanitizeHtml(source, {
    allowedTags: [...blocks, "br", "span", "strong", "b", "em", "i", "u", "code", "th", "td", "a"],
    allowedAttributes: { a: ["href", "title"], "*": ["dir"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    nonTextTags: ["script", "style", "textarea", "option", "xmp", "iframe", "object", "svg", "math", "template", "noscript", "head"],
    exclusiveFilter: ({ tag, attribs }) =>
      tag === "a" && !/^(?:https?:\/\/|mailto:)/i.test(attribs.href ?? "") ? "excludeTag" : false,
  });

  // 仅在清理后的 HTML 上处理排版。相邻段落共用一个换行，连续 br 保留空行。
  let text = "";
  let html = "";
  let inPre = false;
  for (const token of clean.split(/(<[^>]+>)/)) {
    const tag = /^<\/?(\w+)/.exec(token)?.[1];
    if (!tag) {
      // 编辑器可能在 br 或段落后再输出源码换行，避免给每一行多加一个空行。
      const chunk = !inPre && text.endsWith("\n") ? token.replace(/^[ \t]*\n[ \t]*/, "") : token;
      text += chunk;
      html += inPre ? chunk : chunk.replaceAll("\n", "<br>");
      continue;
    }
    html += token;
    if (tag === "pre") inPre = !token.startsWith("</");
    if (tag === "br") text += "\n";
    else if (blocks.includes(tag) && !text.endsWith("\n")) text += "\n";
    else if (token === "</td>" || token === "</th>") text += "\t";
  }
  text = unescapeText(text).replaceAll("\u00a0", " ").replace(/[ \t]+\n/g, "\n").trim();
  return text ? { text, html } : { text: "", html: "" };
}

export function readMailSignature(stored: string): { text: string; html: string } {
  let text = stored.replace(/\r\n?/g, "\n");
  if (text.startsWith(textMarker)) {
    text = unescapeText(text.slice(textMarker.length).replaceAll("<br>", "\n"));
  } else if (/<\/?[a-z][\w:-]*(?=[\s/>])|<!--|&(?:#\d+|#x[\da-f]+|[a-z]\w*);/i.test(text)) {
    return legacySignature(text);
  }
  return text.trim() ? { text, html: textHtml(text) } : { text: "", html: "" };
}
