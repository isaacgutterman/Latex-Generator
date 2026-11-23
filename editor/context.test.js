const assert = require("assert");
const { CONTEXT_MIN_SCORE, predictContext, tidyCompletion, repairMathDelimiters } = require("./context");

function words(count, label) {
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    parts.push(label + i);
  }
  return parts.join(" ");
}

const short = predictContext("Hello there.", 12);
assert.strictEqual(short.ready, false);
assert.ok(short.score < CONTEXT_MIN_SCORE);

const alone = words(20, "word");
const longAlone = predictContext(alone, alone.length);
assert.strictEqual(longAlone.ready, true);
assert.ok(longAlone.score >= 20);

const previous = words(20, "old");
const current = words(10, "new");
const doc = previous + "\n\n" + current;
const weighted = predictContext(doc, doc.length);
assert.strictEqual(weighted.ready, true);
assert.ok(weighted.score > 10);
assert.ok(weighted.score < 10 + 20);
assert.ok(weighted.before.indexOf("[weight 1.00]") > weighted.before.indexOf("[weight 0.50]"));
assert.ok(weighted.before.includes("new9"));
assert.ok(weighted.before.includes("old19"));

const far = words(30, "far");
const mid = words(12, "mid");
const here = words(10, "here");
const three = far + "\n\n" + mid + "\n\n" + here;
const ranked = predictContext(three, three.length);
assert.ok(ranked.before.indexOf("[weight 1.00]") > ranked.before.indexOf("[weight 0.50]"));
assert.ok(ranked.before.indexOf("[weight 0.50]") > ranked.before.indexOf("[weight 0.33]"));

const eight = words(8, "bit");
assert.strictEqual(predictContext(eight, eight.length).ready, true);
const eightPlus = words(20, "old") + "\n\n" + eight;
assert.strictEqual(predictContext(eightPlus, eightPlus.length).ready, true);

const older = words(40, "old");
const newer = words(40, "new");
const sizedDoc = older + "\n\n" + newer;
const sized = predictContext(sizedDoc, sizedDoc.length);
const blocks = sized.before.split(/\n\n/);
function excerptWords(block) {
  return block.split("\n").slice(1).join(" ").trim().split(/\s+/).length;
}
assert.ok(excerptWords(blocks[0]) < excerptWords(blocks[1]));

const commented = "% " + words(20, "word");
assert.strictEqual(predictContext(commented, commented.length).ready, false);

const followed = words(8, "bit") + "\n\n" + words(40, "later");
const notYet = predictContext(followed, words(8, "bit").length);
assert.strictEqual(notYet.ready, true);
assert.ok(notYet.after.includes("later0"));
assert.ok(!notYet.before.includes("later0"));

const solution = [
  "\\documentclass{article}",
  "\\begin{document}",
  "\\section{Notes}",
  "The cost is $12$ dollars.",
  "I am writing a solution to the equestion $x = 127 + x^2.$ To start I need to move everything to one side. From there I get $0 = x^2 -x + 127.$ Now I can solve this using the quadratice equation to get $x = $",
  "\\end{document}",
].join("\n");
const inside = solution.indexOf("$x = $") + "$x = ".length;
const atFormula = predictContext(solution, inside);
assert.strictEqual(atFormula.ready, true);
assert.strictEqual(atFormula.insideMath, true);
assert.strictEqual(atFormula.adjust, 0);
assert.ok(atFormula.paragraph.endsWith("$x ="));
const afterDollar = solution.indexOf("$x = $") + "$x = $".length;
const outside = predictContext(solution, afterDollar);
assert.strictEqual(outside.ready, true);
assert.strictEqual(outside.adjust, 1);
assert.ok(!outside.before.includes("\\end{document}"));

const middle = predictContext(alone, 5);
assert.strictEqual(middle.ready, false);

const preamble = "\\documentclass{article}\n\\begin{document}\n" + alone;
const beforeBody = predictContext(preamble, 10);
assert.strictEqual(beforeBody.ready, false);

assert.strictEqual(tidyCompletion("The cost is high", " and rising."), " and rising.");
assert.strictEqual(tidyCompletion("The cost is high.", "The cost is high."), "");
assert.strictEqual(tidyCompletion("Already done", "next line\n\nToo much"), " next line");
assert.strictEqual(tidyCompletion("The line", "```latex\ncontinues here.\n```"), " continues here.");

const doubled = "$x = \\frac{1}{2}$$";
const dropped = repairMathDelimiters(doubled, "$x = ".length, "\\frac{1}{2}$".length);
assert.strictEqual(dropped.text, "$x = \\frac{1}{2}$");

const pushedOut = "$x = $\\frac{1}{2}";
const moved = repairMathDelimiters(pushedOut, "$x = $".length, "\\frac{1}{2}".length);
assert.strictEqual(moved.text, "$x = \\frac{1}{2}$");

const open = "$x = \\frac{1}{2}";
const closed = repairMathDelimiters(open, "$x = ".length, "\\frac{1}{2}".length);
assert.strictEqual(closed.text, "$x = \\frac{1}{2}$");

const sound = "$x = \\frac{1}{2}$";
assert.strictEqual(repairMathDelimiters(sound, "$x = ".length, "\\frac{1}{2}".length).text, sound);

console.log("context check passed");
