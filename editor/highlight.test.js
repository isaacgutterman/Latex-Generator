const assert = require("assert");
const { highlightLatex } = require("./highlight");

const dollars = highlightLatex("cost $12$ here");
assert.match(dollars, /class="math-inline">\$12\$</);
assert.match(dollars, /^cost /);

const displayDollars = highlightLatex("$$a = b$$");
assert.match(displayDollars, /class="math-inline">\$\$a = b\$\$</);

const brackets = highlightLatex("\\[E = mc^2\\]");
assert.match(brackets, /class="math-display">\\\[E = mc\^2\\\]</);
assert.doesNotMatch(brackets, /math-inline/);

const comment = highlightLatex("% note\n\\section{A}");
assert.match(comment, /class="comment">% note</);
assert.match(comment, /class="command">\\section</);
assert.doesNotMatch(comment, /comment">% note\\n\\section/);

const escaped = highlightLatex("10\\% done");
assert.doesNotMatch(escaped, /class="comment"/);
assert.match(escaped, /class="command">\\%</);

const command = highlightLatex("\\begin{document}");
assert.match(command, /class="command">\\begin</);
assert.match(command, /class="brace">\{</);
assert.match(command, /class="brace">\}</);

const raw = highlightLatex("a < b & c");
assert.match(raw, /a &lt; b &amp; c/);

console.log("highlight check passed");
