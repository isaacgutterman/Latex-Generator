const sourceBox = document.querySelector("#source");
const frame = document.querySelector("#pdf");
const note = document.querySelector("#preview-status");
const logBox = document.querySelector("#log");
const compileButton = document.querySelector("#compile");
let pdfUrl = "";
let timer = 0;
let running = false;
let queued = false;
let lastSent = null;

function showLog(text) {
  logBox.hidden = false;
  logBox.textContent = text;
}

function scheduleCompile() {
  if (location.protocol === "file:") {
    note.textContent = "Start the editor with node editor/serve.js, then open the local page.";
    return;
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(compilePreview, 80);
}

async function compilePreview() {
  if (location.protocol === "file:") {
    note.textContent = "Start the editor with node editor/serve.js, then open the local page.";
    return;
  }
  const tex = sourceBox.value;
  if (!tex.trim()) {
    note.textContent = "Compile to see the PDF.";
    return;
  }
  if (tex === lastSent) {
    return;
  }
  if (running) {
    queued = true;
    return;
  }
  running = true;
  queued = false;
  lastSent = tex;
  note.textContent = "Compiling…";
  logBox.hidden = true;
  const started = performance.now();
  try {
    const response = await fetch("/compile", {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: tex,
    });
    if (lastSent !== tex) {
      return;
    }
    if (!response.ok) {
      note.textContent = "Compile failed";
      showLog(await response.text());
      lastSent = null;
      return;
    }
    const blob = await response.blob();
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    pdfUrl = URL.createObjectURL(blob);
    frame.src = pdfUrl;
    const engineMs = Number(response.headers.get("X-Compile-Ms")) || Math.round(performance.now() - started);
    note.textContent = "PDF · " + engineMs + " ms";
  } catch (err) {
    note.textContent = "Compile failed";
    showLog(String(err));
    lastSent = null;
  } finally {
    running = false;
    if (queued || sourceBox.value !== lastSent) {
      scheduleCompile();
    }
  }
}

compileButton.addEventListener("click", function () {
  window.clearTimeout(timer);
  lastSent = null;
  compilePreview();
});
