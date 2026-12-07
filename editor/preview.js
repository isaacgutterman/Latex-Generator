const sourceBox = document.querySelector("#source");
const frame = document.querySelector("#pdf");
const note = document.querySelector("#preview-note");
const logBox = document.querySelector("#log");
const sourceRead = document.querySelector("#source-read");
const previewBack = document.querySelector("#preview-back");
const previewPdf = document.querySelector("#preview-pdf");
const compileButton = document.querySelector("#compile");
const menuButton = document.querySelector("#compile-menu");
const menu = document.querySelector("#compile-drop");
let pdfUrl = "";
let sourceUrl = "";
let timer = 0;
let running = false;
let queued = false;
let lastCompiled = null;
let autocompile = false;
let previewToken = 0;
let referenceKey = "";
let referencePage = 1;

function showLog(text) {
  logBox.hidden = false;
  logBox.textContent = text;
}

function setAutocompile(on) {
  autocompile = on;
  menu.querySelectorAll("[data-auto]").forEach(function (item) {
    item.setAttribute("aria-checked", String(item.dataset.auto === (on ? "on" : "off")));
  });
  menu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
  if (!on) {
    window.clearTimeout(timer);
    queued = false;
    return;
  }
  if (sourceBox.value !== lastCompiled) {
    scheduleCompile();
  }
}

function scheduleCompile() {
  if (!autocompile) {
    return;
  }
  if (location.protocol === "file:") {
    note.textContent = "Start the editor with node editor/serve.js, then open the local page.";
    return;
  }
  if (sourceBox.value === lastCompiled) {
    return;
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(function () {
    compilePreview(false);
  }, 80);
}

function projectName() {
  const label = document.querySelector("#name");
  return label ? label.textContent : "";
}

function showDraftFrame() {
  sourceRead.hidden = true;
  sourceRead.replaceChildren();
  frame.hidden = false;
  previewBack.hidden = true;
  previewPdf.hidden = true;
}

function clearDraftFrame() {
  frame.removeAttribute("src");
  if (pdfUrl) {
    URL.revokeObjectURL(pdfUrl);
    pdfUrl = "";
  }
  showDraftFrame();
  logBox.hidden = true;
  note.textContent = "Compile to see the PDF.";
}

function placeQuote(text, quote) {
  const wanted = String(quote || "").trim();
  if (!wanted) {
    return null;
  }
  const exact = text.indexOf(wanted);
  if (exact >= 0) {
    return { start: exact, end: exact + wanted.length };
  }
  const sample = wanted.replace(/\s+/g, " ").slice(0, 80);
  const folded = text.replace(/\s+/g, " ");
  const at = folded.indexOf(sample);
  if (at < 0) {
    return null;
  }
  return { start: at, end: Math.min(folded.length, at + sample.length), folded: true, text: folded };
}

async function showProjectPreview(name) {
  const token = ++previewToken;
  lastCompiled = null;
  clearDraftFrame();
  if (!name || location.protocol === "file:") {
    return;
  }
  try {
    const response = await fetch("/preview?name=" + encodeURIComponent(name));
    if (token !== previewToken) {
      return;
    }
    if (!response.ok) {
      note.textContent = "Compile to see the PDF.";
      return;
    }
    const blob = await response.blob();
    if (token !== previewToken) {
      return;
    }
    pdfUrl = URL.createObjectURL(blob);
    frame.src = pdfUrl;
    note.textContent = "PDF · last compile";
  } catch (err) {
    if (token === previewToken) {
      note.textContent = "Compile to see the PDF.";
    }
  }
}

async function showReference(result) {
  const key = result && result.source;
  if (!key) {
    return;
  }
  const token = ++previewToken;
  referenceKey = key;
  referencePage = result.page || 1;
  note.textContent = "Opening " + key + "…";
  try {
    const response = await fetch("/sources/text?key=" + encodeURIComponent(key));
    if (token !== previewToken) {
      return;
    }
    if (!response.ok) {
      note.textContent = "Could not open that source.";
      return;
    }
    const text = await response.text();
    if (token !== previewToken) {
      return;
    }
    frame.hidden = true;
    logBox.hidden = true;
    sourceRead.hidden = false;
    sourceRead.replaceChildren();
    const found = placeQuote(text, result.quote);
    const body = found && found.folded ? found.text : text;
    const start = found ? found.start : -1;
    const end = found ? found.end : -1;
    if (start < 0) {
      sourceRead.textContent = body;
    } else {
      sourceRead.appendChild(document.createTextNode(body.slice(0, start)));
      const mark = document.createElement("mark");
      mark.className = "support";
      mark.textContent = body.slice(start, end);
      sourceRead.appendChild(mark);
      sourceRead.appendChild(document.createTextNode(body.slice(end)));
      mark.scrollIntoView({ block: "center" });
    }
    const listed = window.projectSources ? window.projectSources(projectName()) : [];
    const entry = listed.filter(function (item) { return item.key === key; })[0];
    const fileName = entry ? (entry.file || entry.label || "") : "";
    previewPdf.hidden = !/\.pdf$/i.test(fileName);
    previewBack.hidden = false;
    note.textContent = "Source · " + key + (result.page ? " · page " + result.page : "");
  } catch (err) {
    if (token === previewToken) {
      note.textContent = "Could not open that source.";
    }
  }
}

async function openSourcePdf() {
  if (!referenceKey) {
    return;
  }
  const token = ++previewToken;
  const response = await fetch("/sources/file?key=" + encodeURIComponent(referenceKey));
  if (token !== previewToken || !response.ok) {
    return;
  }
  const blob = await response.blob();
  if (token !== previewToken) {
    return;
  }
  if (sourceUrl) {
    URL.revokeObjectURL(sourceUrl);
  }
  sourceUrl = URL.createObjectURL(blob);
  sourceRead.hidden = true;
  frame.hidden = false;
  frame.src = sourceUrl + "#page=" + referencePage;
  previewBack.hidden = false;
  previewPdf.hidden = true;
  note.textContent = "Source PDF · " + referenceKey + " · page " + referencePage;
}

async function compilePreview(manual) {
  if (location.protocol === "file:") {
    note.textContent = "Start the editor with node editor/serve.js, then open the local page.";
    return;
  }
  if (typeof syncPackages === "function") {
    syncPackages();
  }
  const tex = sourceBox.value;
  const name = projectName();
  if (!tex.trim()) {
    note.textContent = "Compile to see the PDF.";
    return;
  }
  if (!manual && tex === lastCompiled) {
    return;
  }
  if (running) {
    queued = manual || tex !== lastCompiled;
    return;
  }
  const token = ++previewToken;
  running = true;
  queued = false;
  showDraftFrame();
  note.textContent = "Compiling…";
  logBox.hidden = true;
  const started = performance.now();
  try {
    const response = await fetch("/compile", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Project-Name": encodeURIComponent(name),
      },
      body: tex,
    });
    if (token !== previewToken || projectName() !== name) {
      return;
    }
    if (!response.ok) {
      note.textContent = "Compile failed";
      showLog(await response.text());
      return;
    }
    const blob = await response.blob();
    if (token !== previewToken || projectName() !== name) {
      return;
    }
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    pdfUrl = URL.createObjectURL(blob);
    frame.src = pdfUrl;
    lastCompiled = tex;
    const engineMs = Number(response.headers.get("X-Compile-Ms")) || Math.round(performance.now() - started);
    note.textContent = "PDF · " + engineMs + " ms";
  } catch (err) {
    if (token === previewToken) {
      note.textContent = "Compile failed";
      showLog(String(err));
    }
  } finally {
    running = false;
    if (autocompile && queued && sourceBox.value !== lastCompiled && projectName() === name) {
      scheduleCompile();
    }
    queued = false;
  }
}

function compileNow() {
  window.clearTimeout(timer);
  compilePreview(true);
}

compileButton.addEventListener("click", compileNow);

menuButton.addEventListener("click", function (event) {
  event.stopPropagation();
  menu.hidden = !menu.hidden;
  menuButton.setAttribute("aria-expanded", String(!menu.hidden));
});

menu.addEventListener("click", function (event) {
  const item = event.target.closest("[data-auto]");
  if (!item) {
    return;
  }
  setAutocompile(item.dataset.auto === "on");
});

document.addEventListener("click", function () {
  menu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
});

previewBack.addEventListener("click", function () {
  showProjectPreview(projectName());
});
previewPdf.addEventListener("click", function () {
  openSourcePdf();
});

window.showProjectPreview = showProjectPreview;
window.showReference = showReference;

setAutocompile(false);
