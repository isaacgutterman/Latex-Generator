const QUOTE_MIN_SCORE = 0.2;
const { cleanLatex, ensurePackages } = require("./generate");
const STOP = {
  a: 1, an: 1, the: 1, of: 1, to: 1, and: 1, in: 1, on: 1, for: 1, that: 1,
  it: 1, with: 1, as: 1, at: 1, by: 1, from: 1, or: 1, be: 1, is: 1, are: 1,
  was: 1, were: 1, this: 1, these: 1, those: 1, than: 1, then: 1, so: 1, if: 1,
};

function maskComments(tex) {
  const chars = String(tex || "").split("");
  for (let i = 0; i < chars.length; i += 1) {
    if (chars[i] !== "%") {
      continue;
    }
    let slashes = 0;
    for (let j = i - 1; j >= 0 && tex[j] === "\\"; j -= 1) {
      slashes += 1;
    }
    if (slashes % 2 === 1) {
      continue;
    }
    while (i < chars.length && chars[i] !== "\n") {
      chars[i] = " ";
      i += 1;
    }
  }
  return chars.join("");
}

function lineBefore(tex, index) {
  const end = tex.lastIndexOf("\n", index - 1);
  const start = tex.lastIndexOf("\n", end - 1) + 1;
  return tex.slice(start, end < 0 ? index : end);
}

function lineAfter(tex, index) {
  const start = index + 1;
  const end = tex.indexOf("\n", start);
  return tex.slice(start, end < 0 ? tex.length : end);
}

function endsSentence(tex, index) {
  const mark = tex[index];
  if (mark === "!" || mark === "?") {
    return true;
  }
  if (mark !== ".") {
    return false;
  }
  const before = tex.slice(Math.max(0, index - 6), index + 1);
  if (/et al\.$/i.test(before) || /\b[A-Za-z]\.$/.test(before)) {
    return false;
  }
  return true;
}

function sentenceBounds(tex, citeStart, citeEnd) {
  let start = citeStart;
  while (start > 0 && citeStart - start < 700) {
    const prev = tex[start - 1];
    if (/[.!?]/.test(prev) && endsSentence(tex, start - 1)) {
      break;
    }
    if (prev === "\n") {
      const earlier = lineBefore(tex, start);
      if (!earlier.trim() || earlier.trim().charAt(0) === "\\" || /[.!?]$/.test(earlier.trim())) {
        break;
      }
    }
    start -= 1;
  }
  let end = citeEnd;
  while (end < tex.length && end - citeEnd < 700) {
    if (/[.!?]/.test(tex[end]) && endsSentence(tex, end)) {
      end += 1;
      break;
    }
    if (tex[end] === "\n") {
      const later = lineAfter(tex, end);
      if (!later.trim() || later.trim().charAt(0) === "\\") {
        break;
      }
    }
    end += 1;
  }
  return { start: start, end: end };
}

function claimText(sentence) {
  return sentence
    .replace(/\\(?:cite|citep|citet|citeauthor|citeyear|parencite|textcite)(?:\[[^\]]*\])*\{[^}]+\}/g, "")
    .replace(/\([^()]{0,240}\)/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/\s+([.!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function findCitations(tex) {
  const source = String(tex || "");
  const masked = maskComments(source);
  const begin = source.indexOf("\\begin{document}");
  const body = begin < 0 ? 0 : begin + "\\begin{document}".length;
  const cites = [];
  const pattern = /\\(?:cite|citep|citet|citeauthor|citeyear|parencite|textcite)(?:\[[^\]]*\])*\{([^}]+)\}/g;
  pattern.lastIndex = body;
  let match;
  while ((match = pattern.exec(masked))) {
    if (!match[1].trim()) {
      continue;
    }
    const bounds = sentenceBounds(source, match.index, match.index + match[0].length);
    const sentence = source.slice(bounds.start, bounds.end).replace(/\s+/g, " ").trim();
    match[1].split(",").forEach(function (part) {
      const key = part.trim();
      if (!key) {
        return;
      }
      cites.push({
        sentence: sentence,
        claim: claimText(sentence),
        key: key,
        start: bounds.start,
        end: bounds.end,
      });
    });
  }
  const covered = cites.map(function (cite) {
    return { start: cite.start, end: cite.end };
  });
  function alreadyCovered(index) {
    return covered.some(function (span) {
      return index >= span.start && index < span.end;
    });
  }
  function citeWord(name) {
    const last = name.replace(/\s+et\s+al\.?$/i, "").replace(/\s+and\s+.+$/i, "").trim();
    return (last.split(/\s+/).pop() || "").replace(/[^A-Za-z0-9]/g, "");
  }
  function pushParen(index, length, name, yearText) {
    if (alreadyCovered(index)) {
      return;
    }
    const years = String(yearText || "").match(/\d{4}[a-z]?/g) || [];
    const word = citeWord(name);
    if (!word || !years.length) {
      return;
    }
    const bounds = sentenceBounds(source, index, index + length);
    const sentence = source.slice(bounds.start, bounds.end).replace(/\s+/g, " ").trim();
    years.forEach(function (year) {
      cites.push({
        sentence: sentence,
        claim: claimText(sentence),
        key: word + year,
        start: bounds.start,
        end: bounds.end,
      });
    });
    covered.push({ start: index, end: index + length });
  }
  function addGroup(index, length, raw) {
    if (alreadyCovered(index)) {
      return;
    }
    const keys = [];
    String(raw || "").split(/\s*;\s*/).forEach(function (part) {
      const piece = part.match(/^([A-Z][A-Za-z'’\-]+(?:\s+(?:et\s+al\.?|and\s+[A-Z][A-Za-z'’\-]+))*)\s*,?\s*((?:\d{4}[a-z]?)(?:\s*,\s*\d{4}[a-z]?)*)$/);
      if (!piece) {
        return;
      }
      const word = citeWord(piece[1]);
      (piece[2].match(/\d{4}[a-z]?/g) || []).forEach(function (year) {
        if (word) {
          keys.push(word + year);
        }
      });
    });
    if (!keys.length) {
      return;
    }
    const bounds = sentenceBounds(source, index, index + length);
    const sentence = source.slice(bounds.start, bounds.end).replace(/\s+/g, " ").trim();
    keys.forEach(function (key) {
      cites.push({
        sentence: sentence,
        claim: claimText(sentence),
        key: key,
        start: bounds.start,
        end: bounds.end,
      });
    });
    covered.push({ start: index, end: index + length });
  }
  const parenthetical = /\(([^()]{1,500})\)/g;
  parenthetical.lastIndex = body;
  while ((match = parenthetical.exec(masked))) {
    addGroup(match.index, match[0].length, match[1]);
  }
  const narrative = /\b([A-Z][A-Za-z'’\-]+)\s+\(((?:\d{4}[a-z]?)(?:\s*;\s*\d{4}[a-z]?)*)\)/g;
  narrative.lastIndex = body;
  while ((match = narrative.exec(masked))) {
    pushParen(match.index, match[0].length, match[1], match[2]);
  }
  return cites;
}

function tokens(text) {
  const words = String(text || "").toLowerCase().match(/[a-z0-9]+(?:\.[0-9]+)?/g) || [];
  return words.filter(function (word) {
    return !STOP[word] && (word.length > 1 || /[0-9]/.test(word));
  });
}

function termFreq(list) {
  const freq = {};
  list.forEach(function (word) {
    freq[word] = (freq[word] || 0) + 1;
  });
  return freq;
}

function cosine(leftWords, rightWords) {
  const left = termFreq(leftWords);
  const right = termFreq(rightWords);
  let dot = 0;
  let leftSize = 0;
  let rightSize = 0;
  Object.keys(left).forEach(function (word) {
    leftSize += left[word] * left[word];
  });
  Object.keys(right).forEach(function (word) {
    rightSize += right[word] * right[word];
    if (left[word]) {
      dot += left[word] * right[word];
    }
  });
  if (!leftSize || !rightSize) {
    return 0;
  }
  return dot / Math.sqrt(leftSize * rightSize);
}

function chunkDocument(text) {
  const pages = String(text || "").split("\f");
  const chunks = [];
  pages.forEach(function (page, index) {
    page.split(/\n\s*\n/).forEach(function (paragraph) {
      const body = paragraph.trim();
      if (body) {
        chunks.push({ text: body, page: index + 1 });
      }
    });
  });
  return chunks;
}

function sentencesOf(text) {
  const reflowed = String(text || "")
    .replace(/[^\S\n\f]+/g, " ")
    .replace(/([^\n.!?])\n(?!\n)/g, "$1 ")
    .replace(/\s*\n+\s*/g, " ");
  const found = reflowed.match(/[^.!?]+[.!?]?/g) || [];
  return found.map(function (part) {
    return part.trim();
  }).filter(Boolean);
}

function bestSpan(claim, chunk) {
  const all = sentencesOf(chunk);
  const options = all.filter(function (sentence) {
    return tokens(sentence).length >= 5;
  });
  if (!options.length) {
    return (all[0] || chunk).trim();
  }
  let best = options[0];
  let bestScore = -1;
  const claimTokens = tokens(claim);
  options.forEach(function (sentence) {
    const score = cosine(claimTokens, tokens(sentence));
    if (score > bestScore) {
      bestScore = score;
      best = sentence;
    }
  });
  return best;
}

function rankChunks(claim, chunks) {
  const claimTokens = tokens(claim);
  return chunks.map(function (chunk) {
    return {
      text: chunk.text,
      page: chunk.page,
      score: cosine(claimTokens, tokens(chunk.text)),
    };
  }).sort(function (a, b) {
    return b.score - a.score;
  });
}

function rateOf(text) {
  const lower = String(text || "").toLowerCase();
  if (/\b(every time|always|all of the time)\b/.test(lower)) {
    return 100;
  }
  if (/\b(never|none of the time)\b/.test(lower)) {
    return 0;
  }
  const match = lower.match(/\b(\d+(?:\.\d+)?)\s*(?:percent|%)/);
  return match ? Number(match[1]) : null;
}

function contradicts(sentence, quote) {
  const pairs = [["open", "closed"], ["increase", "decrease"], ["higher", "lower"], ["more", "fewer"], ["true", "false"]];
  const left = sentence.toLowerCase();
  const right = quote.toLowerCase();
  return pairs.some(function (pair) {
    const first = new RegExp("\\b" + pair[0] + "\\b");
    const second = new RegExp("\\b" + pair[1] + "\\b");
    return (first.test(left) && second.test(right)) || (second.test(left) && first.test(right));
  });
}

function rateLabel(rate) {
  if (rate === 100) {
    return "every time";
  }
  if (rate === 0) {
    return "never";
  }
  return rate + " percent";
}

function localVerdict(sentence, quote) {
  const left = rateOf(sentence);
  const right = rateOf(quote);
  if (left != null && right != null && left !== right) {
    return {
      verdict: "unsupported",
      reason: "The source says " + rateLabel(right) + ", and the sentence says " + rateLabel(left) + ".",
    };
  }
  if (contradicts(sentence, quote)) {
    return { verdict: "unsupported", reason: "The quote says the opposite of the sentence." };
  }
  if (left != null && right != null) {
    return { verdict: "supported", reason: "The quote gives the same rate as the sentence." };
  }
  const claimTokens = tokens(sentence);
  if (!claimTokens.length) {
    return null;
  }
  const quoteTokens = {};
  tokens(quote).forEach(function (word) {
    quoteTokens[word] = 1;
  });
  const hits = claimTokens.filter(function (word) {
    return quoteTokens[word];
  }).length;
  if (hits / claimTokens.length >= 0.75) {
    return { verdict: "supported", reason: "The quote repeats the claim." };
  }
  return null;
}

function judgeMessages(sentence, quote) {
  return [
    {
      role: "system",
      content: [
        "You judge whether a quoted passage supports a sentence.",
        "The quote is copied from the source. Do not change it and do not add facts that are not in it.",
        "Reply with one label, unsupported or supported or unsure, then a short reason.",
        "Use unsupported when the quote contradicts the sentence, including when a rate or count differs.",
        "Use unsure when the quote does not mention the claim.",
      ].join(" "),
    },
    {
      role: "user",
      content: "Sentence:\n" + sentence + "\n\nQuote:\n" + quote,
    },
  ];
}

function parseVerdict(text) {
  const match = String(text || "").match(/\b(unsupported|supported|unsure)\b/i);
  if (!match) {
    return null;
  }
  const reason = String(text || "").replace(match[0], "").replace(/^[\s,.:\-]+/, "").trim();
  return {
    verdict: match[1].toLowerCase(),
    reason: reason || "Checked against the quoted lines.",
  };
}

function documentText(entry) {
  if (!entry) {
    return "";
  }
  if (typeof entry === "string") {
    return entry;
  }
  return entry.text || "";
}

function bestPassage(claim, books, preferredKey) {
  const keys = Object.keys(books || {});
  let winner = null;
  keys.forEach(function (key) {
    const ranked = rankChunks(claim, chunkDocument(documentText(books[key])));
    const top = ranked[0];
    if (!top) {
      return;
    }
    const exact = key === preferredKey && top.score >= QUOTE_MIN_SCORE;
    if (!winner || exact || top.score > winner.score) {
      winner = {
        key: key,
        score: top.score,
        page: top.page,
        text: top.text,
        exact: exact,
      };
    }
  });
  if (winner && winner.exact) {
    return winner;
  }
  if (preferredKey && books[preferredKey]) {
    const ranked = rankChunks(claim, chunkDocument(documentText(books[preferredKey])));
    if (ranked[0] && ranked[0].score >= QUOTE_MIN_SCORE) {
      return {
        key: preferredKey,
        score: ranked[0].score,
        page: ranked[0].page,
        text: ranked[0].text,
      };
    }
  }
  return winner;
}

const GENERIC_NAME = {
  test: 1, paper: 1, pdf: 1, study: 1, article: 1, final: 1, draft: 1,
  source: 1, file: 1, document: 1, copy: 1,
};

function sourceKeyFor(books, citeKey) {
  const names = Object.keys(books || {});
  const wanted = String(citeKey || "").toLowerCase();
  for (let i = 0; i < names.length; i += 1) {
    if (names[i].toLowerCase() === wanted) {
      return names[i];
    }
  }
  return "";
}

function titleTokens(text) {
  const parts = String(text || "").replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/);
  const tokens = [];
  parts.forEach(function (raw) {
    const word = raw.toLowerCase();
    if (!word || STOP[word] || GENERIC_NAME[word]) {
      return;
    }
    if (word.length >= 4 || (raw.length >= 3 && raw === raw.toUpperCase() && /[A-Z]/.test(raw))) {
      tokens.push(word);
    }
  });
  return tokens;
}

function sourceTitle(key, entry) {
  const label = entry && typeof entry === "object" ? (entry.label || "") : "";
  return key + " " + label;
}

function titleOverlap(cite, key, entry) {
  const tokens = titleTokens(sourceTitle(key, entry));
  if (!tokens.length) {
    return 0;
  }
  const hay = (cite.key + " " + cite.sentence + " " + cite.claim).toLowerCase();
  const hits = tokens.filter(function (word) {
    return hay.indexOf(word) !== -1;
  });
  if (!hits.length) {
    return 0;
  }
  return hits.length / tokens.length;
}

function hasWord(text, word) {
  const safe = String(word || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!safe) {
    return false;
  }
  return new RegExp("\\b" + safe + "\\b", "i").test(text);
}

function authorYearScore(cite, entry) {
  const key = String(cite.key || "");
  const year = (key.match(/(\d{4})[a-z]?$/) || [])[1];
  const author = key.replace(/\d{4}[a-z]?$/, "");
  if (!year || author.length < 3) {
    return 0;
  }
  const text = documentText(entry);
  const pattern = new RegExp("\\b" + author.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi");
  let found = pattern.exec(text);
  while (found) {
    const windowText = text.slice(Math.max(0, found.index - 120), found.index + author.length + 600);
    if (hasWord(windowText, year)) {
      return 1.5;
    }
    found = pattern.exec(text);
  }
  return 0;
}

function referenceIndex(tex) {
  const refs = [];
  String(tex || "").split(/\n/).forEach(function (line) {
    const match = line.match(/^([A-Z][A-Za-z'’\-]+),\s+[A-Z].{0,260}\((\d{4}[a-z]?)\)\.\s+(.+?)\./);
    if (!match) {
      return;
    }
    refs.push({
      author: match[1].toLowerCase(),
      year: match[2].replace(/[a-z]$/i, ""),
      title: match[3],
    });
  });
  return refs;
}

function openingTitle(entry) {
  const line = documentText(entry).split(/[\n\f]/).map(function (row) {
    return row.trim();
  }).filter(Boolean)[0] || "";
  return line.slice(0, 200);
}

function sharedTitle(left, right) {
  const tokens = titleTokens(left);
  if (tokens.length < 3) {
    return 0;
  }
  const hay = String(right || "").toLowerCase();
  const hits = tokens.filter(function (word) {
    return hay.indexOf(word) !== -1;
  });
  if (hits.length < 3) {
    return 0;
  }
  return hits.length / tokens.length;
}

function sourceForCitation(cite, books, refs) {
  const exact = sourceKeyFor(books, cite.key);
  if (exact) {
    return exact;
  }
  const year = (String(cite.key).match(/(\d{4})/) || [])[1] || "";
  const author = String(cite.key).replace(/\d{4}[a-z]?$/, "").toLowerCase();
  const ref = (refs || []).find(function (item) {
    return item.author === author && item.year === year;
  });
  let best = "";
  let bestScore = 0;
  Object.keys(books || {}).forEach(function (key) {
    const titled = titleOverlap(cite, key, books[key]);
    let score = titled > 0 ? 1 + titled : 0;
    if (ref) {
      const paper = sharedTitle(openingTitle(books[key]), ref.title);
      if (paper >= 0.6) {
        score = Math.max(score, 2 + paper);
      }
    }
    score = Math.max(score, authorYearScore(cite, books[key]));
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  });
  return best;
}

async function checkCitations(tex, library, judge, onEvent) {
  const books = library || {};
  const fileNames = Object.keys(books);
  const results = [];
  const cites = findCitations(tex);
  const refs = referenceIndex(tex);
  const chosen = cites.map(function (cite) {
    return { cite: cite, source: sourceForCitation(cite, books, refs) };
  });
  const relevant = chosen.filter(function (item) {
    return item.source;
  });
  async function emit(event) {
    if (typeof onEvent === "function") {
      await onEvent(event);
    }
  }
  await emit({
    phase: "start",
    total: relevant.length,
    cited: cites.length,
    skipped: cites.length - relevant.length,
    files: fileNames,
  });
  for (let i = 0; i < relevant.length; i += 1) {
    const cite = relevant[i].cite;
    const matched = relevant[i].source;
    const shelf = {};
    shelf[matched] = books[matched];
    await emit({ phase: "checking", index: i, total: relevant.length, cite: cite, files: [matched] });
    const found = bestPassage(cite.claim, shelf, matched);
    let result;
    if (!fileNames.length) {
      result = {
        sentence: cite.sentence,
        claim: cite.claim,
        key: cite.key,
        start: cite.start,
        end: cite.end,
        verdict: "missing",
        quote: "",
        page: null,
        score: 0,
        source: "",
        reason: "Add a source whose name is this cite key.",
      };
    } else if (!found || found.score < QUOTE_MIN_SCORE) {
      result = {
        sentence: cite.sentence,
        claim: cite.claim,
        key: cite.key,
        start: cite.start,
        end: cite.end,
        verdict: "unsure",
        quote: "",
        page: found ? found.page : null,
        score: found ? found.score : 0,
        source: found ? found.key : "",
        reason: "No passage in " + matched + " is close enough to quote.",
      };
    } else {
      const quote = bestSpan(cite.claim, found.text);
      let judged = localVerdict(cite.claim, quote);
      if (!judged && typeof judge === "function") {
        judged = await judge(cite.claim, quote);
      }
      if (!judged) {
        judged = {
          verdict: "unsure",
          reason: "The passage is related, but the check cannot tell whether it supports the sentence.",
        };
      }
      if (found.key.toLowerCase() !== String(cite.key).toLowerCase() && judged.reason === "The quote repeats the claim.") {
        judged = {
          verdict: "unsure",
          reason: "No file is named " + cite.key + ". " + found.key + " only repeats this sentence, so it is not a separate source.",
        };
      }
      result = {
        sentence: cite.sentence,
        claim: cite.claim,
        key: cite.key,
        start: cite.start,
        end: cite.end,
        verdict: judged.verdict,
        quote: quote,
        page: found.page,
        score: found.score,
        source: found.key,
        reason: "From " + found.key + ". " + judged.reason,
      };
    }
    results.push(result);
    await emit({ phase: "result", index: i, total: relevant.length, result: result });
  }
  return results;
}

function pdfStrings(content) {
  const parts = [];
  const pattern = /\((?:\\.|[^\\)])*\)\s*Tj|\[(?:.|\n)*?\]\s*TJ/g;
  let match;
  while ((match = pattern.exec(content))) {
    const piece = match[0];
    const strings = piece.match(/\((?:\\.|[^\\)])*\)/g) || [];
    strings.forEach(function (value) {
      parts.push(value.slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\\(/g, "(")
        .replace(/\\\)/g, ")")
        .replace(/\\\\/g, "\\"));
    });
  }
  return parts.join(" ").replace(/[ \t]+/g, " ").trim();
}

function inflateStream(dict, data) {
  if (!/FlateDecode/.test(dict)) {
    return data;
  }
  const zlib = require("zlib");
  const buffer = Buffer.from(data, "latin1");
  try {
    return zlib.inflateSync(buffer).toString("latin1");
  } catch (err) {
    return zlib.inflateRawSync(buffer).toString("latin1");
  }
}

function cleanExtracted(text) {
  return String(text || "")
    .replace(/\u00ad/g, "")
    .replace(/[\u00a0\u2000-\u200b\ufeff]/g, " ")
    .replace(/[^\S\n\f]+/g, " ")
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function letterCount(text) {
  const letters = String(text || "").match(/[A-Za-z]/g);
  return letters ? letters.length : 0;
}

function extractWithPython(buffer) {
  const fs = require("fs");
  const os = require("os");
  const path = require("path");
  const { spawnSync } = require("child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-tex-"));
  const file = path.join(dir, "input.pdf");
  try {
    fs.writeFileSync(file, Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer), "latin1"));
    const result = spawnSync("python", [path.join(__dirname, "pdftotext.py"), file], {
      windowsHide: true,
      maxBuffer: 20000000,
    });
    if (result.status !== 0 || !result.stdout) {
      return "";
    }
    return Buffer.from(result.stdout).toString("utf8");
  } catch (err) {
    return "";
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function extractPdfTextBasic(buffer) {
  const raw = Buffer.isBuffer(buffer) ? buffer.toString("latin1") : String(buffer);
  const objects = {};
  const objectPattern = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  let match;
  while ((match = objectPattern.exec(raw))) {
    objects[match[1]] = match[2];
  }
  function textFromObject(body) {
    if (!body) {
      return "";
    }
    const streams = [];
    const streamPattern = /stream\r?\n([\s\S]*?)endstream/g;
    let stream;
    while ((stream = streamPattern.exec(body))) {
      const dict = body.slice(Math.max(0, stream.index - 200), stream.index);
      streams.push(pdfStrings(inflateStream(dict, stream[1].replace(/\r?\n$/, ""))));
    }
    const contents = body.match(/\/Contents\s*\[([^\]]+)\]/);
    const ids = contents
      ? (contents[1].match(/\d+\s+\d+\s+R/g) || []).map(function (ref) { return ref.split(/\s/)[0]; })
      : ((body.match(/\/Contents\s+(\d+)\s+\d+\s+R/) || []).slice(1));
    if (ids.length) {
      return ids.map(function (id) {
        return textFromObject(objects[id]);
      }).filter(Boolean).join(" ");
    }
    return streams.filter(Boolean).join(" ");
  }
  const pages = Object.keys(objects).filter(function (id) {
    return /\/Type\s*\/Page\b/.test(objects[id]);
  }).sort(function (a, b) {
    return raw.indexOf("\n" + a + " ") - raw.indexOf("\n" + b + " ");
  });
  if (!pages.length) {
    return textFromObject(raw);
  }
  return pages.map(function (id) {
    return textFromObject(objects[id]);
  }).join("\f");
}

function extractPdfText(buffer) {
  const decoded = cleanExtracted(extractWithPython(buffer));
  const basic = cleanExtracted(extractPdfTextBasic(buffer));
  if (letterCount(decoded) >= letterCount(basic) && decoded) {
    return decoded;
  }
  return basic || decoded;
}

function escapeLatex(text) {
  return String(text || "")
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function pageToLatex(page) {
  const blocks = [];
  let paragraph = [];
  function flush() {
    const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
    paragraph = [];
    if (text) {
      blocks.push(escapeLatex(text));
    }
  }
  page.split(/\n/).forEach(function (raw) {
    const line = raw.trim();
    if (!line) {
      flush();
      return;
    }
    const words = line.split(/\s+/);
    const heading = line.length <= 90
      && words.length <= 14
      && words.length >= 1
      && !/[.!?:,;]$/.test(line)
      && !/^\d+$/.test(line)
      && (words.length > 1 || line.length > 3)
      && /^[A-Z0-9]/.test(line)
      && paragraph.length === 0;
    if (heading) {
      flush();
      blocks.push("\\section*{" + escapeLatex(line) + "}");
      return;
    }
    paragraph.push(line);
  });
  flush();
  return blocks.join("\n\n");
}

function draftLatex(text) {
  const pages = String(text || "").split("\f").map(function (page) {
    return page.trim();
  }).filter(Boolean);
  const body = (pages.length ? pages : [""]).map(pageToLatex).filter(Boolean).join("\n\n\\newpage\n\n");
  return "\\documentclass{article}\n\\begin{document}\n" + body + "\n\\end{document}\n";
}

function importMessages(text, index) {
  return [
    {
      role: "system",
      content: [
        "You convert text extracted from a PDF into one LaTeX article.",
        "Return only the LaTeX, including \\documentclass{article} and \\begin{document}.",
        "Transcribe the extracted words. Join wrapped lines into paragraphs.",
        "Use a section heading only when the PDF text is itself a heading.",
        "Do not summarize, describe, or comment on the document.",
        "Do not mention symbols, encoding, or missing text.",
        "Do not invent citations, sentences, or facts.",
        "Do not wrap the answer in markdown.",
        index ? "This excerpt continues the same article. Do not repeat the title or earlier pages." : "",
      ].filter(Boolean).join(" "),
    },
    {
      role: "user",
      content: String(text || ""),
    },
  ];
}

function latexBody(latex) {
  const start = latex.search(/\\begin\{document\}/);
  const end = latex.lastIndexOf("\\end{document}");
  if (start < 0) {
    return String(latex || "").trim();
  }
  return latex.slice(start + "\\begin{document}".length, end < 0 ? latex.length : end).trim();
}

function mergeLatex(docs) {
  const first = docs[0] || "";
  const preambleAt = first.search(/\\begin\{document\}/);
  const preamble = preambleAt < 0 ? "\\documentclass{article}\n" : first.slice(0, preambleAt);
  const body = docs.map(latexBody).filter(Boolean).join("\n\n");
  return preamble + "\\begin{document}\n" + body + "\n\\end{document}\n";
}

function textChunks(text) {
  const pages = String(text || "").split("\f");
  const chunks = [];
  let current = "";
  pages.forEach(function (page) {
    const next = current ? current + "\n\f\n" + page : page;
    if (current && next.length > 7000) {
      chunks.push(current);
      current = page;
      return;
    }
    current = next;
  });
  if (current.trim()) {
    chunks.push(current);
  }
  return chunks;
}

async function texFromPdf(buffer, complete) {
  const extracted = extractPdfText(buffer).trim();
  if (!extracted) {
    const error = new Error("No text could be read from that PDF.");
    error.status = 422;
    throw error;
  }
  if (typeof complete !== "function") {
    return draftLatex(extracted);
  }
  const chunks = textChunks(extracted);
  const docs = [];
  for (let i = 0; i < chunks.length; i += 1) {
    try {
      let latex = cleanLatex(await complete(importMessages(chunks[i], i)));
      if (!/\\begin\{document\}/.test(latex)) {
        latex = draftLatex(chunks[i]);
      } else if (!/\\documentclass/.test(latex)) {
        latex = "\\documentclass{article}\n" + latex;
      }
      docs.push(latex);
    } catch (err) {
      docs.push(draftLatex(chunks[i]));
    }
  }
  return ensurePackages(mergeLatex(docs));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    QUOTE_MIN_SCORE,
    findCitations,
    chunkDocument,
    rankChunks,
    localVerdict,
    judgeMessages,
    parseVerdict,
    checkCitations,
    extractPdfText,
    draftLatex,
    importMessages,
    texFromPdf,
  };
}
