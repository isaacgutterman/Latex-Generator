const assert = require("assert");
const { commandToken, suggestCommands, applyCompletion, pairEdit, pairDelete } = require("./complete");

const dollars = pairEdit("The cost is ", 12, 12, "$");
assert.strictEqual(dollars.text, "The cost is $$");
assert.strictEqual(dollars.cursor, 13);

const skipped = pairEdit(dollars.text, dollars.cursor, dollars.cursor, "$");
assert.strictEqual(skipped.text, dollars.text);
assert.strictEqual(skipped.cursor, dollars.cursor + 1);

const braces = pairEdit("", 0, 0, "{");
assert.strictEqual(braces.text, "{}");
assert.strictEqual(braces.cursor, 1);
assert.strictEqual(pairEdit(braces.text, 1, 1, "}").cursor, 2);

const display = pairEdit("\\", 1, 1, "[");
assert.strictEqual(display.text, "\\[\\]");
assert.strictEqual(display.cursor, 2);
assert.strictEqual(pairEdit("\\\\", 2, 2, "["), null);

const escaped = pairEdit("\\", 1, 1, "$");
assert.strictEqual(escaped, null);
assert.strictEqual(pairEdit("\\", 1, 1, "{"), null);

assert.deepStrictEqual(pairDelete("{}", 1, 1), { text: "", cursor: 0 });
assert.deepStrictEqual(pairDelete("\\[\\]", 2, 2), { text: "", cursor: 0 });
assert.strictEqual(pairDelete("$12$", 3, 3), null);

const hits = suggestCommands("sec");
assert.deepStrictEqual(hits, ["section"]);
const nested = suggestCommands("sub");
assert.ok(nested.includes("subsection"));
assert.ok(nested.includes("subsubsection"));
assert.ok(!nested.includes("begin"));
assert.strictEqual(suggestCommands("s")[0], "section");
assert.deepStrictEqual(suggestCommands("hkdhkh"), []);
assert.deepStrictEqual(suggestCommands(""), []);

const token = commandToken("\\sec", 4);
assert.deepStrictEqual(token, { start: 0, end: 4, prefix: "sec" });
const done = applyCompletion("\\sec", token, "section");
assert.strictEqual(done.text, "\\section");
assert.strictEqual(done.cursor, 8);

const middle = commandToken("see \\sub now", 8);
assert.strictEqual(middle.prefix, "sub");
assert.strictEqual(applyCompletion("see \\sub now", middle, "subsection").text, "see \\subsection now");
assert.strictEqual(commandToken("% \\sec", 6), null);
assert.strictEqual(commandToken("\\\\sec", 5), null);

console.log("complete check passed");
