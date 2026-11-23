function clip(text, limit, fromEnd) {
  const value = String(text || "");
  if (value.length <= limit) {
    return value;
  }
  return fromEnd ? value.slice(value.length - limit) : value.slice(0, limit);
}

function cleanLatex(text) {
  let out = String(text || "").replace(/^\uFEFF/, "").replace(/^\s+/, "");
  if (out.startsWith("```")) {
    out = out.replace(/^```(?:latex|tex)?[^\n]*\n?/, "");
    out = out.replace(/\n?```\s*$/, "");
  }
  return out.trim();
}

function previewLatex(text) {
  const trimmed = String(text || "").replace(/^\uFEFF/, "").replace(/^\s+/, "");
  if (trimmed.startsWith("```") && trimmed.indexOf("\n") < 0) {
    return "";
  }
  return cleanLatex(text);
}

function applyGeneration(text, start, end, generated) {
  return {
    text: text.slice(0, start) + generated + text.slice(end),
    cursor: start + generated.length,
  };
}

const PACKAGE_RULES = [
  { name: "lmodern", pattern: /(?<!\\)\$|\\\[|\\\(|\\begin\{(?:equation\*?|align\*?|gather\*?|multline\*?|flalign\*?|split|cases)\}/ },
  { name: "amsmath", pattern: /\\begin\{(?:align\*?|gather\*?|multline\*?|flalign\*?|split|cases|subequations|equation\*)\}|\\(?:dfrac|tfrac|operatorname|tag|text)(?![A-Za-z])/ },
  { name: "amsthm", pattern: /\\begin\{(?:proof|theorem|lemma|corollary|proposition|definition|remark|example|conjecture|claim)\}/ },
  { name: "amssymb", pattern: /\\(?:mathbb|mathfrak|therefore|because|blacksquare|leqslant|geqslant)(?![A-Za-z])/ },
  { name: "graphicx", pattern: /\\includegraphics(?![A-Za-z])/ },
  { name: "hyperref", pattern: /\\(?:href|url)(?![A-Za-z])/ },
  { name: "booktabs", pattern: /\\(?:toprule|midrule|bottomrule|cmidrule)(?![A-Za-z])/ },
  { name: "tikz", pattern: /\\begin\{tikzpicture\}|\\tikz(?![A-Za-z])/ },
  { name: "xcolor", pattern: /\\(?:textcolor|colorbox)(?![A-Za-z])/ },
  { name: "listings", pattern: /\\begin\{lstlisting\}|\\lstset(?![A-Za-z])/ },
];

function loadsPackage(tex, name) {
  if (name === "lmodern" && /\\usepackage(\[[^\]]*\])?\{[^}\n]*\b(?:lmodern|unicode-math|mathptmx|newtxmath|newpxmath|mathpazo|fourier|libertinus|kpfonts)\b/.test(tex)) {
    return true;
  }
  return new RegExp("\\\\usepackage(\\[[^\\]]*\\])?\\{[^}\\n]*\\b" + name + "\\b[^}\\n]*\\}").test(tex);
}

function placePackages(tex) {
  const missing = PACKAGE_RULES.filter(function (rule) {
    return rule.pattern.test(tex) && !loadsPackage(tex, rule.name);
  });
  if (missing.length === 0) {
    return { text: tex, insertedAt: tex.length, insertedLength: 0 };
  }
  const line = missing.map(function (rule) {
    return "\\usepackage{" + rule.name + "}";
  }).join("\n") + "\n";
  const at = tex.indexOf("\\begin{document}");
  const insertedAt = at < 0 ? 0 : at;
  return {
    text: tex.slice(0, insertedAt) + line + tex.slice(insertedAt),
    insertedAt: insertedAt,
    insertedLength: line.length,
  };
}

function ensurePackages(tex) {
  return placePackages(tex).text;
}

function generationMessages(prompt, before, after, selected, mode) {
  const instruction = String(prompt || "").trim();
  const prior = clip(before, 12000, true);
  const following = clip(after, 12000, false);
  const selection = clip(selected, 12000, false);
  if (mode === "sentence") {
    return [
      {
        role: "system",
        content: [
          "You complete one sentence in a LaTeX document.",
          "Return only the text to insert at the cursor.",
          "Do not repeat text that is already written.",
          "Write at most one sentence, then stop.",
          "If the cursor is finishing a calculation, compute the result and return only that value in LaTeX.",
          "Simplify the algebra. Do not describe the steps.",
          "If the cursor is inside math, do not add surrounding dollar signs.",
          "Do not add a preamble, a package line, markdown, or an explanation.",
          "Context is grouped by recency. Higher weights are closer to the cursor and matter more.",
        ].join(" "),
      },
      {
        role: "user",
        content: [
          "Instruction:",
          instruction,
          "",
          "Weighted context, oldest first:",
          prior || "(none)",
          "",
          "Text immediately after the cursor:",
          following || "(end of line)",
        ].join("\n"),
      },
    ];
  }
  return [
    {
      role: "system",
      content: [
        "You write LaTeX for an in-place editor.",
        "Return only the LaTeX to insert at the cursor, or the LaTeX that replaces the selection.",
        "Write as much LaTeX as the instruction needs, then stop.",
        "Do not repeat the text before or after the cursor.",
        "Do not wrap the answer in markdown fences or add an explanation.",
        "Match the surrounding document.",
        "Do not add a document preamble unless the instruction asks for a whole document.",
        "Do not add \\usepackage lines in the inserted text.",
        "Use proof, theorem, align, and other standard environments when they fit the instruction.",
      ].join(" "),
    },
    {
      role: "user",
      content: [
        "Instruction:",
        instruction,
        "",
        selection
          ? "Selected text to replace:\n" + selection
          : "Selected text to replace:\n(nothing is selected; insert at the cursor)",
        "",
        "Text before the cursor:",
        prior || "(start of file)",
        "",
        "Text after the cursor:",
        following || "(end of file)",
      ].join("\n"),
    },
  ];
}

function prepareGeneration(payload, apiKey) {
  const prompt = payload && String(payload.prompt || "").trim();
  if (!prompt) {
    return { status: 400, error: "Type a prompt first." };
  }
  if (!apiKey) {
    return { status: 503, error: "Set OPENAI_API_KEY in a .env file in the project folder and restart the editor." };
  }
  const mode = payload.mode === "sentence" ? "sentence" : "edit";
  return {
    status: 200,
    maxTokens: mode === "sentence" ? 80 : 4000,
    messages: generationMessages(prompt, payload.before, payload.after, payload.selected, mode),
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    cleanLatex,
    previewLatex,
    applyGeneration,
    generationMessages,
    prepareGeneration,
    placePackages,
    ensurePackages,
  };
}
