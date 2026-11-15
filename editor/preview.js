const sourceBox = document.querySelector("#source");
const frame = document.querySelector("#pdf");
const note = document.querySelector("#preview-status");
const logBox = document.querySelector("#log");
const compileButton = document.querySelector("#compile");
const menuButton = document.querySelector("#compile-menu");
const menu = document.querySelector("#compile-drop");
let pdfUrl = "";
let timer = 0;
let running = false;
let queued = false;
let lastCompiled = null;
let autocompile = false;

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

async function compilePreview(manual) {
  if (location.protocol === "file:") {
    note.textContent = "Start the editor with node editor/serve.js, then open the local page.";
    return;
  }
  if (typeof syncPackages === "function") {
    syncPackages();
  }
  const tex = sourceBox.value;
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
  running = true;
  queued = false;
  note.textContent = "Compiling…";
  logBox.hidden = true;
  const started = performance.now();
  try {
    const response = await fetch("/compile", {
      method: "POST",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: tex,
    });
    if (!response.ok) {
      note.textContent = "Compile failed";
      showLog(await response.text());
      return;
    }
    const blob = await response.blob();
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    pdfUrl = URL.createObjectURL(blob);
    frame.src = pdfUrl;
    lastCompiled = tex;
    const engineMs = Number(response.headers.get("X-Compile-Ms")) || Math.round(performance.now() - started);
    note.textContent = "PDF · " + engineMs + " ms";
  } catch (err) {
    note.textContent = "Compile failed";
    showLog(String(err));
  } finally {
    running = false;
    if (autocompile && queued && sourceBox.value !== lastCompiled) {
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

setAutocompile(false);
