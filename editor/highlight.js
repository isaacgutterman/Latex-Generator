function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function span(className, text) {
  return '<span class="' + className + '">' + escapeHtml(text) + "</span>";
}

function isEscaped(text, index) {
  let slashes = 0;
  for (let k = index - 1; k >= 0 && text[k] === "\\"; k -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

function takeUntil(text, start, closer) {
  const at = text.indexOf(closer, start);
  return at < 0 ? text.length : at + closer.length;
}

function highlightLatex(text) {
  let html = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "%" && !isEscaped(text, i)) {
      let j = text.indexOf("\n", i);
      if (j < 0) {
        j = text.length;
      }
      html += span("comment", text.slice(i, j));
      i = j;
      continue;
    }
    if (text.startsWith("\\[", i)) {
      const j = takeUntil(text, i + 2, "\\]");
      html += span("math-display", text.slice(i, j));
      i = j;
      continue;
    }
    if (text.startsWith("\\(", i)) {
      const j = takeUntil(text, i + 2, "\\)");
      html += span("math-inline", text.slice(i, j));
      i = j;
      continue;
    }
    if (text.startsWith("$$", i) && !isEscaped(text, i)) {
      const j = takeUntil(text, i + 2, "$$");
      html += span("math-inline", text.slice(i, j));
      i = j;
      continue;
    }
    if (text[i] === "$" && !isEscaped(text, i)) {
      let j = i + 1;
      while (j < text.length && text[j] !== "\n" && !(text[j] === "$" && !isEscaped(text, j))) {
        j += 1;
      }
      if (j < text.length && text[j] === "$") {
        j += 1;
      }
      html += span("math-inline", text.slice(i, j));
      i = j;
      continue;
    }
    if (text[i] === "\\") {
      let j = i + 1;
      if (j < text.length && /[a-zA-Z]/.test(text[j])) {
        while (j < text.length && /[a-zA-Z]/.test(text[j])) {
          j += 1;
        }
      } else if (j < text.length) {
        j += 1;
      }
      html += span("command", text.slice(i, j));
      i = j;
      continue;
    }
    if (text[i] === "{" || text[i] === "}") {
      html += span("brace", text[i]);
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < text.length && !isSpecial(text, j)) {
      j += 1;
    }
    html += escapeHtml(text.slice(i, j));
    i = j;
  }
  return html;
}

function isSpecial(text, index) {
  const ch = text[index];
  return ch === "%" || ch === "\\" || ch === "{" || ch === "}" || ch === "$";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { highlightLatex };
}
