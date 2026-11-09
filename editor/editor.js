const source = document.querySelector("#source");
const highlight = document.querySelector("#highlight");
const nameLabel = document.querySelector("#name");
const status = document.querySelector("#status");
const fileInput = document.querySelector("#file");
const history = createHistory();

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

function setFile(name, text) {
  nameLabel.textContent = name;
  source.value = text;
  source.focus();
  source.selectionStart = 0;
  source.selectionEnd = 0;
  history.clear();
  renderHighlight();
  renderStatus();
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

source.addEventListener("beforeinput", function (event) {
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
  const result = applyEdit(before.text, from, to, inserted);
  if (result.text === before.text) {
    source.selectionStart = result.cursor;
    source.selectionEnd = result.cursor;
    renderStatus();
    return;
  }
  history.push(before);
  source.value = result.text;
  source.selectionStart = result.cursor;
  source.selectionEnd = result.cursor;
  renderHighlight();
  renderStatus();
  if (typeof scheduleCompile === "function") {
    scheduleCompile();
  }
});

source.addEventListener("keydown", function (event) {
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

source.addEventListener("scroll", renderHighlight);
source.addEventListener("keyup", renderStatus);
source.addEventListener("click", renderStatus);
document.addEventListener("selectionchange", function () {
  if (document.activeElement === source) {
    renderStatus();
  }
});

setFile("untitled.tex", "");
