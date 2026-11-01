const assert = require("assert");
const { applyEdit, createHistory } = require("./buffer");

const file = "\\section{Notes}\nType here.\n";

const middle = applyEdit(file, 15, 15, "X");
assert.strictEqual(middle.text, "\\section{Notes}X\nType here.\n");
assert.strictEqual(middle.cursor, 16);
assert.strictEqual(middle.text.slice(0, 15), file.slice(0, 15));
assert.strictEqual(middle.text.slice(16), file.slice(15));

const replaced = applyEdit(file, 16, 20, "Write");
assert.strictEqual(replaced.text, "\\section{Notes}\nWrite here.\n");
assert.strictEqual(replaced.cursor, 21);
assert.strictEqual(replaced.text.slice(0, 16), file.slice(0, 16));
assert.strictEqual(replaced.text.slice(21), file.slice(20));

const cleared = applyEdit(file, 0, file.length, "");
assert.strictEqual(cleared.text, "");
assert.strictEqual(cleared.cursor, 0);

assert.throws(() => applyEdit(file, -1, 0, "a"), /outside the file/);
assert.throws(() => applyEdit(file, 3, 1, "a"), /outside the file/);

const history = createHistory();
history.push({ text: "a", start: 1, end: 1 });
history.push({ text: "ab", start: 2, end: 2 });
assert.deepStrictEqual(history.undo({ text: "abc", start: 3, end: 3 }), {
  text: "ab",
  start: 2,
  end: 2,
});
assert.deepStrictEqual(history.undo({ text: "ab", start: 2, end: 2 }), {
  text: "a",
  start: 1,
  end: 1,
});
assert.strictEqual(history.undo({ text: "a", start: 1, end: 1 }), null);
assert.deepStrictEqual(history.redo({ text: "a", start: 1, end: 1 }), {
  text: "ab",
  start: 2,
  end: 2,
});
history.push({ text: "az", start: 2, end: 2 });
assert.strictEqual(history.redo({ text: "az", start: 2, end: 2 }), null);

console.log("editor check passed");
