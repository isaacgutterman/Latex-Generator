const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { prepareGeneration, ensurePackages } = require("./generate");
const { checkCitations, draftLatex, extractPdfText, findCitations, judgeMessages, parseVerdict, texFromPdf } = require("./check");

const root = __dirname;
const onVercel = Boolean(process.env.VERCEL);
const sourcesDir = onVercel ? "/tmp/draft-sources" : path.join(root, "..", "sources");
const previewDir = onVercel ? "/tmp/draft-previews" : path.join(root, "..", "previews");
if (onVercel) {
  fs.mkdirSync(sourcesDir, { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });
  const bundledWeather = path.join(root, "..", "sources", "weather.txt");
  const weatherCopy = path.join(sourcesDir, "weather.txt");
  if (fs.existsSync(bundledWeather) && !fs.existsSync(weatherCopy)) {
    fs.copyFileSync(bundledWeather, weatherCopy);
  }
}

function loadEnvFile(file) {
  if (!fs.existsSync(file)) {
    return;
  }
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      return;
    }
    const eq = trimmed.indexOf("=");
    if (eq < 1) {
      return;
    }
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}

loadEnvFile(path.join(root, "..", ".env"));
loadEnvFile(path.join(root, ".env"));

function resolveTectonic() {
  const candidates = process.platform === "win32"
    ? [path.join(root, "vendor", "tectonic", "tectonic.exe")]
    : [
        "tectonic",
        path.join(root, "vendor", "tectonic", "tectonic"),
        path.join(root, "vendor", "tectonic", "tectonic.exe"),
      ];

  for (const candidate of candidates) {
    if (candidate === "tectonic") {
      try {
        const result = spawnSync(candidate, ["--version"], { stdio: "ignore" });
        if (result.status === 0) {
          return candidate;
        }
      } catch (error) {
        // Ignore and keep checking lower-priority candidates.
      }
      continue;
    }

    if (!fs.existsSync(candidate)) {
      continue;
    }

    try {
      if (process.platform !== "win32") {
        const mode = fs.statSync(candidate).mode;
        if ((mode & 0o111) === 0) {
          fs.chmodSync(candidate, mode | 0o111);
        }
      }
    } catch (error) {
      // Ignore permission issues and continue with the resolved path.
    }

    return candidate;
  }

  return process.platform === "win32"
    ? path.join(root, "vendor", "tectonic", "tectonic.exe")
    : "tectonic";
}

const tectonic = resolveTectonic();
const cacheDir = onVercel ? "/tmp/tectonic-cache" : path.join(root, "vendor", "tectonic", "cache");
const workDir = onVercel ? "/tmp/tectonic-work" : path.join(root, "vendor", "tectonic", "work");
const port = Number(process.env.PORT) || 4173;
let chain = Promise.resolve();

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
};

function insideRoot(file) {
  const relative = path.relative(root, file);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function saveTex(work, tex) {
  let input;
  try {
    fs.mkdirSync(work, { recursive: true });
    input = path.join(work, "main.tex");
    fs.writeFileSync(input, tex, "utf8");
  } catch (err) {
    const error = new Error("Could not save main.tex: " + err.message);
    error.code = err.code;
    throw error;
  }
  return input;
}

function presentLog(log) {
  return String(log || "")
    .split(/\r?\n/)
    .filter(function (line) {
      return !/Fontconfig error: Cannot load default config file/.test(line) &&
        !/warning: accessing absolute path `/.test(line);
    })
    .join("\n")
    .trim();
}

function needsBundleFetch(log) {
  return /not cached|failed to download|network/i.test(log) ||
    /failed to open input file .*tectonic-format|tectonic-format-latex\.tex/i.test(log) ||
    /File `[^']+\.(sty|cls|def|fd|tfm|pfb|vf|otf|ttf)' not found/i.test(log) ||
    /not loadable: Metric \(TFM\) file/i.test(log) ||
    /unable to generate PK font/i.test(log) ||
    /Could not locate a virtual\/physical font/i.test(log) ||
    /physical" font for PDF output/i.test(log);
}

function runTectonic(tex, onlyCached, dirs) {
  const cache = (dirs && dirs.cacheDir) || cacheDir;
  const work = (dirs && dirs.workDir) || workDir;
  const bin = (dirs && dirs.bin) || tectonic;
  return new Promise((resolve, reject) => {
    let input;
    try {
      input = saveTex(work, tex);
    } catch (err) {
      reject(err);
      return;
    }
    const args = ["--untrusted", "--color", "never", "-r", "0", "-Z", "continue-on-errors", "--outdir", work, input];
    if (onlyCached) {
      args.splice(5, 0, "--only-cached");
    }
    const started = process.hrtime.bigint();
    fs.mkdirSync(cache, { recursive: true });
    const child = spawn(bin, args, {
      cwd: work,
      env: Object.assign({}, process.env, {
        TECTONIC_CACHE_DIR: cache,
        FONTCONFIG_FILE: path.join(root, "vendor", "tectonic", "fonts.conf"),
      }),
      windowsHide: true,
    });
    let log = "";
    child.stderr.on("data", (chunk) => {
      log += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill();
    }, 180000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const pdfPath = path.join(work, "main.pdf");
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (code === 0 && fs.existsSync(pdfPath)) {
        resolve({ pdf: fs.readFileSync(pdfPath), ms: ms });
        return;
      }
      const error = new Error("Tectonic exited with code " + code);
      error.log = presentLog(log) || error.message;
      error.cachedMiss = onlyCached && needsBundleFetch(log);
      reject(error);
    });
  });
}

let compileDirs = null;

function setCompileDirs(dirs) {
  compileDirs = dirs;
}

function documentBodyIsEmpty(tex) {
  const source = String(tex || "");
  const begin = source.indexOf("\\begin{document}");
  const end = source.lastIndexOf("\\end{document}");
  const body = begin < 0
    ? source
    : source.slice(begin + "\\begin{document}".length, end < begin ? source.length : end);
  return body.replace(/%[^\n]*/g, "").trim() === "";
}

function ensurePage(tex) {
  if (!documentBodyIsEmpty(tex)) {
    return tex;
  }
  const marker = "\\null\n";
  const end = tex.lastIndexOf("\\end{document}");
  if (end < 0) {
    return String(tex || "").replace(/\s*$/, "\n") + marker;
  }
  return tex.slice(0, end) + marker + tex.slice(end);
}

function compile(tex, dirs) {
  const prepared = ensurePage(ensurePackages(tex));
  const chosen = dirs || compileDirs;
  const job = chain.then(() =>
    runTectonic(prepared, true, chosen).catch((err) => {
      if (!err.cachedMiss) {
        throw err;
      }
      return runTectonic(prepared, false, chosen);
    })
  );
  chain = job.then(
    () => {},
    () => {}
  );
  return job;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("The prompt is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function requestCompletion(messages, maxTokens) {
  const model = process.env.OPENAI_MODEL || "gpt-4.1";
  const payload = {
    model: model,
    max_completion_tokens: maxTokens || 4000,
    messages: messages,
  };
  if (/^(gpt-6|gpt-5|o\d)/.test(model)) {
    payload.reasoning_effort = "none";
  }
  const body = JSON.stringify(payload);
  const started = Date.now();
  console.log("generate: asking " + model);
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: "api.openai.com",
      path: "/v1/chat/completions",
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    }, (upstream) => {
      const chunks = [];
      upstream.on("data", (chunk) => chunks.push(chunk));
      upstream.on("end", () => {
        console.log("generate: done in " + (Date.now() - started) + "ms status " + upstream.statusCode);
        resolve({
          statusCode: upstream.statusCode,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });
      upstream.on("error", reject);
    });
    req.setTimeout(45000, () => {
      req.destroy(new Error("The model did not respond. Try the prompt again."));
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function streamGeneration(messages, res, maxTokens) {
  const result = await requestCompletion(messages, maxTokens);
  if (result.statusCode !== 200) {
    const safe = result.body.replace(/sk-[A-Za-z0-9_\-]+/g, "[key]").slice(0, 500);
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(safe || "The model request failed.");
    return;
  }
  const json = JSON.parse(result.body);
  const text = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text || "");
}

function labelsPath() {
  return path.join(sourcesDir, "labels.json");
}

function readLabels() {
  if (!fs.existsSync(labelsPath())) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(labelsPath(), "utf8"));
  } catch (err) {
    return {};
  }
}

function writeLabels(labels) {
  fs.mkdirSync(sourcesDir, { recursive: true });
  fs.writeFileSync(labelsPath(), JSON.stringify(labels));
}

function rememberLabel(key, label) {
  const labels = readLabels();
  labels[key] = String(label || key);
  writeLabels(labels);
}

function previewFile(name) {
  let decoded = String(name || "");
  try {
    decoded = decodeURIComponent(decoded);
  } catch (err) {
    decoded = String(name || "");
  }
  const clean = decoded.replace(/[^\w.-]+/g, "_").replace(/^\.+/, "").slice(0, 120);
  if (!clean) {
    return null;
  }
  return path.join(previewDir, clean + ".pdf");
}

function loadLibrary(only) {
  const library = {};
  const allow = Array.isArray(only)
    ? only.map((key) => String(key || "").toLowerCase())
    : null;
  if (!fs.existsSync(sourcesDir)) {
    return library;
  }
  const labels = readLabels();
  fs.readdirSync(sourcesDir).forEach((name) => {
    const full = path.join(sourcesDir, name);
    if (!fs.statSync(full).isFile()) {
      return;
    }
    const ext = path.extname(name).toLowerCase();
    const key = path.basename(name, ext);
    if (key === "opened" || !/^[\w.-]+$/.test(key)) {
      return;
    }
    if (allow && allow.indexOf(key.toLowerCase()) < 0) {
      return;
    }
    const label = labels[key] || "";
    if (ext === ".pdf") {
      library[key] = { text: extractPdfText(fs.readFileSync(full)), label: label };
    } else if (ext === ".txt" || ext === ".md" || ext === ".tex") {
      library[key] = { text: fs.readFileSync(full, "utf8"), label: label };
    }
  });
  return library;
}

function findSourceFile(key) {
  const clean = String(key || "").trim();
  if (!/^[\w.-]+$/.test(clean) || clean.includes("..") || clean.toLowerCase() === "opened") {
    return null;
  }
  if (!fs.existsSync(sourcesDir)) {
    return null;
  }
  const names = fs.readdirSync(sourcesDir);
  const found = names.find((name) => {
    const ext = path.extname(name).toLowerCase();
    if (ext !== ".pdf" && ext !== ".txt" && ext !== ".md" && ext !== ".tex") {
      return false;
    }
    return path.basename(name, ext).toLowerCase() === clean.toLowerCase();
  });
  return found ? path.join(sourcesDir, found) : null;
}

function removeSource(key) {
  const full = findSourceFile(key);
  if (!full) {
    return null;
  }
  fs.unlinkSync(full);
  const labels = readLabels();
  delete labels[path.basename(full, path.extname(full))];
  writeLabels(labels);
  return path.basename(full);
}

function renameSource(from, to) {
  const current = findSourceFile(from);
  if (!current) {
    const err = new Error("That source is not loaded.");
    err.status = 404;
    throw err;
  }
  const ext = path.extname(current).toLowerCase();
  const next = safeSourceName(to, "file" + ext);
  if (!next || path.basename(next, ext).toLowerCase() === "opened") {
    const err = new Error("Use a cite key such as Lewis2008.");
    err.status = 400;
    throw err;
  }
  const dest = path.join(sourcesDir, next);
  if (fs.existsSync(dest) && path.resolve(dest).toLowerCase() !== path.resolve(current).toLowerCase()) {
    const err = new Error("A source named " + path.basename(next, ext) + " is already loaded.");
    err.status = 409;
    throw err;
  }
  if (path.resolve(dest).toLowerCase() !== path.resolve(current).toLowerCase()) {
    fs.renameSync(current, dest);
  } else if (path.basename(current) !== path.basename(dest)) {
    const temp = current + ".renaming";
    fs.renameSync(current, temp);
    fs.renameSync(temp, dest);
  }
  const labels = readLabels();
  const previous = path.basename(current, ext);
  const nextKey = path.basename(next, ext);
  if (labels[previous]) {
    labels[nextKey] = labels[previous];
    if (previous !== nextKey) {
      delete labels[previous];
    }
    writeLabels(labels);
  }
  return next;
}

function safeSourceName(key, filename) {
  const cleanKey = String(key || "").trim();
  if (!/^[\w.-]+$/.test(cleanKey) || cleanKey.includes("..")) {
    return null;
  }
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (ext !== ".pdf" && ext !== ".txt" && ext !== ".md" && ext !== ".tex") {
    return null;
  }
  return cleanKey + ext;
}

async function judgeWithModel(sentence, quote) {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }
  const result = await requestCompletion(judgeMessages(sentence, quote), 180);
  if (result.statusCode !== 200) {
    return null;
  }
  const json = JSON.parse(result.body);
  const text = json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  return parseVerdict(text);
}

async function completeImport(messages) {
  const result = await requestCompletion(messages, 8000);
  if (result.statusCode !== 200) {
    throw new Error("The model could not convert that PDF.");
  }
  const json = JSON.parse(result.body);
  return json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content || "";
}

function readBuffer(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("That file is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    const type = types[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

function handleRequest(req, res) {
  if (req.method === "POST" && req.url === "/generate") {
    readBody(req, 1000000)
      .then((raw) => {
        let payload;
        try {
          payload = JSON.parse(raw || "{}");
        } catch (err) {
          res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Type a prompt first.");
          return null;
        }
        const prepared = prepareGeneration(payload, process.env.OPENAI_API_KEY || "");
        if (prepared.error) {
          res.writeHead(prepared.status, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(prepared.error);
          return null;
        }
        return streamGeneration(prepared.messages, res, prepared.maxTokens);
      })
      .catch((err) => {
        if (res.headersSent || res.writableEnded) {
          res.end();
          return;
        }
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err.message || "Could not read the prompt.");
      });
    return;
  }

  if (req.method === "POST" && req.url === "/compile") {
    const projectName = req.headers["x-project-name"] || "";
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      compile(Buffer.concat(chunks).toString("utf8"))
        .then((result) => {
          const saved = previewFile(projectName);
          if (saved) {
            fs.mkdirSync(previewDir, { recursive: true });
            fs.writeFileSync(saved, result.pdf);
          }
          res.writeHead(200, {
            "Content-Type": "application/pdf",
            "X-Compile-Ms": String(Math.round(result.ms)),
          });
          res.end(result.pdf);
        })
        .catch((err) => {
          const status = err.log ? 422 : 500;
          res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(err.log || err.message || String(err));
        });
    });
    return;
  }

  if (req.method === "POST" && req.url === "/check") {
    readBody(req, 5000000)
      .then(async (raw) => {
        let payload;
        try {
          payload = JSON.parse(raw || "{}");
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ error: "The check request was not valid." }));
          return;
        }
        res.writeHead(200, {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        if (res.socket) {
          res.socket.setNoDelay(true);
        }
        res.write(JSON.stringify({ phase: "reading" }) + "\n");
        await new Promise(function (resolve) {
          setImmediate(resolve);
        });
        const library = loadLibrary(payload.sources);
        const results = await checkCitations(payload.tex || "", library, judgeWithModel, async function (event) {
          res.write(JSON.stringify(event) + "\n");
          await new Promise(function (resolve) {
            setTimeout(resolve, event.phase === "result" ? 140 : 60);
          });
        });
        res.write(JSON.stringify({ phase: "done", total: results.length }) + "\n");
        res.end();
      })
      .catch((err) => {
        if (res.headersSent || res.writableEnded) {
          res.end();
          return;
        }
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: err.message || "The check failed." }));
      });
    return;
  }

  const requestPath = req.url.split("?")[0];

  if (req.method === "GET" && requestPath === "/preview") {
    const name = new URL(req.url, "http://127.0.0.1").searchParams.get("name") || "";
    const saved = previewFile(name);
    if (!saved || !fs.existsSync(saved)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No PDF yet.");
      return;
    }
    res.writeHead(200, { "Content-Type": "application/pdf", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(saved));
    return;
  }

  if (req.method === "GET" && (requestPath === "/sources/file" || requestPath === "/sources/text")) {
    const key = new URL(req.url, "http://127.0.0.1").searchParams.get("key") || "";
    const full = findSourceFile(key);
    if (!full) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("That source is not loaded.");
      return;
    }
    if (requestPath === "/sources/text") {
      const ext = path.extname(full).toLowerCase();
      const text = ext === ".pdf" ? extractPdfText(fs.readFileSync(full)) : fs.readFileSync(full, "utf8");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(text);
      return;
    }
    const ext = path.extname(full).toLowerCase();
    const type = ext === ".pdf" ? "application/pdf" : "text/plain; charset=utf-8";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(fs.readFileSync(full));
    return;
  }

  if (req.method === "GET" && requestPath === "/sources") {
    const sources = [];
    if (fs.existsSync(sourcesDir)) {
      const labels = readLabels();
      fs.readdirSync(sourcesDir).forEach((name) => {
        const full = path.join(sourcesDir, name);
        if (!fs.statSync(full).isFile()) {
          return;
        }
        const ext = path.extname(name).toLowerCase();
        const key = path.basename(name, ext);
        if (key === "opened" || !/^[\w.-]+$/.test(key)) {
          return;
        }
        if (ext === ".pdf" || ext === ".txt" || ext === ".md" || ext === ".tex") {
          sources.push({ key: key, file: name, label: labels[key] || name });
        }
      });
    }
    sources.sort((a, b) => a.key.localeCompare(b.key));
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ sources: sources }));
    return;
  }

  if (req.method === "DELETE" && requestPath === "/sources") {
    const key = new URL(req.url, "http://127.0.0.1").searchParams.get("key") || "";
    const removed = removeSource(key);
    if (!removed) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("That source is not loaded.");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(removed);
    return;
  }

  if (req.method === "POST" && requestPath === "/sources/rename") {
    readBody(req, 100000)
      .then((raw) => {
        const payload = JSON.parse(raw || "{}");
        const renamed = renameSource(payload.from, payload.to);
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(renamed);
      })
      .catch((err) => {
        const status = err.status || 400;
        res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err.message || "Could not rename that source.");
      });
    return;
  }

  if (req.method === "POST" && requestPath === "/cite-keys") {
    readBody(req, 5000000)
      .then((raw) => {
        const payload = JSON.parse(raw || "{}");
        const keys = [];
        findCitations(payload.tex || "").forEach((cite) => {
          if (keys.indexOf(cite.key) === -1) {
            keys.push(cite.key);
          }
        });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ keys: keys }));
      })
      .catch(() => {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "The cite list was not valid." }));
      });
    return;
  }

  if (req.method === "POST" && requestPath === "/sources") {
    const posted = new URL(req.url, "http://127.0.0.1");
    const savedName = safeSourceName(
      posted.searchParams.get("key") || req.headers["x-cite-key"],
      posted.searchParams.get("name") || req.headers["x-filename"]
    );
    if (!savedName) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Name the file with a cite key, such as weather.pdf.");
      return;
    }
    readBuffer(req, 20000000)
      .then((data) => {
        fs.mkdirSync(sourcesDir, { recursive: true });
        fs.writeFileSync(path.join(sourcesDir, savedName), data);
        const savedKey = path.basename(savedName, path.extname(savedName));
        rememberLabel(savedKey, posted.searchParams.get("name") || savedName);
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(savedName);
      })
      .catch((err) => {
        if (res.headersSent || res.writableEnded) {
          res.end();
          return;
        }
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err.message || "Could not save that file.");
      });
    return;
  }

  if (req.method === "POST" && req.url === "/import-pdf") {
    readBuffer(req, 20000000)
      .then(async (data) => {
        const extracted = extractPdfText(data).trim();
        if (!extracted) {
          res.writeHead(422, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("No text could be read from that PDF.");
          return;
        }
        fs.mkdirSync(sourcesDir, { recursive: true });
        fs.writeFileSync(path.join(sourcesDir, "opened.txt"), extracted, "utf8");
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(draftLatex(extracted));
      })
      .catch((err) => {
        if (res.headersSent || res.writableEnded) {
          res.end();
          return;
        }
        const status = err.status || 500;
        res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err.message || "Could not turn that PDF into LaTeX.");
      });
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("method not allowed");
    return;
  }

  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  const requested = urlPath === "/" ? "/index.html" : urlPath;
  const file = path.resolve(root, "." + requested);
  if (!insideRoot(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("not found");
    return;
  }
  if (req.method === "HEAD") {
    res.writeHead(200, { "Content-Type": types[path.extname(file).toLowerCase()] || "application/octet-stream" });
    res.end();
    return;
  }
  sendFile(res, file);
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  server.listen(port, "127.0.0.1", () => {
    console.log("Editor at http://127.0.0.1:" + port);
  });
}

module.exports = { compile, saveTex, server, setCompileDirs, handleRequest };
