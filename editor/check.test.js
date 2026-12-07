const assert = require("assert");
const {
  findCitations,
  checkCitations,
  localVerdict,
  judgeMessages,
  parseVerdict,
  extractPdfText,
  draftLatex,
  importMessages,
  texFromPdf,
} = require("./check");

const tex = [
  "\\documentclass{article}",
  "\\begin{document}",
  "Rain falls on the coast every time \\cite{weather}.",
  "% The harbor is closed \\cite{skipme}.",
  "Noted \\cite{weather,tides}.",
  "\\end{document}",
  "",
].join("\n");

async function main() {
  const cites = findCitations(tex);
assert.deepStrictEqual(cites.map(function (cite) { return cite.key; }), ["weather", "weather", "tides"]);
assert.strictEqual(cites[0].claim, "Rain falls on the coast every time.");
assert.ok(cites[0].sentence.includes("\\cite{weather}"));
assert.ok(!cites.some(function (cite) { return cite.key === "skipme"; }));

const authorYear = findCitations("\\begin{document}\nHumor differs (Lewis et al. 2008). Kuipers (2012; 2013) agrees.\n\\end{document}\n");
assert.deepStrictEqual(authorYear.map(function (cite) { return cite.key; }), ["Lewis2008", "Kuipers2012", "Kuipers2013"]);
const hidden = findCitations("% hidden (Lewis et al. 2008).\n");
assert.strictEqual(hidden.length, 0);
const commented = "Real rain \\cite{weather}. % not this \\cite{other}";
assert.deepStrictEqual(findCitations(commented).map(function (cite) { return cite.key; }), ["weather"]);

const source = [
  "Rain falls on the coast 25 percent of the time.",
  "",
  "The harbor is closed on Sundays.",
].join("\n");

const checked = await checkCitations(
  "\\begin{document}\nRain falls on the coast every time \\cite{weather}.\n\\end{document}\n",
  { weather: source }
);
assert.strictEqual(checked.length, 1);
assert.strictEqual(checked[0].verdict, "unsupported");
assert.strictEqual(checked[0].quote, "Rain falls on the coast 25 percent of the time.");
assert.ok(source.includes(checked[0].quote));
assert.ok(!checked[0].quote.includes("harbor"));

const partial = await checkCitations(
  "\\begin{document}\nRain falls on the coast every time \\cite{weather}. Humor differs (Lewis et al. 2008).\n\\end{document}\n",
  { weather: source }
);
assert.strictEqual(partial.length, 1);
assert.strictEqual(partial[0].key, "weather");
assert.strictEqual(partial[0].verdict, "unsupported");
assert.ok(partial[0].quote.includes("25 percent"));

const fromOtherFile = await checkCitations(
  "\\begin{document}\nRain falls on the coast every time (Lewis et al. 2008).\n\\end{document}\n",
  { opened: source }
);
assert.strictEqual(fromOtherFile.length, 0);

const byTitle = await checkCitations(
  "\\begin{document}\nThe JAMA trial found that rain falls on the coast every time (Smith 2019).\n\\end{document}\n",
  { JamaTest: source }
);
assert.strictEqual(byTitle.length, 1);
assert.strictEqual(byTitle[0].key, "Smith2019");
assert.strictEqual(byTitle[0].source, "JamaTest");
assert.strictEqual(byTitle[0].verdict, "unsupported");

const titledOnly = await checkCitations(
  "\\begin{document}\nThe JAMA trial found that rain falls on the coast every time (Smith 2019). Volcanoes erupt inland (Lee 2020).\n\\end{document}\n",
  { JamaTest: source }
);
assert.deepStrictEqual(titledOnly.map(function (item) { return item.key; }), ["Smith2019"]);

const byAuthor = await checkCitations(
  "\\begin{document}\nScreening cut deaths every time (Smith 2019).\n\\end{document}\n",
  { JamaTest: "Smith 2019\nScreening cut deaths 25 percent of the time.\n" }
);
assert.strictEqual(byAuthor.length, 1);
assert.strictEqual(byAuthor[0].source, "JamaTest");
assert.strictEqual(byAuthor[0].verdict, "unsupported");
assert.ok(byAuthor[0].quote.includes("25 percent"));

const commaDraft = [
  "\\begin{document}",
  "Machine learning performs on par with physicians every time (Beam and Kohane, 2018; Topol, 2019).",
  "Skin cancer classification is solved (Esteva et al., 2017).",
  "Beam, A. L. and Kohane, I. S. (2018). Big data and machine learning in health care.",
  "Esteva, A. (2017). Dermatologist-level classification of skin cancer.",
  "Topol, E. (2019). High-performance medicine.",
  "\\end{document}",
].join("\n");
const commaKeys = findCitations(commaDraft).map(function (item) { return item.key; });
assert.ok(commaKeys.indexOf("Beam2018") >= 0);
assert.ok(commaKeys.indexOf("Topol2019") >= 0);
assert.ok(commaKeys.indexOf("Esteva2017") >= 0);
const paper = "Big Data and Machine Learning in Health Care\nAndrew L. Beam and Isaac S. Kohane 2018\nMachine learning performs on par with physicians 25 percent of the time.\n";
const linked = await checkCitations(commaDraft, { JamaTest: paper });
assert.deepStrictEqual(linked.map(function (item) { return item.key; }), ["Beam2018"]);
assert.strictEqual(linked[0].source, "JamaTest");
assert.strictEqual(linked[0].verdict, "unsupported");

const same = await checkCitations(
  "\\begin{document}\nRain falls on the coast 25 percent of the time \\cite{weather}.\n\\end{document}\n",
  { weather: source }
);
assert.strictEqual(same[0].verdict, "supported");
assert.strictEqual(same[0].quote, "Rain falls on the coast 25 percent of the time.");

const unrelated = await checkCitations(
  "\\begin{document}\nVolcanoes erupt inland \\cite{weather}.\n\\end{document}\n",
  { weather: source }
);
assert.strictEqual(unrelated[0].verdict, "unsure");
assert.strictEqual(unrelated[0].quote, "");

const missing = await checkCitations(
  "\\begin{document}\nRain falls \\cite{absent}.\n\\end{document}\n",
  {}
);
assert.strictEqual(missing.length, 0);

const folded = await checkCitations(
  "\\begin{document}\nRain falls on the coast every time \\cite{Weather}.\n\\end{document}\n",
  { weather: source }
);
assert.strictEqual(folded.length, 1);
assert.strictEqual(folded[0].source, "weather");
assert.strictEqual(folded[0].verdict, "unsupported");

assert.strictEqual(localVerdict("it happened every time", "it happens 25 percent of the time").verdict, "unsupported");
assert.strictEqual(localVerdict("the harbor is open on Sundays", "The harbor is closed on Sundays.").verdict, "unsupported");

const messages = judgeMessages("it happened every time", "it happens 25 percent of the time");
assert.ok(messages[0].content.includes("unsupported"));
assert.ok(messages[1].content.includes("25 percent"));
assert.strictEqual(parseVerdict("unsupported The rate differs.").verdict, "unsupported");

const pdf = [
  "%PDF-1.1",
  "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
  "2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj",
  "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj",
  "4 0 obj << /Length 44 >> stream",
  "BT (Rain falls 25 percent of the time.) Tj ET",
  "endstream endobj",
  "trailer << /Root 1 0 R >>",
  "%%EOF",
  "",
].join("\n");
assert.ok(extractPdfText(pdf).includes("Rain falls 25 percent of the time."));

const drafted = draftLatex("Cost is $12$ & 5%.\fNext page");
assert.ok(drafted.includes("\\documentclass{article}"));
assert.ok(drafted.includes("\\$12\\$"));
assert.ok(drafted.includes("\\&"));
assert.ok(drafted.includes("\\%"));
assert.ok(drafted.includes("\\newpage"));
assert.ok(drafted.includes("Next page"));
assert.ok(drafted.indexOf("\\end{document}") > drafted.indexOf("Next page"));

const ending = draftLatex("Opening paragraph of the book.\f\nMiddle of the book stays here.\fClosing paragraph of the book.");
assert.ok(ending.includes("Opening paragraph of the book."));
assert.ok(ending.includes("Middle of the book stays here."));
assert.ok(ending.includes("Closing paragraph of the book."));
assert.ok(ending.indexOf("Closing paragraph") > ending.indexOf("Middle of the book"));
assert.strictEqual((ending.match(/\\end\{document\}/g) || []).length, 1);

const plain = await texFromPdf(pdf);
assert.ok(plain.includes("Rain falls 25 percent of the time."));
assert.ok(plain.includes("\\begin{document}"));

const rebuilt = await texFromPdf(pdf, async function () {
  return "```latex\n\\documentclass{article}\n\\begin{document}\nRain falls.\n\\end{document}\n```";
});
assert.ok(rebuilt.includes("Rain falls."));
assert.ok(!rebuilt.includes("```"));

const fallback = await texFromPdf(pdf, async function () {
  throw new Error("offline");
});
assert.ok(fallback.includes("Rain falls 25 percent of the time."));

const importPrompt = importMessages("Rain falls.");
assert.ok(importPrompt[0].content.includes("\\documentclass{article}"));
assert.ok(importPrompt[1].content.includes("Rain falls."));
}

main().then(function () {
  console.log("check passed");
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});
