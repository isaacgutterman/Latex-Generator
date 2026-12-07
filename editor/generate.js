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

const KNOWN_PACKAGES = {
  amsmath: 1, amssymb: 1, amsthm: 1, amsfonts: 1, amscd: 1, amsopn: 1,
  amsbsy: 1, amsxtra: 1, mathtools: 1, geometry: 1, graphicx: 1, hyperref: 1,
  booktabs: 1, tikz: 1, xcolor: 1, listings: 1, lmodern: 1, physics: 1,
  siunitx: 1, cancel: 1, mathrsfs: 1, setspace: 1, enumitem: 1, microtype: 1,
  inputenc: 1, fontenc: 1, babel: 1, natbib: 1, biblatex: 1, cleveref: 1,
  longtable: 1, caption: 1, subcaption: 1, ntheorem: 1, thmtools: 1,
  braket: 1, esint: 1, stmaryrd: 1, wasysym: 1, textcomp: 1, gensymb: 1,
  nicefrac: 1, upgreek: 1, "unicode-math": 1, fontspec: 1, xparse: 1,
};

const PACKAGE_WORDS = {
  a: 1, an: 1, and: 1, or: 1, the: 1, for: 1, use: 1, with: 1, these: 1,
  packages: 1, package: 1, needed: 1, need: 1, math: 1, paper: 1, you: 1,
  are: 1, this: 1, that: 1, from: 1, into: 1, your: 1, document: 1,
  following: 1, include: 1, add: 1, also: 1, using: 1, to: 1, of: 1, in: 1, on: 1,
  here: 1, will: 1, be: 1, is: 1, it: 1, they: 1, them: 1, should: 1,
  load: 1, loaded: 1, loading: 1, please: 1, below: 1, above: 1,
  required: 1, requires: 1, require: 1, such: 1, well: 1,
};

function isPackageName(name) {
  return /^[a-z][a-z0-9-]*$/.test(name) && name.length >= 3 && !PACKAGE_WORDS[name];
}

function packageCommand(line) {
  const match = String(line || "").trim().match(/^(?:\\+)?usepackage(\[[^\]]*\])?\{([^{}]+)\}\s*$/i);
  if (!match) {
    return "";
  }
  const names = match[2].split(",").map(function (part) { return part.trim(); }).filter(Boolean);
  if (!names.length || !names.every(isPackageName)) {
    return "";
  }
  return "\\usepackage" + (match[1] || "") + "{" + names.join(",") + "}";
}

function packageList(line) {
  const bullet = String(line || "").trim().replace(/^(?:[-*]|\d+[.)])\s*/, "").replace(/\.$/, "");
  if (!bullet) {
    return [];
  }
  const parts = bullet.split(/\s*,\s*|\s+(?:and|&)\s+/i).map(function (part) {
    return part.replace(/^(?:and|&)\s+/i, "").trim();
  }).filter(Boolean);
  if (!parts.length || !parts.every(isPackageName)) {
    return [];
  }
  return parts;
}

function prosePackages(body) {
  if (/\\/.test(body) || /\$/.test(body)) {
    return [];
  }
  const words = String(body || "").toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
  const found = [];
  for (let i = 0; i < words.length; i++) {
    if (KNOWN_PACKAGES[words[i]]) {
      found.push(words[i]);
    } else if (!PACKAGE_WORDS[words[i]]) {
      return [];
    }
  }
  return found;
}

function leftoverIsSkeleton(body) {
  const stripped = String(body || "")
    .replace(/\\documentclass(\[[^\]]*\])?\{[^{}]*\}/g, "")
    .replace(/\\begin\{document\}/g, "")
    .replace(/\\end\{document\}/g, "")
    .replace(/%[^\n]*/g, "")
    .trim();
  return stripped.length === 0;
}

function separatePackages(generated) {
  const lines = String(generated || "").replace(/\r\n/g, "\n").split("\n");
  const commands = [];
  const kept = [];
  const bare = [];
  lines.forEach(function (line) {
    const command = packageCommand(line);
    if (command) {
      commands.push(command);
      return;
    }
    const names = packageList(line);
    if (names.length) {
      bare.push.apply(bare, names);
      return;
    }
    kept.push(line);
  });
  bare.forEach(function (name) {
    commands.push("\\usepackage{" + name + "}");
  });
  let body = kept.join("\n").trim();
  const mentioned = prosePackages(body);
  if (mentioned.length) {
    mentioned.forEach(function (name) {
      commands.push("\\usepackage{" + name + "}");
    });
    body = "";
  }
  if (commands.length && leftoverIsSkeleton(body)) {
    body = "";
  }
  return { body: body, commands: commands };
}

function insertPackageLines(tex, commands) {
  const missing = [];
  const seen = {};
  commands.forEach(function (command) {
    const match = String(command || "").match(/^\\usepackage(\[[^\]]*\])?\{([^{}]+)\}$/);
    if (!match) {
      return;
    }
    const needed = match[2].split(",").map(function (part) { return part.trim(); }).filter(function (name) {
      return name && !seen[name] && !loadsPackage(tex, name);
    });
    needed.forEach(function (name) { seen[name] = 1; });
    if (needed.length) {
      missing.push("\\usepackage" + (match[1] || "") + "{" + needed.join(",") + "}");
    }
  });
  if (!missing.length) {
    return { text: tex, insertedAt: tex.length, insertedLength: 0 };
  }
  const line = missing.join("\n") + "\n";
  const at = tex.indexOf("\\begin{document}");
  const insertedAt = at < 0 ? 0 : at;
  return {
    text: tex.slice(0, insertedAt) + line + tex.slice(insertedAt),
    insertedAt: insertedAt,
    insertedLength: line.length,
  };
}

function landGeneration(text, start, end, generated) {
  const split = separatePackages(generated);
  const result = applyGeneration(text, start, end, split.body);
  const added = insertPackageLines(result.text, split.commands);
  let cursor = result.cursor;
  if (added.insertedLength && cursor >= added.insertedAt) {
    cursor += added.insertedLength;
  }
  const packaged = placePackages(added.text);
  if (packaged.insertedLength && cursor >= packaged.insertedAt) {
    cursor += packaged.insertedLength;
  }
  return { text: packaged.text, cursor: cursor };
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
        "If the instruction asks to add or include packages, return only \\usepackage{name} lines, one package per line, and no other text.",
        "Otherwise do not put \\usepackage lines or bare package names in the inserted text.",
        "Package lines belong in the preamble. They must not appear as words in the document.",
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
    separatePackages,
    landGeneration,
  };
}
