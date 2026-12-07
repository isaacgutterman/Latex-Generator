const assert = require("assert");
const { cleanLatex, previewLatex, applyGeneration, generationMessages, prepareGeneration, landGeneration } = require("./generate");

assert.strictEqual(cleanLatex("```latex\n$2+2$\n```"), "$2+2$");
assert.strictEqual(cleanLatex("\\section{Notes}"), "\\section{Notes}");
assert.strictEqual(previewLatex("```latex"), "");
assert.strictEqual(previewLatex("```latex\n\\emph{hi}"), "\\emph{hi}");

const inserted = applyGeneration("Cost:  dollars.", 6, 6, "$12$");
assert.strictEqual(inserted.text, "Cost: $12$ dollars.");
assert.strictEqual(inserted.cursor, 10);

const replaced = applyGeneration("The cost is high.", 12, 16, "$12$");
assert.strictEqual(replaced.text, "The cost is $12$.");
assert.strictEqual(replaced.cursor, 16);

const messages = generationMessages("a short proof of the claim", "Before ", " after", "");
assert.strictEqual(messages[0].role, "system");
assert.ok(messages[0].content.includes("as much LaTeX as the instruction needs"));
assert.ok(messages[0].content.includes("Use proof, theorem, align"));
assert.ok(messages[1].content.includes("a short proof of the claim"));
assert.ok(messages[1].content.includes("Before "));
assert.ok(messages[1].content.includes("nothing is selected"));

const selected = generationMessages("make this bold", "A ", " B", "word");
assert.ok(selected[1].content.includes("Selected text to replace:\nword"));

assert.strictEqual(prepareGeneration({ prompt: "  " }, "sk-test").status, 400);
assert.strictEqual(prepareGeneration({ prompt: "write $x$" }, "").status, 503);
const ready = prepareGeneration({ prompt: "write $x$", before: "A", after: "B", selected: "" }, "sk-test");
assert.strictEqual(ready.status, 200);
assert.ok(ready.messages[1].content.includes("write $x$"));
assert.strictEqual(ready.maxTokens, 4000);
assert.ok(!JSON.stringify(ready).includes("sk-test"));

const sentence = prepareGeneration({
  mode: "sentence",
  prompt: "Continue from the end of the current paragraph.",
  before: "[weight 1.00]\nThe cost is twelve dollars",
  after: "",
  selected: "",
}, "sk-test");
assert.strictEqual(sentence.status, 200);
assert.strictEqual(sentence.maxTokens, 80);
assert.ok(sentence.messages[0].content.includes("at most one sentence"));
assert.ok(sentence.messages[0].content.includes("compute the result"));
assert.ok(sentence.messages[1].content.includes("[weight 1.00]"));
assert.ok(!sentence.messages[0].content.includes("as much LaTeX as the instruction needs"));
assert.ok(messages[0].content.includes("only \\usepackage{name} lines"));

const draft = "\\documentclass{article}\n\\begin{document}\n\n\\end{document}\n";
const at = draft.indexOf("\\end{document}");
const named = landGeneration(draft, at, at, "amsmath\namssymb\namsthm\n");
assert.ok(named.text.includes("\\usepackage{amsmath}\n\\usepackage{amssymb}\n\\usepackage{amsthm}\n\\begin{document}"));
assert.ok(!named.text.split("\\begin{document}")[1].includes("amsmath"));

const listed = landGeneration(draft, at, at, "amsmath, amssymb, and amsthm");
assert.ok(listed.text.includes("\\usepackage{amsmath}\n\\usepackage{amssymb}\n\\usepackage{amsthm}\n\\begin{document}"));
assert.ok(!listed.text.split("\\begin{document}")[1].includes("amsmath"));

const written = landGeneration(draft, at, at, "usepackage{amsmath}\nusepackage{amssymb}\n");
assert.ok(written.text.includes("\\usepackage{amsmath}\n\\usepackage{amssymb}\n\\begin{document}"));
assert.ok(!written.text.split("\\begin{document}")[1].includes("usepackage"));

const proof = landGeneration(draft, at, at, "\\begin{proof}x\\end{proof}\n\\usepackage{amsthm}\n");
assert.ok(proof.text.includes("\\begin{proof}x\\end{proof}"));
assert.ok(proof.text.indexOf("\\usepackage{amsthm}") < proof.text.indexOf("\\begin{document}"));
assert.ok(!proof.text.split("\\begin{document}")[1].includes("usepackage"));

const told = landGeneration(draft, at, at, "You will need amsmath, amssymb, and amsthm.");
assert.ok(told.text.includes("\\usepackage{amsmath}\n\\usepackage{amssymb}\n\\usepackage{amsthm}\n\\begin{document}"));
assert.ok(!told.text.split("\\begin{document}")[1].includes("need"));

const sentenceOnly = landGeneration(draft, at, at, "Rain falls on the coast.");
assert.ok(sentenceOnly.text.includes("Rain falls on the coast."));
assert.ok(!sentenceOnly.text.includes("\\usepackage"));

const loaded = "\\documentclass{article}\n\\usepackage{amsmath}\n\\begin{document}\n\n\\end{document}\n";
const again = landGeneration(loaded, loaded.indexOf("\\end{document}"), loaded.indexOf("\\end{document}"), "\\usepackage{amsmath}\n");
assert.strictEqual(again.text, loaded);

console.log("generate check passed");
