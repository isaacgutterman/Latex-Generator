const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { prepareGeneration, ensurePackages } = require("./generate");

const root = __dirname;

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
const cacheDir = path.join(root, "vendor", "tectonic", "cache");
const workDir = path.join(root, "vendor", "tectonic", "work");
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
      env: Object.assign({}, process.env, { TECTONIC_CACHE_DIR: cache }),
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
      error.log = log || error.message;
      error.cachedMiss = onlyCached && (
        /not cached|failed to download|network/i.test(log) ||
        /failed to open input file .*tectonic-format|tectonic-format-latex\.tex/i.test(log) ||
        /File `[^']+\.(sty|cls|def|fd)' not found/i.test(log)
      );
      reject(error);
    });
  });
}

let compileDirs = null;

function setCompileDirs(dirs) {
  compileDirs = dirs;
}

function compile(tex, dirs) {
  const prepared = ensurePackages(tex);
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

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    const type = types[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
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
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      compile(Buffer.concat(chunks).toString("utf8"))
        .then((result) => {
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
});

if (require.main === module) {
  server.listen(port, "127.0.0.1", () => {
    console.log("Editor at http://127.0.0.1:" + port);
  });
}

module.exports = { compile, saveTex, server, setCompileDirs };
