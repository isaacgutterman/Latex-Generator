const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const root = __dirname;
const tectonic = path.join(root, "vendor", "tectonic", "tectonic.exe");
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

function runTectonic(tex, onlyCached) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(workDir, { recursive: true });
    const input = path.join(workDir, "main.tex");
    fs.writeFileSync(input, tex, "utf8");
    const args = ["--untrusted", "--color", "never", "-r", "0", "-Z", "continue-on-errors", "--outdir", workDir, input];
    if (onlyCached) {
      args.splice(5, 0, "--only-cached");
    }
    const started = process.hrtime.bigint();
    const child = spawn(tectonic, args, {
      cwd: workDir,
      env: Object.assign({}, process.env, { TECTONIC_CACHE_DIR: cacheDir }),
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
      const pdfPath = path.join(workDir, "main.pdf");
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (code === 0 && fs.existsSync(pdfPath)) {
        resolve({ pdf: fs.readFileSync(pdfPath), ms: ms });
        return;
      }
      const error = new Error("Tectonic exited with code " + code);
      error.log = log || error.message;
      error.cachedMiss = onlyCached && /not cached|failed to download|network/i.test(log);
      reject(error);
    });
  });
}

function compile(tex) {
  const job = chain.then(() =>
    runTectonic(tex, true).catch((err) => {
      if (!err.cachedMiss) {
        throw err;
      }
      return runTectonic(tex, false);
    })
  );
  chain = job.then(
    () => {},
    () => {}
  );
  return job;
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
          res.writeHead(422, { "Content-Type": "text/plain; charset=utf-8" });
          res.end(err.log || String(err));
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

module.exports = { compile, server };
