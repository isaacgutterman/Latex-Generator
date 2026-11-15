const source = document.querySelector("#source");
const highlight = document.querySelector("#highlight");
const nameLabel = document.querySelector("#name");
const status = document.querySelector("#status");
const fileInput = document.querySelector("#file");
const suggestBox = document.querySelector("#suggest");
const caretMirror = document.querySelector("#caret-mirror");
const promptForm = document.querySelector("#prompt");
const promptInput = document.querySelector("#prompt-input");
const promptNote = document.querySelector("#prompt-note");
const history = createHistory();
let suggestMatches = [];
let suggestIndex = 0;
let promptStart = 0;
let promptEnd = 0;
let generating = false;
let generateAbort = null;

const SAMPLE_NAME = "sample.tex";
const SAMPLE = [
  "\\documentclass{article}",
  "\\begin{document}",
  "\\section{Notes}",
  "The cost is $12$ dollars.",
  "$$",
  "a = b",
  "$$",
  "\\[",
  "E = mc^2",
  "\\]",
  "% a comment",
  "Type here.",
  "\\end{document}",
  "",
].join("\n");

function place(text, index) {
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  const column = index - before.lastIndexOf("\n");
  return { line, column };
}

function renderHighlight() {
  highlight.innerHTML = highlightLatex(source.value);
  highlight.scrollTop = source.scrollTop;
  highlight.scrollLeft = source.scrollLeft;
}

function renderStatus() {
  const start = source.selectionStart;
  const end = source.selectionEnd;
  const at = place(source.value, start);
  const selected = end - start;
  const selection = selected > 0 ? "selection " + selected : "no selection";
  status.textContent = "Ln " + at.line + ", Col " + at.column + "  " + selection;
  if (!suggestBox.hidden && suggestMatches[suggestIndex]) {
    status.textContent += "  Tab inserts \\" + suggestMatches[suggestIndex];
  }
}

function hideSuggest() {
  suggestMatches = [];
  suggestIndex = 0;
  suggestBox.hidden = true;
  suggestBox.replaceChildren();
}

function caretOffset(index) {
  caretMirror.style.width = source.clientWidth + "px";
  caretMirror.textContent = source.value.slice(0, index);
  const mark = document.createElement("span");
  caretMirror.appendChild(mark);
  return { left: mark.offsetLeft, top: mark.offsetTop };
}

function placeNearCaret(box, index) {
  const point = caretOffset(index);
  const line = parseFloat(getComputedStyle(source).lineHeight) || 24;
  let top = point.top - source.scrollTop + line;
  let left = point.left;
  const maxLeft = Math.max(8, source.clientWidth - box.offsetWidth - 8);
  if (left > maxLeft) {
    left = maxLeft;
  }
  if (top + box.offsetHeight > source.clientHeight) {
    top = point.top - source.scrollTop - box.offsetHeight - 4;
  }
  if (top < 4) {
    top = 4;
  }
  box.style.left = left + "px";
  box.style.top = top + "px";
}

function placeSuggest() {
  placeNearCaret(suggestBox, source.selectionStart);
}

function renderSuggest() {
  suggestBox.replaceChildren();
  suggestMatches.forEach(function (name, index) {
    const item = document.createElement("li");
    item.textContent = "\\" + name;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(index === suggestIndex));
    item.addEventListener("mousedown", function (event) {
      event.preventDefault();
      suggestIndex = index;
      acceptSuggestion();
    });
    suggestBox.appendChild(item);
  });
  suggestBox.hidden = false;
  placeSuggest();
  renderStatus();
}

function refreshSuggest() {
  const token = commandToken(source.value, source.selectionStart);
  if (!token || source.selectionStart !== source.selectionEnd) {
    hideSuggest();
    renderStatus();
    return;
  }
  const matches = suggestCommands(token.prefix);
  if (
    matches.length === 0 ||
    (matches.length === 1 && matches[0] === token.prefix && token.end === source.selectionStart)
  ) {
    hideSuggest();
    renderStatus();
    return;
  }
  if (suggestMatches.join("\n") !== matches.join("\n")) {
    suggestIndex = 0;
  }
  if (suggestIndex >= matches.length) {
    suggestIndex = 0;
  }
  suggestMatches = matches;
  renderSuggest();
}

function acceptSuggestion() {
  const token = commandToken(source.value, source.selectionStart);
  const name = suggestMatches[suggestIndex];
  if (!token || !name) {
    return;
  }
  const before = snapshot();
  const result = applyCompletion(before.text, token, name);
  commitEdit(before, result.text, result.cursor);
}

function snapshot() {
  return {
    text: source.value,
    start: source.selectionStart,
    end: source.selectionEnd,
  };
}

function restore(state) {
  source.value = state.text;
  source.focus();
  source.selectionStart = state.start;
  source.selectionEnd = state.end;
  renderHighlight();
  renderStatus();
  refreshSuggest();
}

function undo() {
  const previous = history.undo(snapshot());
  if (previous) {
    restore(previous);
  }
}

function redo() {
  const next = history.redo(snapshot());
  if (next) {
    restore(next);
  }
}

function commitEdit(before, nextText, cursor) {
  if (nextText !== before.text) {
    history.push(before);
    source.value = nextText;
  }
  source.selectionStart = cursor;
  source.selectionEnd = cursor;
  renderHighlight();
  renderStatus();
  refreshSuggest();
  if (nextText !== before.text && typeof scheduleCompile === "function") {
    scheduleCompile();
  }
}

function syncPackages() {
  const packaged = placePackages(source.value);
  if (packaged.text === source.value) {
    return;
  }
  const before = snapshot();
  let cursor = source.selectionStart;
  const end = source.selectionEnd;
  history.push(before);
  source.value = packaged.text;
  const shift = packaged.insertedLength;
  source.selectionStart = cursor >= packaged.insertedAt ? cursor + shift : cursor;
  source.selectionEnd = end >= packaged.insertedAt ? end + shift : end;
  renderHighlight();
  renderStatus();
}

function setFile(name, text) {
  nameLabel.textContent = name;
  source.value = text;
  source.focus();
  source.selectionStart = 0;
  source.selectionEnd = 0;
  history.clear();
  renderHighlight();
  renderStatus();
  refreshSuggest();
  if (typeof scheduleCompile === "function") {
    scheduleCompile();
  }
}

document.querySelector("#open").addEventListener("click", function () {
  fileInput.click();
});

fileInput.addEventListener("change", function () {
  const file = fileInput.files && fileInput.files[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = function () {
    setFile(file.name, String(reader.result));
  };
  reader.readAsText(file);
  fileInput.value = "";
});

document.querySelector("#sample").addEventListener("click", function () {
  setFile(SAMPLE_NAME, SAMPLE);
});

function paintGeneration(original, start, end, generated) {
  const result = applyGeneration(original, start, end, generated);
  source.value = result.text;
  source.selectionStart = result.cursor;
  source.selectionEnd = result.cursor;
  renderHighlight();
}

function openPrompt() {
  if (generating) {
    return;
  }
  hideSuggest();
  promptStart = source.selectionStart;
  promptEnd = source.selectionEnd;
  promptInput.value = "";
  promptNote.textContent = promptEnd > promptStart
    ? "Replaces the selection. Enter generates. Esc closes."
    : "Inserts at the cursor. Enter generates. Esc closes.";
  promptForm.hidden = false;
  placeNearCaret(promptForm, promptStart);
  promptInput.focus();
}

function closePrompt() {
  if (generating) {
    if (generateAbort) {
      generateAbort.abort();
    }
    return;
  }
  promptForm.hidden = true;
  promptInput.value = "";
  source.focus();
  source.selectionStart = promptStart;
  source.selectionEnd = promptEnd;
  renderStatus();
}

async function submitPrompt() {
  const instruction = promptInput.value.trim();
  if (!instruction || generating) {
    return;
  }
  const original = source.value;
  const start = promptStart;
  const end = promptEnd;
  generating = true;
  promptInput.disabled = true;
  promptNote.textContent = "Generating…";
  status.textContent = "Generating LaTeX…";
  generateAbort = new AbortController();
  let raw = "";
  try {
    const response = await fetch("/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: instruction,
        before: original.slice(0, start),
        after: original.slice(end),
        selected: original.slice(start, end),
      }),
      signal: generateAbort.signal,
    });
    if (!response.ok) {
      throw new Error((await response.text()) || "Generate failed");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const step = await reader.read();
      if (step.done) {
        break;
      }
      raw += decoder.decode(step.value, { stream: true });
      paintGeneration(original, start, end, previewLatex(raw));
    }
    raw += decoder.decode();
    const latex = cleanLatex(raw);
    if (!latex) {
      throw new Error("The model returned no LaTeX.");
    }
    const result = applyGeneration(original, start, end, latex);
    const packaged = placePackages(result.text);
    let cursor = result.cursor;
    if (packaged.insertedLength && cursor >= packaged.insertedAt) {
      cursor += packaged.insertedLength;
    }
    history.push({ text: original, start: start, end: end });
    source.value = packaged.text;
    source.selectionStart = cursor;
    source.selectionEnd = cursor;
    promptStart = cursor;
    promptEnd = cursor;
    renderHighlight();
    renderStatus();
    refreshSuggest();
    generating = false;
    generateAbort = null;
    promptInput.disabled = false;
    closePrompt();
    if (typeof compileNow === "function") {
      compileNow();
    }
  } catch (err) {
    source.value = original;
    source.selectionStart = start;
    source.selectionEnd = end;
    promptStart = start;
    promptEnd = end;
    renderHighlight();
    renderStatus();
    generating = false;
    generateAbort = null;
    promptInput.disabled = false;
    if (err.name === "AbortError") {
      closePrompt();
      return;
    }
    promptNote.textContent = (err.message || String(err)).slice(0, 240);
    status.textContent = "Generate failed";
    promptInput.focus();
  }
}

source.addEventListener("beforeinput", function (event) {
  if (generating) {
    event.preventDefault();
    return;
  }
  if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
    event.preventDefault();
    return;
  }
  const start = source.selectionStart;
  const end = source.selectionEnd;
  let from = start;
  let to = end;
  let inserted = null;
  if (event.inputType === "insertText" || event.inputType === "insertFromPaste") {
    inserted = event.data || "";
  } else if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") {
    inserted = "\n";
  } else if (event.inputType === "deleteContentBackward") {
    inserted = "";
    if (start === end && start > 0) {
      from = start - 1;
    }
  } else if (event.inputType === "deleteContentForward") {
    inserted = "";
    if (start === end && end < source.value.length) {
      to = end + 1;
    }
  } else if (event.inputType === "deleteByCut") {
    inserted = "";
  } else {
    return;
  }
  event.preventDefault();
  const before = snapshot();
  if (event.inputType === "insertText") {
    const paired = pairEdit(before.text, from, to, inserted);
    if (paired) {
      commitEdit(before, paired.text, paired.cursor);
      return;
    }
  }
  if (event.inputType === "deleteContentBackward") {
    const removed = pairDelete(before.text, start, end);
    if (removed) {
      commitEdit(before, removed.text, removed.cursor);
      return;
    }
  }
  const result = applyEdit(before.text, from, to, inserted);
  commitEdit(before, result.text, result.cursor);
});

source.addEventListener("keydown", function (event) {
  if (!suggestBox.hidden) {
    if (event.key === "Tab") {
      event.preventDefault();
      acceptSuggestion();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!suggestMatches.length) {
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      suggestIndex = (suggestIndex + step + suggestMatches.length) % suggestMatches.length;
      renderSuggest();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      hideSuggest();
      renderStatus();
      return;
    }
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return;
  }
  const key = event.key.toLowerCase();
  if (key === "z" && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if (key === "y" || (key === "z" && event.shiftKey)) {
    event.preventDefault();
    redo();
  }
});

source.addEventListener("scroll", function () {
  renderHighlight();
  if (!suggestBox.hidden) {
    placeSuggest();
  }
  if (!promptForm.hidden) {
    placeNearCaret(promptForm, promptStart);
  }
});

promptForm.addEventListener("submit", function (event) {
  event.preventDefault();
  submitPrompt();
});

promptInput.addEventListener("keydown", function (event) {
  if (event.key === "Escape") {
    event.preventDefault();
    closePrompt();
  } else if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    submitPrompt();
  }
});

document.addEventListener("keydown", function (event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "k") {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (!promptForm.hidden || generating) {
    return;
  }
  openPrompt();
}, true);
source.addEventListener("keyup", renderStatus);
source.addEventListener("click", renderStatus);
document.addEventListener("selectionchange", function () {
  if (document.activeElement === source) {
    renderStatus();
    refreshSuggest();
  }
});

source.addEventListener("blur", function () {
  hideSuggest();
  renderStatus();
});

source.addEventListener("mousedown", function () {
  if (!promptForm.hidden && !generating) {
    promptForm.hidden = true;
  }
});

setFile("untitled.tex", "");
