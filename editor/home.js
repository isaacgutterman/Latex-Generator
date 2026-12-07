(function () {
  const STORAGE_KEY = "cs1066.projects";
  const home = document.querySelector("#home");
  const app = document.querySelector("#app");
  const projectList = document.querySelector("#project-list");
  const projectEmpty = document.querySelector("#project-empty");
  const fileMenu = document.querySelector("#file-menu");
  const fileDrop = document.querySelector("#file-drop");

  const BLANK = "\\documentclass{article}\n\\begin{document}\n\n\\end{document}\n";
  const SUPPORTED = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\section{Weather}",
    "The coast report is short, and it gives one figure for rain.",
    "Rain falls on the coast 25 percent of the time \\cite{weather}.",
    "\\end{document}",
    "",
  ].join("\n");
  const MISQUOTE = [
    "\\documentclass{article}",
    "\\begin{document}",
    "\\section{Weather}",
    "The coast report is short, and it gives one figure for rain.",
    "Rain falls on the coast every time \\cite{weather}.",
    "\\end{document}",
    "",
  ].join("\n");

  function loadProjects() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function when(time) {
    return new Date(time).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  function renderProjects() {
    const projects = loadProjects().sort(function (a, b) {
      return b.updated - a.updated;
    });
    projectList.replaceChildren();
    projectEmpty.hidden = projects.length > 0;
    projects.forEach(function (project) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-row";
      const ext = document.createElement("span");
      ext.className = "history-ext";
      ext.textContent = "TEX";
      const name = document.createElement("span");
      name.className = "history-name";
      name.textContent = project.name || "untitled.tex";
      const time = document.createElement("span");
      time.className = "history-time";
      time.textContent = when(project.updated);
      button.appendChild(ext);
      button.appendChild(name);
      button.appendChild(time);
      button.addEventListener("click", function () {
        openSaved(project);
      });
      projectList.appendChild(button);
    });
  }

  function showHome() {
    app.hidden = true;
    home.hidden = false;
    renderProjects();
  }

  function showEditor() {
    home.hidden = true;
    app.hidden = false;
  }

  function openSaved(project) {
    const source = document.querySelector("#source");
    const name = document.querySelector("#name");
    if (source.value === project.text && name.textContent === project.name) {
      showEditor();
      if (window.onProjectOpen) {
        window.onProjectOpen();
      }
      source.focus();
      return;
    }
    window.setFile(project.name, project.text);
  }

  function writeProjects(projects) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, 24)));
  }

  function updateProject(name, change) {
    const projects = loadProjects();
    let project = projects.find(function (item) { return item.name === name; });
    if (!project) {
      project = { name: name, text: document.querySelector("#source").value, updated: Date.now(), sources: [] };
      projects.unshift(project);
    }
    change(project);
    project.updated = Date.now();
    try {
      writeProjects(projects);
    } catch (err) {
      return false;
    }
    return true;
  }

  window.projectSources = function (name) {
    const project = loadProjects().find(function (item) { return item.name === name; });
    return project && Array.isArray(project.sources) ? project.sources.slice() : [];
  };

  window.addProjectSource = function (entry, name) {
    const label = name || document.querySelector("#name").textContent;
    updateProject(label, function (project) {
      const sources = Array.isArray(project.sources) ? project.sources : [];
      project.sources = sources.filter(function (item) { return item.key !== entry.key; });
      project.sources.push(entry);
    });
  };

  window.detachProjectSource = function (key) {
    const name = document.querySelector("#name").textContent;
    updateProject(name, function (project) {
      const sources = Array.isArray(project.sources) ? project.sources : [];
      project.sources = sources.filter(function (item) { return item.key !== key; });
    });
    return loadProjects().some(function (project) {
      return Array.isArray(project.sources) && project.sources.some(function (item) { return item.key === key; });
    });
  };

  window.renameProjectSource = function (from, to, file) {
    const projects = loadProjects();
    projects.forEach(function (project) {
      if (!Array.isArray(project.sources)) {
        return;
      }
      project.sources.forEach(function (item) {
        if (item.key === from) {
          item.key = to;
          item.file = file;
        }
      });
    });
    try {
      writeProjects(projects);
    } catch (err) {
      return;
    }
  };

  function withExampleSources(current, seed) {
    const sources = Array.isArray(current) ? current.slice() : [];
    (seed || []).forEach(function (entry) {
      if (!sources.some(function (item) { return item.key === entry.key; })) {
        sources.push(entry);
      }
    });
    return sources;
  }

  function openDraft(name, text, seed, replaceSources) {
    closeFileMenu();
    const existing = loadProjects().find(function (project) { return project.name === name; });
    if (replaceSources) {
      window._seedSources = { name: name, list: seed || [], replace: true };
    } else if (seed && seed.length) {
      const current = existing && Array.isArray(existing.sources) ? existing.sources : [];
      window._seedSources = { name: name, list: withExampleSources(current, seed) };
    } else {
      window._seedSources = null;
    }
    window.setFile(name, text);
  }

  function closeFileMenu() {
    fileDrop.hidden = true;
    fileMenu.setAttribute("aria-expanded", "false");
  }

  window.showHome = showHome;
  window.showEditor = showEditor;
  const EXAMPLE_SOURCES = {
    "quote-holds.tex": [{ key: "weather", file: "weather.txt", label: "weather.txt" }],
    "misquote.tex": [{ key: "weather", file: "weather.txt", label: "weather.txt" }],
  };

  function ensureExampleSources(name) {
    const seed = EXAMPLE_SOURCES[name];
    if (!seed) {
      return;
    }
    const projects = loadProjects();
    const project = projects.find(function (item) { return item.name === name; });
    if (!project) {
      return;
    }
    const current = Array.isArray(project.sources) ? project.sources : [];
    const merged = withExampleSources(current, seed);
    const same = merged.length === current.length && current.every(function (item, index) {
      return item.key === merged[index].key;
    });
    if (same) {
      return;
    }
    project.sources = merged;
    try {
      writeProjects(projects);
    } catch (err) {
      return;
    }
  }

  window.onProjectOpen = function () {
    const name = document.querySelector("#name").textContent;
    ensureExampleSources(name);
    if (window.showProjectCheck) {
      window.showProjectCheck(name);
    }
    if (window.refreshSourceNote) {
      window.refreshSourceNote();
    }
    if (window.showProjectPreview) {
      window.showProjectPreview(name);
    }
  };

  window.projectCheck = function (name) {
    const project = loadProjects().find(function (item) { return item.name === name; });
    return project && project.check ? project.check : null;
  };

  window.saveProjectCheck = function (name, check) {
    const projects = loadProjects();
    const project = projects.find(function (item) { return item.name === name; });
    if (!project) {
      return;
    }
    project.check = check;
    try {
      writeProjects(projects);
    } catch (err) {
      return;
    }
  };

  window.rememberProject = function (name, text) {
    const label = name || "untitled.tex";
    if (label === "untitled.tex" && !String(text || "").trim()) {
      return;
    }
    const existing = loadProjects().find(function (project) { return project.name === label; });
    let sources = existing && Array.isArray(existing.sources) ? existing.sources : [];
    let check = existing && existing.check ? existing.check : null;
    if (window._seedSources && window._seedSources.name === label) {
      sources = window._seedSources.list;
      if (window._seedSources.replace) {
        check = null;
      }
      window._seedSources = null;
    }
    const projects = loadProjects().filter(function (project) {
      return project.name !== label;
    });
    projects.unshift({ name: label, text: text, updated: Date.now(), sources: sources, check: check });
    try {
      writeProjects(projects);
    } catch (err) {
      return;
    }
    if (!home.hidden) {
      renderProjects();
    }
  };

  document.querySelector("#home-button").addEventListener("click", showHome);
  const WEATHER = [{ key: "weather", file: "weather.txt", label: "weather.txt" }];

  document.querySelector("#home-new").addEventListener("click", function () {
    openDraft("untitled.tex", BLANK, [], true);
  });
  document.querySelector("#new-doc").addEventListener("click", function () {
    openDraft("untitled.tex", BLANK, [], true);
  });
  document.querySelector("#home-open").addEventListener("click", function () {
    document.querySelector("#file").click();
  });
  document.querySelector("#home-pdf").addEventListener("click", function () {
    document.querySelector("#pdf-file").click();
  });
  document.querySelector("#home-supported").addEventListener("click", function () {
    openDraft("quote-holds.tex", SUPPORTED, WEATHER, false);
  });
  document.querySelector("#home-misquote").addEventListener("click", function () {
    openDraft("misquote.tex", MISQUOTE, WEATHER, false);
  });
  document.querySelector("#demo-supported").addEventListener("click", function () {
    openDraft("quote-holds.tex", SUPPORTED, WEATHER, false);
  });
  document.querySelector("#demo-misquote").addEventListener("click", function () {
    openDraft("misquote.tex", MISQUOTE, WEATHER, false);
  });

  fileMenu.addEventListener("click", function (event) {
    event.stopPropagation();
    fileDrop.hidden = !fileDrop.hidden;
    fileMenu.setAttribute("aria-expanded", String(!fileDrop.hidden));
  });
  fileDrop.addEventListener("click", function (event) {
    event.stopPropagation();
    if (event.target.closest("button")) {
      closeFileMenu();
    }
  });
  document.addEventListener("click", closeFileMenu);

  renderProjects();
})();
