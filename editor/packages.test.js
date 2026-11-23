const assert = require("assert");
const { ensurePackages, placePackages } = require("./generate");

const proof = "\\documentclass{article}\n\\begin{document}\n\\begin{proof}x\\end{proof}\n\\end{document}\n";
const fixed = ensurePackages(proof);
assert.ok(fixed.indexOf("\\usepackage{amsthm}\n\\begin{document}") >= 0);
assert.ok(fixed.indexOf("\\begin{proof}") >= 0);

const loaded = "\\documentclass{article}\n\\usepackage{amsthm}\n\\begin{document}\n\\begin{proof}x\\end{proof}\n\\end{document}\n";
assert.strictEqual(ensurePackages(loaded), loaded);

const plain = "\\documentclass{article}\n\\begin{document}\nHello.\n\\end{document}\n";
assert.strictEqual(ensurePackages(plain), plain);
assert.strictEqual(ensurePackages("\\textbf{Hi}"), "\\textbf{Hi}");

const math = "\\documentclass{article}\n\\begin{document}\n$x = \\frac{1}{2}$\n\\end{document}\n";
const withFont = ensurePackages(math);
assert.ok(withFont.indexOf("\\usepackage{lmodern}\n\\begin{document}") >= 0);
assert.ok(withFont.indexOf("$x = \\frac{1}{2}$") >= 0);
assert.strictEqual(ensurePackages("\\usepackage{lmodern}\n$x$"), "\\usepackage{lmodern}\n$x$");
assert.strictEqual(ensurePackages("\\usepackage{mathptmx}\n$x$"), "\\usepackage{mathptmx}\n$x$");

const both = ensurePackages("\\documentclass{article}\n\\begin{document}\n\\begin{align}a&=b\\end{align}\n\\begin{proof}x\\end{proof}\n\\end{document}\n");
assert.ok(both.indexOf("\\usepackage{amsmath}\n\\usepackage{amsthm}\n\\begin{document}") >= 0);

const broken = [
  "\\documentclass{article}",
  "\\usepackage{amsthm",
  "\\usepackage{}",
  "\\begin{document}",
  "\\begin{proof}x\\end{proof}",
  "\\end{document}",
  "",
].join("\n");
const repaired = ensurePackages(broken);
assert.ok(repaired.includes("\\usepackage{amsthm}\n"));
assert.ok(repaired.includes("\\usepackage{amsthm\n"));
assert.strictEqual(ensurePackages("\\usepackage[reqno]{amsthm}\n\\begin{proof}x\\end{proof}"), "\\usepackage[reqno]{amsthm}\n\\begin{proof}x\\end{proof}");

const placed = placePackages(proof);
assert.strictEqual(placed.insertedLength, "\\usepackage{amsthm}\n".length);
assert.ok(placed.insertedAt < proof.indexOf("\\begin{proof}"));

console.log("package check passed");
