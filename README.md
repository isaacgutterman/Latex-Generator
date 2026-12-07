# Draft

Draft is a local LaTeX editor for writing in the file itself. You describe a change, or type it, and the edit lands at the cursor or selection. A compiled PDF sits beside the source. The same screen checks a cited sentence against a source you already have, shows a verbatim passage, and says whether that passage supports the sentence.

## Summary

The editor is a browser page served from this folder. Generation uses the OpenAI API and only replaces the selected span, or inserts at the cursor, then adds any `\usepackage` line the new LaTeX needs. Compile is a separate step. By default the PDF does not rebuild on every keystroke.

Citation checking reads `\cite{key}` and author-year citations such as `(Beam and Kohane, 2018)`. It uses only the sources attached to the open document. A file named for the paper, or a PDF whose title and author line match the citation, can be linked without renaming the file to the cite key. The check returns a passage from that source. A local comparison catches clear mismatches, such as a sentence that says "every time" when the source says "25 percent." If that comparison is not enough, the model may judge the passage. When the check is unsure, it does not invent a quote.

Each document keeps its own source list, its last compiled PDF, and its last quote check. Those do not carry over when you open a different document.

## Repository layout

- `editor/` is the application: the page, the local server, generation, compilation, and the citation check.
- `editor/vendor/tectonic/tectonic.exe` is the Windows build of [Tectonic](https://tectonic-typesetting.github.io/) used to compile.
- `editor/fixtures/` holds small `.tex` files used by the compile tests.
- `editor/*.test.js` are the tests.
- `sources/weather.txt` is the source attached to the two home-page examples.
- `journals/` holds the course journals that describe the problem and the work.
- `.env` is local and not committed. It holds the API key.

Generated files stay on this machine and are not part of the submission: `previews/` (last PDF for each document), `sources/opened.txt` (text extracted while importing a PDF), `sources/labels.json`, and `sources/*.pdf`.

## Setup

Requirements:

- Windows, because the included compiler binary is `tectonic.exe`
- Node.js
- Python 3 with [PyPDF2](https://pypi.org/project/PyPDF2/) (`pip install PyPDF2`), used to read text out of PDFs
- A network connection the first time a document needs TeX packages that are not already cached

Create a `.env` file in the project folder:

```
OPENAI_API_KEY=your-key
```

The default model is `gpt-4.1`. Set `OPENAI_MODEL` in the same file to use another chat model. Restart the server after changing `.env`. Generation and the optional citation judgment need the key. Opening files, compiling, and the local part of the citation check do not.

Start the editor:

```bash
node editor/serve.js
```

Open http://127.0.0.1:4173. The home page lists documents saved in this browser, plus two examples. **New document**, **Open .tex**, and **Open PDF** start a draft. **Compile** builds the PDF. **Input sources** attaches PDFs or text files to the document you have open. **Check quotes** runs the citation check for those sources only.

The first compile can download packages and take longer. Later compiles of a small file are one Tectonic pass.

## Testing

These were run with Node on this machine:

```bash
node editor/buffer.test.js
node editor/highlight.test.js
node editor/complete.test.js
node editor/context.test.js
node editor/generate.test.js
node editor/packages.test.js
node editor/check.test.js
node editor/stack.test.js
```

They cover in-place edits, highlighting, command completion, sentence-context scoring, generation cleanup and package insertion, and the citation check. The citation tests include a supported quote, a rate mismatch ("every time" against "25 percent"), a citation whose file name is not the cite key, and skipping citations that do not belong to the loaded sources. `stack.test.js` compiles the fixture documents with Tectonic. A file that uses math receives `lmodern`, and a proof receives `amsthm`.

The home page, per-document source lists, and per-document PDF and quote-check panels were exercised in the browser against the local server. Those flows are not covered by the Node tests.

## Limitations

- The compiler binary is Windows-only.
- Document history, the source list for each document, and the saved quote-check panel live in the browser's local storage. They do not move to another computer or another browser.
- Matching a source to a citation is a heuristic. It uses the cite key, words in the file name, the reference title, and the author and year. It can miss a match, or attach the wrong file when several sources look similar.
- The local support check is limited to rates, a few opposite word pairs, and overlapping wording. Other judgments depend on the model, and a weak match stays unsure with no invented quote.
- **Open source** shows the extracted text with the passage marked. **Open PDF** goes to that page. It does not highlight the passage inside the PDF viewer.
- **Open PDF** for a draft follows the PDF's text layer. Wording errors that are already in that layer stay in the `.tex` file, and the layout is a plain draft rather than a copy of the original pages.
- Removing a source detaches it from the current document. The file can remain in `sources/` if you attached it.

## Next steps

- Match citations through a real bibliography instead of the file name and the first page.
- Highlight the quoted passage inside the PDF, not only in the extracted text.
- Keep documents somewhere other than one browser, so the same draft opens on another machine.
- Ship a Tectonic build for macOS and Linux.
- Let the citation check explain a mismatch in more cases without sending the whole source to the model.

## External work

The compiler is [Tectonic](https://tectonic-typesetting.github.io/), an open-source TeX engine. PDF text extraction uses [PyPDF2](https://pypi.org/project/PyPDF2/). Generation and optional citation judgments call the OpenAI chat completions API. The rest of the editor was written for this course. No tutorial project was copied into the repository.
