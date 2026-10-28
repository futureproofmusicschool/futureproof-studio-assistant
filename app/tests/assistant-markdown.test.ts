import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

function render(text: string) {
  return renderToStaticMarkup(createElement(Markdown, {
    remarkPlugins: [remarkGfm, remarkMath],
    rehypePlugins: [rehypeKatex],
    children: text,
  }));
}

test("renders the assistant's inline LaTeX instead of showing its source", () => {
  const html = render("**Bridge:** $\\text{Gm7}\\flat\\text{5} \\rightarrow \\text{D}\\flat\\text{7}$ / $\\text{C7}\\sharp\\text{9}$");
  assert.match(html, /class="katex"/);
  assert.match(html, /Gm7/);
  assert.match(html, /♭/);
  assert.match(html, /→/);
  assert.match(html, /D/);
  assert.match(html, /C7/);
  assert.match(html, /♯/);
});

test("leaves code examples untouched", () => {
  const html = render("Use `$\\rightarrow$` in source.\n\n```tex\n$\\rightarrow$\n```");
  assert.match(html, /<code>\$\\rightarrow\$<\/code>/);
  assert.match(html, /<pre><code class="language-tex">\$\\rightarrow\$/);
});
