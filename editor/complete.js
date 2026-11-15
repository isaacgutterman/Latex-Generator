const COMMANDS = [
  "alpha", "appendix", "approx", "author", "bar", "begin", "beta", "bigcap", "bigcup",
  "big", "Big", "bigg", "Bigg", "binom", "bmod", "boldsymbol", "caption", "cdot", "cdots",
  "centering", "chapter", "chi", "cite", "clearpage", "cos", "cosh", "cot", "coth", "date",
  "delta", "Delta", "dfrac", "documentclass", "dot", "ddot", "emph", "end", "epsilon",
  "eqref", "eta", "exp", "footnote", "frac", "gamma", "Gamma", "ge", "geq", "hat", "hfill",
  "hline", "href", "hspace", "includegraphics", "in", "include", "indent", "infty", "input",
  "int", "iota", "item", "kappa", "label", "lambda", "Lambda", "langle", "ldots", "left",
  "leq", "lim", "liminf", "limsup", "ln", "log", "maketitle", "mathbb", "mathbf", "mathcal",
  "mathit", "mathrm", "mathsf", "mathtt", "mbox", "mu", "nabla", "ne", "neq", "newcommand",
  "newline", "newpage", "noindent", "nu", "omega", "Omega", "operatorname", "overline",
  "pagebreak", "pageref", "paragraph", "part", "partial", "phi", "Phi", "pi", "Pi", "pm",
  "pmod", "prod", "psi", "Psi", "qquad", "quad", "rangle", "ref", "renewcommand", "rho",
  "right", "rightarrow", "section", "sigma", "Sigma", "sin", "sinh", "sqrt", "subparagraph",
  "subsection", "subsubsection", "subset", "subseteq", "sum", "supset", "tan", "tanh", "tau",
  "textbf", "textit", "text", "textrm", "textsf", "texttt", "thanks", "theta", "Theta",
  "tilde", "times", "title", "to", "tableofcontents", "underline", "usepackage", "upsilon",
  "Upsilon", "varepsilon", "varphi", "varpi", "varrho", "varsigma", "vartheta", "vec",
  "vfill", "vspace", "xi", "Xi", "zeta",
].sort();

function isEscaped(text, index) {
  let slashes = 0;
  for (let k = index - 1; k >= 0 && text[k] === "\\"; k -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

function isLetter(ch) {
  return !!ch && ch.toLowerCase() !== ch.toUpperCase();
}

function inComment(text, index) {
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  for (let i = lineStart; i < index; i += 1) {
    if (text[i] === "%" && !isEscaped(text, i)) {
      return true;
    }
  }
  return false;
}

function commandToken(text, cursor) {
  let nameStart = cursor;
  while (nameStart > 0 && isLetter(text[nameStart - 1])) {
    nameStart -= 1;
  }
  if (nameStart === 0 || text[nameStart - 1] !== "\\") {
    return null;
  }
  const slash = nameStart - 1;
  if (isEscaped(text, slash) || inComment(text, slash)) {
    return null;
  }
  let nameEnd = cursor;
  while (nameEnd < text.length && isLetter(text[nameEnd])) {
    nameEnd += 1;
  }
  const prefix = text.slice(nameStart, cursor);
  if (!prefix) {
    return null;
  }
  return { start: slash, end: nameEnd, prefix: prefix };
}

function suggestCommands(prefix) {
  if (!prefix) {
    return [];
  }
  const hits = [];
  for (let i = 0; i < COMMANDS.length; i += 1) {
    if (COMMANDS[i].startsWith(prefix)) {
      hits.push(COMMANDS[i]);
    }
  }
  return hits.slice(0, 12);
}

function applyCompletion(text, token, name) {
  const inserted = "\\" + name;
  return {
    text: text.slice(0, token.start) + inserted + text.slice(token.end),
    cursor: token.start + inserted.length,
  };
}

function pairEdit(text, start, end, inserted) {
  if (inserted.length !== 1 || start !== end) {
    return null;
  }
  const next = text[start] || "";
  if ((inserted === "$" || inserted === "}" || inserted === "]") && next === inserted) {
    return { text: text, cursor: start + 1 };
  }
  if (inserted === "\\" && next === "\\" && text[start + 1] === "]") {
    return { text: text, cursor: start + 1 };
  }
  if ((inserted === "$" || inserted === "{") && !isEscaped(text, start)) {
    const closer = inserted === "$" ? "$" : "}";
    return {
      text: text.slice(0, start) + inserted + closer + text.slice(end),
      cursor: start + 1,
    };
  }
  if (inserted === "[" && start > 0 && text[start - 1] === "\\" && !isEscaped(text, start - 1)) {
    return {
      text: text.slice(0, start) + "[\\]" + text.slice(end),
      cursor: start + 1,
    };
  }
  return null;
}

function pairDelete(text, start, end) {
  if (start !== end || start === 0) {
    return null;
  }
  const before = text[start - 1];
  const after = text[start];
  if ((before === "$" && after === "$") || (before === "{" && after === "}")) {
    return {
      text: text.slice(0, start - 1) + text.slice(start + 1),
      cursor: start - 1,
    };
  }
  if (
    before === "[" &&
    after === "\\" &&
    text[start + 1] === "]" &&
    start >= 2 &&
    text[start - 2] === "\\" &&
    !isEscaped(text, start - 2)
  ) {
    return {
      text: text.slice(0, start - 2) + text.slice(start + 2),
      cursor: start - 2,
    };
  }
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    commandToken,
    suggestCommands,
    applyCompletion,
    pairEdit,
    pairDelete,
  };
}
