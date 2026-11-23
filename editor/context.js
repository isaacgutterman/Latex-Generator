const CONTEXT_MIN_WORDS = 6;
const CONTEXT_MIN_SCORE = 8;

function wordCount(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

function lineSpans(text) {
  const spans = [];
  let start = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === "\n") {
      spans.push({ start: start, end: i });
      start = i + 1;
    }
  }
  return spans;
}

function spanAt(spans, cursor) {
  for (let i = 0; i < spans.length; i += 1) {
    if (cursor <= spans[i].end) {
      return i;
    }
  }
  return spans.length - 1;
}

function keepWords(text, limit) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length <= limit) {
    return words.join(" ");
  }
  return words.slice(words.length - limit).join(" ");
}

function lineAdjust(lineBefore, rest) {
  if (/=\s*$/.test(lineBefore) && /^\$\s*$/.test(rest)) {
    return 0;
  }
  if (/^\s*$/.test(rest) && /=\s*\$\s*$/.test(lineBefore)) {
    const closer = lineBefore.match(/\$\s*$/);
    return closer ? closer[0].length : 0;
  }
  return 0;
}

function predictContext(text, cursor) {
  const spans = lineSpans(text);
  const currentIndex = spanAt(spans, cursor);
  let rank = 0;
  const ranks = spans.map(function (span) {
    if (!text.slice(span.start, span.end).trim()) {
      return -1;
    }
    const current = rank;
    rank += 1;
    return current;
  });
  const currentRank = ranks[currentIndex];
  const chunks = spans.map(function (span, index) {
    const distance = currentRank < 0 || ranks[index] < 0 ? 99 : Math.abs(ranks[index] - currentRank);
    const weight = 1 / (1 + distance);
    const body = text.slice(span.start, index === currentIndex ? cursor : span.end);
    const words = wordCount(body);
    return {
      index: index,
      distance: distance,
      weight: weight,
      words: words,
      score: ranks[index] < 0 || ranks[index] > currentRank ? 0 : weight * words,
      text: body,
    };
  });
  const current = chunks[currentIndex];
  const prior = chunks.filter(function (chunk) {
    return ranks[chunk.index] >= 0 && ranks[chunk.index] <= currentRank;
  });
  const score = prior.reduce(function (sum, chunk) {
    return sum + chunk.score;
  }, 0);
  const begin = text.indexOf("\\begin{document}");
  const lineStart = spans[currentIndex].start;
  const lineEnd = spans[currentIndex].end;
  const line = text.slice(lineStart, cursor);
  const rest = text.slice(cursor, lineEnd);
  const atBoundary = /^\s*(?:\$\$|\$|\\\]|\\\)|\})?\s*$/.test(rest);
  const adjust = lineAdjust(line, rest);
  const paragraph = text.slice(lineStart, cursor - adjust);
  const insideMath = adjust > 0 || (/=\s*$/.test(line) && /^\$\s*$/.test(rest)) || /\\[\[\(][^\\]*$/.test(paragraph);
  const ready = current.words >= CONTEXT_MIN_WORDS
    && score >= CONTEXT_MIN_SCORE
    && atBoundary
    && !/^\s*%/.test(line)
    && (begin < 0 || cursor > begin + "\\begin{document}".length);

  const excerpts = prior.filter(function (chunk) {
    return chunk.words > 0;
  }).map(function (chunk) {
    const limit = chunk.distance === 0 ? 80 : Math.max(6, Math.round(48 * chunk.weight));
    return {
      weight: chunk.weight,
      text: keepWords(chunk.text, limit),
    };
  }).filter(function (chunk) {
    return chunk.text;
  });

  return {
    ready: ready,
    score: score,
    currentWords: current.words,
    adjust: adjust,
    insideMath: insideMath,
    paragraph: paragraph.trim(),
    before: excerpts.map(function (chunk) {
      return "[weight " + chunk.weight.toFixed(2) + "]\n" + chunk.text;
    }).join("\n\n"),
    after: text.slice(cursor - adjust, cursor + 400),
  };
}

function normalizeCompletion(raw) {
  if (typeof cleanLatex === "function") {
    return cleanLatex(raw);
  }
  let out = String(raw || "").replace(/^\uFEFF/, "").replace(/^\s+/, "");
  if (out.startsWith("```")) {
    out = out.replace(/^```(?:latex|tex)?[^\n]*\n?/, "");
    out = out.replace(/\n?```\s*$/, "");
  }
  return out;
}

function tidyCompletion(paragraph, raw, insideMath) {
  let text = normalizeCompletion(raw).trim();
  const gap = text.search(/\n\s*\n/);
  if (gap >= 0) {
    text = text.slice(0, gap).trim();
  }
  const lineBreak = text.indexOf("\n");
  if (lineBreak >= 0) {
    text = text.slice(0, lineBreak).trim();
  }
  if (text.length > 240) {
    text = text.slice(0, 240).replace(/\s+\S*$/, "").trim();
  }
  if (insideMath) {
    text = text.replace(/^\$\s*/, "").replace(/\s*\$$/, "");
  }
  if (!text || paragraph.endsWith(text)) {
    return "";
  }
  if (!insideMath && !/\s$/.test(paragraph) && !/^[,.;:)]/.test(text)) {
    text = " " + text;
  }
  return text;
}

function repairMathDelimiters(text, insertAt, insertLength) {
  if (!insertLength) {
    return { text: text, cursor: insertAt };
  }
  const lineStart = text.lastIndexOf("\n", Math.max(0, insertAt - 1)) + 1;
  let lineEnd = text.indexOf("\n", insertAt);
  if (lineEnd < 0) {
    lineEnd = text.length;
  }
  let line = text.slice(lineStart, lineEnd);
  let start = insertAt - lineStart;
  let end = start + insertLength;

  function escaped(index) {
    let count = 0;
    for (let i = index - 1; i >= 0 && line[i] === "\\"; i -= 1) {
      count += 1;
    }
    return count % 2 === 1;
  }

  function insideMath(index) {
    let inline = false;
    let display = false;
    for (let i = 0; i < index; i += 1) {
      if (line[i] !== "$" || escaped(i)) {
        continue;
      }
      if (line[i + 1] === "$") {
        display = !display;
        i += 1;
        continue;
      }
      if (!display) {
        inline = !inline;
      }
    }
    return inline || display;
  }

  function inlineCount() {
    let count = 0;
    for (let i = 0; i < line.length; i += 1) {
      if (line[i] !== "$" || escaped(i)) {
        continue;
      }
      if (line[i + 1] === "$") {
        i += 1;
        continue;
      }
      count += 1;
    }
    return count;
  }

  let chunk = line.slice(start, end);
  if (chunk.endsWith("$") && !chunk.endsWith("$$") && !escaped(end - 1) && end < line.length && line[end] === "$" && !escaped(end)) {
    line = line.slice(0, end - 1) + line.slice(end);
    end -= 1;
    chunk = line.slice(start, end);
  }
  if (chunk.startsWith("$") && !chunk.startsWith("$$") && start > 0 && line[start - 1] === "$" && !escaped(start) && !escaped(start - 1)) {
    line = line.slice(0, start) + line.slice(start + 1);
    end -= 1;
    chunk = line.slice(start, end);
  }

  const needsMath = /\\(?:frac|dfrac|tfrac|sqrt|pm|mp|cdot|times|binom|sum|int|prod|left|right|alpha|beta|gamma|theta|infty|leq|geq|neq|approx)(?![A-Za-z])/.test(chunk);
  const openBracket = line.lastIndexOf("\\[", start);
  const closeBracket = line.lastIndexOf("\\]", start);
  if (needsMath && openBracket <= closeBracket && !insideMath(start)) {
    if (start > 0 && line[start - 1] === "$" && (start < 2 || line[start - 2] !== "$") && !escaped(start - 1)) {
      const middle = line.slice(start, end);
      line = line.slice(0, start - 1) + middle + "$" + line.slice(end);
      start -= 1;
      end = start + middle.length + 1;
    } else if (!chunk.includes("$")) {
      line = line.slice(0, start) + "$" + chunk + "$" + line.slice(end);
      end += 2;
    }
  }
  if (inlineCount() % 2 === 1) {
    line = line.slice(0, end) + "$" + line.slice(end);
    end += 1;
  }
  return {
    text: text.slice(0, lineStart) + line + text.slice(lineEnd),
    cursor: lineStart + end,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CONTEXT_MIN_WORDS,
    CONTEXT_MIN_SCORE,
    predictContext,
    tidyCompletion,
    repairMathDelimiters,
  };
}
