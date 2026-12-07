(function () {
const checkButton = document.querySelector("#check-quotes");
const sourceBox = document.querySelector("#source");
const sourceFile = document.querySelector("#source-file");
const sourceCount = document.querySelector("#source-count");
const sourceMenu = document.querySelector("#source-menu");
const sourceMenuNote = document.querySelector("#source-menu-note");
const sourceList = document.querySelector("#source-list");
const sourceSlot = document.querySelector("#source-slot");
const statusLine = document.querySelector("#status");
const checkWindow = document.querySelector("#check-window");
let checkTitle = document.querySelector("#check-title");
let checkLead = document.querySelector("#check-lead");
let checkStep = document.querySelector("#check-step");
let checkResults = document.querySelector("#check-results");
let checkBarFill = document.querySelector("#check-bar-fill");

const VERDICT_LABEL = {
  supported: "Supported",
  unsupported: "Not supported",
  unsure: "Unsure",
  missing: "Missing source",
  waiting: "Waiting",
  checking: "Checking",
};

let checkRunning = false;
let activeCheck = null;

function projectName() {
  return document.querySelector("#name").textContent;
}

function emptyCheck() {
  return {
    title: "Waiting",
    lead: "Check quotes uses the sources saved with this document. Click a result to highlight the sentence, or open the source at the quote.",
    step: "",
    progress: 0,
    cards: [],
  };
}

function paintCheck(state) {
  const view = state || emptyCheck();
  checkTitle.textContent = view.title || "Waiting";
  checkLead.textContent = view.lead || "";
  checkStep.textContent = view.step || "";
  if (checkBarFill) {
    checkBarFill.style.width = (view.progress || 0) + "%";
  }
  checkResults.replaceChildren();
  (view.cards || []).forEach(function (result, index) {
    const card = document.createElement("div");
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.className = "quote-card";
    card.dataset.index = String(index);
    fillCard(card, result);
    checkResults.appendChild(card);
  });
}

function publishCheck() {
  if (!activeCheck) {
    return;
  }
  if (window.saveProjectCheck) {
    window.saveProjectCheck(activeCheck.name, activeCheck.state);
  }
  if (projectName() === activeCheck.name) {
    paintCheck(activeCheck.state);
  }
}

window.showProjectCheck = function (name) {
  window.supportRange = null;
  if (typeof renderHighlight === "function") {
    renderHighlight();
  }
  if (activeCheck && activeCheck.name === name) {
    paintCheck(activeCheck.state);
    return;
  }
  paintCheck(window.projectCheck ? window.projectCheck(name) : null);
};

function countLabel(sources) {
  if (!sources.length) {
    return "No sources yet";
  }
  const names = sources.map(function (item) {
    return item.label || item.file || item.key;
  });
  if (sources.length === 1) {
    return names[0];
  }
  return sources.length + " sources · " + names.join(", ");
}

function openCheckWindow() {
  checkWindow.hidden = false;
}

function scanView() {
  return {
    doc: document,
    title: checkTitle,
    lead: checkLead,
    step: checkStep,
    fill: checkBarFill,
    cards: checkResults,
  };
}

function setProgress(done, total) {
  const portion = total ? Math.round((done / total) * 100) : 0;
  const view = scanView();
  if (view.fill) {
    view.fill.style.width = portion + "%";
  }
}

function followCite(item) {
  if (!item || !sourceBox) {
    return;
  }
  const current = sourceBox.value;
  let start = item.start;
  let end = item.end;
  const expected = item.sentence || "";
  if (expected && current.slice(start, end).replace(/\s+/g, " ").trim() !== expected) {
    start = current.indexOf(expected);
    end = start + expected.length;
  }
  if (start < 0) {
    return;
  }
  window.supportRange = { start: start, end: end };
  if (typeof renderHighlight === "function") {
    renderHighlight();
  }
  sourceBox.focus();
  sourceBox.selectionStart = start;
  sourceBox.selectionEnd = end;
  const point = sourceBox.value.slice(0, start).split("\n").length;
  const line = parseFloat(getComputedStyle(sourceBox).lineHeight) || 24;
  sourceBox.scrollTop = Math.max(0, (point - 3) * line);
}

function fillCard(card, result) {
  const doc = card.ownerDocument;
  card.replaceChildren();
  card.dataset.verdict = result.verdict || "waiting";
  card.className = "card quote-card " + (result.verdict || "checking");
  const label = doc.createElement("div");
  label.className = "quote-label";
  label.textContent = (VERDICT_LABEL[result.verdict] || "Checking") + " · " + result.key + (result.source ? " · " + result.source : "");
  card.appendChild(label);
  if (result.sentence) {
    const sentence = doc.createElement("p");
    sentence.textContent = "Sentence: " + result.sentence;
    card.appendChild(sentence);
  }
  if (result.quote) {
    const quote = doc.createElement("p");
    quote.className = "quote-text";
    quote.appendChild(doc.createTextNode("Support found" + (result.page ? " on page " + result.page : "") + ": "));
    const mark = doc.createElement("mark");
    mark.textContent = result.quote;
    quote.appendChild(mark);
    card.appendChild(quote);
  }
  if (result.reason) {
    const reason = doc.createElement("p");
    reason.className = "quote-note";
    reason.textContent = result.reason;
    card.appendChild(reason);
  }
  if (result.quote && result.source && result.verdict !== "checking") {
    const open = doc.createElement("button");
    open.type = "button";
    open.className = "quote-open";
    open.textContent = "Open source";
    open.addEventListener("click", function (event) {
      event.stopPropagation();
      if (typeof window.showReference === "function") {
        window.showReference(result);
      }
    });
    card.appendChild(open);
  }
  card.onclick = function () {
    followCite(result);
  };
}

function pendingCard(cite, index, doc) {
  const card = (doc || document).createElement("div");
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.className = "quote-card";
  card.dataset.index = String(index);
  fillCard(card, {
    verdict: "checking",
    key: cite.key,
    sentence: cite.sentence,
    start: cite.start,
    end: cite.end,
    reason: "Opening this source and looking for a passage that bears on the sentence.",
  });
  return card;
}

function describeStart(event) {
  const files = event.files || [];
  const fileText = files.length ? files.join(", ") : "none";
  if (!event.cited) {
    return "This draft has no citations. The check looks for \\cite{key} and for (Author Year). Sources on hand: " + fileText + ".";
  }
  if (!files.length) {
    return "This draft has " + event.cited + " citations, and no sources are loaded. Use Input sources, then run the check again.";
  }
  if (!event.total) {
    return "You have " + files.length + " source" + (files.length === 1 ? "" : "s") + " (" + fileText + "). This draft has " + event.cited + " citations, and none of those sources mention them. A source is used when its file name or its text lines up with a citation, so a PDF named for the paper title can match that paper.";
  }
  const leftOut = event.skipped ? " The other " + event.skipped + " citations have no source, so they are left out." : "";
  return "You have " + files.length + " source" + (files.length === 1 ? "" : "s") + ": " + fileText + ". Checking " + event.total + " of " + event.cited + " citations." + leftOut;
}

async function readEvents(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const step = await reader.read();
    buffer += decoder.decode(step.value || new Uint8Array(), { stream: !step.done });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    lines.forEach(function (line) {
      if (line.trim()) {
        onEvent(JSON.parse(line));
      }
    });
    if (step.done) {
      break;
    }
  }
  if (buffer.trim()) {
    onEvent(JSON.parse(buffer));
  }
}

async function checkQuotes() {
  openCheckWindow();
  if (checkRunning) {
    if (!activeCheck || activeCheck.name === projectName()) {
      checkStep.textContent = "A check is already running for this document.";
    }
    return;
  }
  const owner = projectName();
  activeCheck = { name: owner, state: emptyCheck() };
  activeCheck.state.title = "Checking quotes";
  activeCheck.state.lead = "Reading this draft and the sources saved with it.";
  activeCheck.state.step = "Starting…";
  activeCheck.state.progress = 0;
  publishCheck();
  checkRunning = true;
  let finished = 0;
  try {
    checkButton.disabled = true;
    checkButton.textContent = "Checking…";
    window.quoteBusy = "Checking quotes…";
    statusLine.textContent = "Checking quotes…";
    const owned = window.projectSources ? window.projectSources(owner) : [];
    const response = await fetch("/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tex: sourceBox.value,
        sources: owned.map(function (item) { return item.key; }),
      }),
    });
    if (!response.ok) {
      const failed = await response.text();
      activeCheck.state.title = "Check stopped";
      activeCheck.state.lead = failed || "The check failed.";
      activeCheck.state.step = "Nothing was checked.";
      publishCheck();
      return;
    }
    await readEvents(response, function (event) {
      const state = activeCheck.state;
      if (event.phase === "reading") {
        state.step = "Opening the PDFs you added…";
        state.lead = "The source files for this document are being read.";
      }
      if (event.phase === "error") {
        state.title = "Check stopped";
        state.lead = event.message || "A source file could not be read.";
        state.step = "Nothing was checked.";
      }
      if (event.phase === "start") {
        state.lead = describeStart(event);
        if (!event.total) {
          state.title = "Check finished";
          state.step = event.cited ? "No citation matched a source." : "No citations in this draft.";
          state.progress = 100;
          publishCheck();
          return;
        }
        state.step = "Checking 1 of " + event.total;
        state.progress = 0;
      }
      if (event.phase === "checking") {
        const place = event.index + 1 + " of " + event.total;
        state.step = "Reading " + event.cite.key + " · " + place;
        state.cards[event.index] = {
          verdict: "checking",
          key: event.cite.key,
          sentence: event.cite.sentence,
          start: event.cite.start,
          end: event.cite.end,
          reason: "Reading the source file for " + event.cite.key + " and looking for a passage to quote.",
        };
        if (projectName() === owner) {
          window.quoteBusy = "Checking " + place + " · " + event.cite.key;
          statusLine.textContent = window.quoteBusy;
          followCite(event.cite);
        }
      }
      if (event.phase === "result") {
        finished += 1;
        state.cards[event.index] = event.result;
        state.progress = event.total ? Math.round((finished / event.total) * 100) : 100;
        state.step = "Checked " + finished + " of " + event.total;
      }
      publishCheck();
    });
    if (finished) {
      activeCheck.state.title = "Check finished";
      activeCheck.state.step = "Finished " + finished + " citation" + (finished === 1 ? "" : "s") + ". Click a card to highlight the sentence. Open source jumps to the quote.";
      publishCheck();
    }
  } catch (err) {
    if (activeCheck && activeCheck.name === owner) {
      activeCheck.state.title = "Check stopped";
      activeCheck.state.lead = err && err.message ? err.message : "The check could not reach the editor.";
      activeCheck.state.step = "Nothing more will be checked until you run it again.";
      publishCheck();
    }
  } finally {
    checkRunning = false;
    if (activeCheck && activeCheck.name === owner) {
      activeCheck = null;
    }
    checkButton.disabled = false;
    checkButton.textContent = "Check quotes";
    window.quoteBusy = "";
  }
}

function renderSourceList(sources) {
  sourceCount.textContent = countLabel(sources);
  sourceList.replaceChildren();
  if (!sources.length) {
    sourceMenuNote.textContent = "You have not added a source yet. Input sources chooses the PDFs, and Check quotes uses only those files.";
    return;
  }
    sourceMenuNote.textContent = "These sources belong to this document. Another project keeps its own list.";
  sources.forEach(function (source) {
    const row = document.createElement("li");
    const key = document.createElement("input");
    key.value = source.key;
    key.setAttribute("aria-label", "Cite key for " + source.file);
    const file = document.createElement("span");
    const shown = source.label || source.file;
    file.textContent = shown;
    file.title = shown;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    key.addEventListener("change", async function () {
      const next = key.value.trim();
      if (!next || next === source.key) {
        key.value = source.key;
        return;
      }
      const response = await fetch("/sources/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: source.key, to: next }),
      });
      if (!response.ok) {
        key.value = source.key;
        openCheckWindow();
        checkTitle.textContent = "Could not rename that source";
        checkLead.textContent = await response.text();
        checkStep.textContent = source.file + " is still named " + source.key + ".";
        return;
      }
      const renamed = (await response.text()).trim();
      const nextKey = renamed.replace(/\.[^.]+$/, "");
      if (window.renameProjectSource) {
        window.renameProjectSource(source.key, nextKey, renamed);
      }
      refreshSourceNote();
    });
    remove.addEventListener("click", function () {
      if (window.detachProjectSource) {
        window.detachProjectSource(source.key);
      }
      refreshSourceNote();
    });
    row.appendChild(key);
    row.appendChild(file);
    row.appendChild(remove);
    sourceList.appendChild(row);
  });
}

function refreshSourceNote() {
  const name = document.querySelector("#name").textContent;
  const sources = window.projectSources ? window.projectSources(name) : [];
  renderSourceList(sources);
}

function citeKeyFromName(name) {
  const stem = String(name || "").replace(/\.[^.]+$/, "");
  const key = stem.replace(/[^\w.-]+/g, "");
  if (!key || key === "." || key === ".." || key.toLowerCase() === "opened") {
    return "";
  }
  return key;
}

checkButton.addEventListener("click", function () {
  checkQuotes();
});

sourceCount.addEventListener("click", function (event) {
  event.stopPropagation();
  sourceMenu.hidden = !sourceMenu.hidden;
  sourceCount.setAttribute("aria-expanded", String(!sourceMenu.hidden));
});
sourceMenu.addEventListener("click", function (event) {
  event.stopPropagation();
});
document.addEventListener("click", function () {
  sourceMenu.hidden = true;
  sourceCount.setAttribute("aria-expanded", "false");
});

let savingSources = false;

async function saveChosenSources() {
  const files = Array.from(sourceFile.files || []);
  if (!files.length) {
    if (!savingSources) {
      sourceCount.textContent = "No file was received. Choose it again.";
    }
    return;
  }
  if (savingSources) {
    return;
  }
  savingSources = true;
  const owner = projectName();
  const saved = files.map(function (file) {
    return { file: file, key: citeKeyFromName(file.name), bytes: null };
  });
  sourceFile.value = "";
  sourceCount.textContent = "Saving " + saved.length + (saved.length === 1 ? " file…" : " files…");
  openCheckWindow();
  checkTitle.textContent = "Saving sources";
  checkLead.textContent = "Saving " + saved.map(function (item) { return item.file.name; }).join(", ") + ".";
  checkStep.textContent = "The source count updates when the save finishes.";
  checkResults.replaceChildren();
  try {
    for (let i = 0; i < saved.length; i += 1) {
      const item = saved[i];
      if (!item.key) {
        sourceCount.textContent = "Could not use that file name";
        checkTitle.textContent = "Could not use that file name";
        checkLead.textContent = item.file.name + " needs letters or numbers in its name, such as Lewis2008.pdf.";
        checkStep.textContent = "Nothing was saved from " + item.file.name + ".";
        return;
      }
      checkStep.textContent = "Saving " + item.file.name + " as " + item.key + "…";
      const response = await fetch("/sources?key=" + encodeURIComponent(item.key) + "&name=" + encodeURIComponent(item.file.name), {
        method: "POST",
        body: await item.file.arrayBuffer(),
      });
      if (!response.ok) {
        const failed = await response.text();
        sourceCount.textContent = "Save failed";
        checkTitle.textContent = "Could not save " + item.file.name;
        checkLead.textContent = failed;
        checkStep.textContent = "The source list was not changed.";
        return;
      }
      const savedName = (await response.text()).trim();
      if (window.addProjectSource) {
        window.addProjectSource({ key: item.key, file: savedName, label: item.file.name }, owner);
      }
    }
    if (projectName() === owner) {
      refreshSourceNote();
      sourceMenu.hidden = false;
      sourceCount.setAttribute("aria-expanded", "true");
      checkQuotes();
    }
  } catch (err) {
    sourceCount.textContent = "Save failed";
    checkTitle.textContent = "Could not save that source";
    checkLead.textContent = err && err.message ? err.message : "The file did not upload.";
    checkStep.textContent = "The source list was not changed.";
  } finally {
    savingSources = false;
  }
}

window.saveChosenSources = saveChosenSources;
window.checkQuotes = checkQuotes;
window.refreshSourceNote = refreshSourceNote;
sourceCount.textContent = "No sources yet";
refreshSourceNote();
})();
