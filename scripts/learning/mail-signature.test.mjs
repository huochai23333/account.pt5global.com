import assert from "node:assert/strict";
import test from "node:test";
import sanitizeHtml from "sanitize-html";
import { readMailSignature, storeMailSignature } from "../../lib/mail/mail-signature.ts";

test("回车、空行、中文和邮箱在保存、读取和再保存后保持一致", () => {
  const input = "\r\n张敏 <sales@example.com>\r市场部\r\n\r\nPT5 & Co.\n";
  const text = "\n张敏 <sales@example.com>\n市场部\n\nPT5 & Co.\n";
  const html = "<br>张敏 &lt;sales@example.com&gt;<br>市场部<br><br>PT5 &amp; Co.<br>";
  const stored = storeMailSignature(input);
  assert.deepEqual(readMailSignature(stored), { text, html });
  assert.equal(storeMailSignature(text), stored);
  assert.doesNotMatch(stored, /\r/);
  // 旧版发送器清理签名后也能保留换行，不会向收件人显示格式标记。
  assert.equal(sanitizeHtml(stored, { allowedTags: ["br"] }), html.replaceAll("<br>", "<br />"));
});

test("新输入中的标签、实体和格式标记只作为文字展示，不会变成链接或图片", () => {
  const literal = '<br> &amp; &lt; 👍 "甲"\n<a href="https://example.com">原文</a>\n<img src=x> <script>x</script>';
  for (const input of [literal, storeMailSignature(literal), "<!--pt5:signature:text:v1--><b>文本</b>"]) {
    const { html, text } = readMailSignature(storeMailSignature(input));
    assert.equal(text, input);
    assert.doesNotMatch(html.replaceAll("<br>", ""), /[<>]/);
  }
  const forged = readMailSignature('<!--pt5:signature:text:v1--><img src="https://example.com/x">');
  assert.doesNotMatch(forged.html, /<img/);
});

test("旧纯文本、尖括号邮箱、旧版实体和换行可直接读取", () => {
  assert.deepEqual(readMailSignature("李雷 <lee@example.com>\r\n\rSales"), {
    text: "李雷 <lee@example.com>\n\nSales",
    html: "李雷 &lt;lee@example.com&gt;<br><br>Sales",
  });
  const escaped = readMailSignature("M&#252;ller &amp; 张&nbsp;三\n&copy; &#x32; &amp;lt;");
  assert.equal(escaped.text, "Müller & 张 三\n© 2 &lt;");
  assert.match(escaped.html, /<br>© 2 &amp;lt;/);
  assert.equal(readMailSignature("Lee <lee@example.com><BR/>团队").text, "Lee <lee@example.com>\n团队");
});

test("旧段落、空白行和预排版保留层次，链接标签不会出现在编辑文本中", () => {
  const original = '<div><strong>团队</strong><br>\n市场部<br /><br/>业务员</div>\n' +
    '<p><a href="https://example.com/?a=1&amp;b=2">主页</a> · <a href="mailto:a@example.com">邮件</a></p>' +
    '<div><pre>A\n  B</pre></div>';
  const { text, html } = readMailSignature(original);
  assert.equal(text, "团队\n市场部\n\n业务员\n主页 · 邮件\nA\n  B");
  assert.ok(html.includes("<strong>团队</strong>"));
  assert.ok(html.includes('<a href="https://example.com/?a=1&amp;b=2">主页</a>'));
  assert.ok(html.includes('<a href="mailto:a@example.com">邮件</a>'));
  assert.ok(html.includes("<pre>A\n  B</pre>"));
  assert.equal(readMailSignature("<div>A</div><div><br></div><div>B</div>").text, "A\n\nB");
  assert.equal(readMailSignature("<table><tr><td>张三</td><td>主管</td></tr><tr><td>李四</td></tr></table>").text, "张三\t主管\n李四");
});

test("旧签名移除脚本、外部资源和危险链接，普通标签文字保留", () => {
  const original = '<script>bad()</script><style>body{color:red}</style><img src="https://example.com/pixel">' +
    '<iframe src="https://example.com/embed">跟踪</iframe><svg><text>隐藏</text></svg>' +
    '<b onclick="bad()" style="background:url(https://example.com)">张三</b><br>' +
    '<a href="jav&#x61;script:bad()">电话</a> <a href="data:text/html,x">地址</a> <a href="//bad.invalid">网站</a>';
  const { text, html } = readMailSignature(original);
  assert.equal(text, "张三\n电话 地址 网站");
  assert.equal(html, "<b>张三</b><br />电话 地址 网站");
});

test("空白和只有空标记的历史签名都不产生签名内容", () => {
  for (const input of ["", "\r\n \t\r", "\u00a0　"]) assert.equal(storeMailSignature(input), "");
  for (const stored of ["", "\n ", "<p>&nbsp;</p><br>", "<script>x</script>", '<img src="https://example.com">']) {
    assert.deepEqual(readMailSignature(stored), { text: "", html: "" });
  }
});
