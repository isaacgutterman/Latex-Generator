const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { compile, saveTex, server, setCompileDirs } = require("./serve");
const { ensurePackages } = require("./generate");

const cacheDir = path.join(__dirname, "vendor", "tectonic", "cache");
const fixtures = path.join(__dirname, "fixtures");

function readFixture(name) {
  return fs.readFileSync(path.join(fixtures, name), "utf8").replace(/\r\n/g, "\n");
}

function tempWork() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tex-stack-"));
}

function dirs() {
  return { workDir: tempWork(), cacheDir: cacheDir };
}

function postCompile(port, tex) {
  return new Promise((resolve, reject) => {
    const body = Buffer.from(tex, "utf8");
    const req = http.request({
      hostname: "127.0.0.1",
      port: port,
      path: "/compile",
      method: "POST",
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": body.length,
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          ms: res.headers["x-compile-ms"],
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function main() {
  const article = readFixture("article.tex");
  const proof = readFixture("proof-missing-package.tex");
  const broken = readFixture("broken-command.tex");
  const malformed = readFixture("malformed-usepackage.tex");

  assert.ok(article.includes("\\section{Notes}"));
  assert.ok(article.includes("$12$"));
  const repaired = ensurePackages(malformed);
  assert.ok(repaired.includes("\\usepackage{amsthm}\n\\begin{document}"));
  assert.ok(repaired.includes("\\usepackage{amsthm\n"));
  assert.ok(repaired.includes("\\usepackage{not a package}"));

  const savedDir = tempWork();
  const savedPath = saveTex(savedDir, "Caf\\'e is fine.\n");
  assert.strictEqual(fs.readFileSync(savedPath, "utf8"), "Caf\\'e is fine.\n");

  const blocker = path.join(os.tmpdir(), "tex-stack-not-a-dir-" + process.pid);
  fs.writeFileSync(blocker, "not a directory");
  try {
    await assert.rejects(
      Promise.resolve().then(() => saveTex(blocker, article)),
      /Could not save main\.tex/
    );
    await assert.rejects(
      compile(article, { workDir: blocker, cacheDir: cacheDir }),
      /Could not save main\.tex/
    );
  } finally {
    fs.unlinkSync(blocker);
  }

  const goodDirs = dirs();
  const good = await compile(article, goodDirs);
  assert.strictEqual(good.pdf.slice(0, 5).toString(), "%PDF-");
  assert.ok(good.ms > 0);
  const goodSaved = fs.readFileSync(path.join(goodDirs.workDir, "main.tex"), "utf8");
  assert.ok(goodSaved.includes("\\usepackage{lmodern}"));
  assert.ok(goodSaved.includes("The cost is $12$ dollars."));

  const emptyDirs = dirs();
  const empty = [
    "\\documentclass{article}",
    "\\usepackage{bm}",
    "\\usepackage{amsmath}",
    "\\usepackage{amssymb}",
    "\\usepackage{amsthm}",
    "\\usepackage{mathtools}",
    "\\usepackage{mathrsfs}",
    "\\usepackage{enumitem}",
    "\\usepackage{hyperref}",
    "\\usepackage{geometry}",
    "\\usepackage{graphicx}",
    "\\begin{document}",
    "",
    "\\end{document}",
    "",
  ].join("\n");
  const blank = await compile(empty, emptyDirs);
  assert.strictEqual(blank.pdf.slice(0, 5).toString(), "%PDF-");
  const blankSaved = fs.readFileSync(path.join(emptyDirs.workDir, "main.tex"), "utf8");
  assert.ok(blankSaved.includes("\\null\n\\end{document}"));

  const boldDirs = dirs();
  const bold = [
    "\\documentclass{article}",
    "\\usepackage{amsmath}",
    "\\usepackage{amssymb}",
    "\\usepackage{bm}",
    "\\begin{document}",
    "\\section{Bold}",
    "The cost is $\\bm{x_{i}^{2}}$.",
    "\\end{document}",
    "",
  ].join("\n");
  const boldPdf = await compile(bold, boldDirs);
  assert.strictEqual(boldPdf.pdf.slice(0, 5).toString(), "%PDF-");

  const proofDirs = dirs();
  const proved = await compile(proof, proofDirs);
  assert.strictEqual(proved.pdf.slice(0, 5).toString(), "%PDF-");
  const proofSaved = fs.readFileSync(path.join(proofDirs.workDir, "main.tex"), "utf8");
  assert.ok(proofSaved.includes("\\usepackage{amsthm}"));
  assert.ok(proofSaved.includes("\\begin{proof}"));

  await assert.rejects(compile(broken, dirs()), (err) => {
    assert.match(err.log, /Undefined control sequence/);
    return true;
  });

  await assert.rejects(compile(malformed, dirs()), (err) => {
    assert.ok(err.log && err.log.length > 0);
    assert.ok(!/Could not save main\.tex/.test(String(err.message)));
    return true;
  });

  const httpWork = tempWork();
  setCompileDirs({ workDir: httpWork, cacheDir: cacheDir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const ok = await postCompile(port, article);
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body.slice(0, 5).toString(), "%PDF-");
    assert.ok(Number(ok.ms) > 0);

    const failed = await postCompile(port, broken);
    assert.strictEqual(failed.status, 422);
    assert.match(failed.body.toString("utf8"), /Undefined control sequence/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log("stack check passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
