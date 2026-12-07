# Draft

Draft is a LaTeX editor that edits the file I am already in. I type, or I describe the change, and it lands at the cursor or replaces the selection. The PDF sits next to the source. A cited sentence can be checked against a source I already have, with the passage on screen.

## Summary

The editor is a local page. Ctrl+K sends the instruction to the model and inserts the LaTeX in place. Package lines go in the preamble. If I ask for the packages a math paper needs, those lines do not get printed as words on the page. Compile is a button, and it stays off while I type.

Quote checking uses only the sources attached to the open document. It reads `\cite{key}` and citations such as `(Beam and Kohane, 2018)`. A source can match by its cite key, its file name, the title in the reference list, or the author and year. The quote is a sentence copied from that file. A sentence that says "every time" is unsupported when the source says "25 percent." A weak match stays unsure and does not invent a quote.

## Repository

- `editor/` is the page, the server, and the tests.
- `editor/vendor/tectonic/tectonic.exe` is the Windows build of Tectonic that compiles the PDF.
- `editor/vendor/tectonic/fonts.conf` stops Fontconfig from scanning every font on the machine.
- `editor/fixtures/` holds the small files the compile tests use.
- `sources/weather.txt` is the source already attached to the two examples on the home page.
- `journals/` is the course writeup of the problem.
- `.env` is the API key. It is not in the repo.

`previews/`, PDFs I attach, and `sources/opened.txt` are created while the editor is running. They are not part of the submission.

## Setup

Windows, Node, and Python 3 with PyPDF2 (`pip install PyPDF2`). PyPDF2 is how the editor reads the text out of a PDF. The first compile needs a network connection, because Tectonic downloads packages and fonts it does not have yet.

Create `.env` in the project folder:

```
OPENAI_API_KEY=your-key
```

The model is `gpt-4.1` unless `.env` sets `OPENAI_MODEL`. Restart the server after changing that file. Generating LaTeX, and judging a quote the local check cannot decide, need the key. Opening a file, compiling, and the local part of the quote check do not.

```
node editor/serve.js
```

Open http://127.0.0.1:4173. The home page can start a document, open a `.tex` file, or turn a PDF into a draft. Compile builds the PDF. Input sources attaches a file to the document that is open. Check quotes runs on those sources.

## Testing

These passed:

```
node editor/buffer.test.js
node editor/highlight.test.js
node editor/complete.test.js
node editor/context.test.js
node editor/generate.test.js
node editor/packages.test.js
node editor/check.test.js
node editor/stack.test.js
```

The first six cover the edit, highlighting, tab completion, when a sentence suggestion is allowed to appear, and where a `\usepackage` line is inserted. `check.test.js` covers a quote that holds, "every time" against "25 percent", a PDF whose file name is not the cite key, and a citation that is skipped because that source was not attached. `stack.test.js` compiles with Tectonic: math that needs `lmodern`, a proof that needs `amsthm`, an empty draft, and a bold subscript.

I also used the page itself for the home page, the source list on each document, and the quote panel. Those paths are not in the Node tests.

## Limitations

- The compiler in the repo is the Windows binary.
- The document list, the sources on each document, and the last quote check live in this browser. They do not follow me to another machine.
- A citation can fail to match a file, or match the wrong one when two sources look similar.
- The local quote check only settles rates and a few opposite words. Other cases wait on the model. A weak passage stays unsure.
- Open source marks the quote in the extracted text. The PDF view goes to that page and does not mark the words inside the PDF.
- A PDF turned into TeX keeps the wording of the PDF's text layer, including its mistakes. The layout is a draft, not a copy of the original pages.
- An empty draft compiles as a blank page. Taking a source off a document does not delete the file in `sources/`.

## Next steps

Match citations from a real bibliography, mark the quoted words in the PDF itself, and keep drafts somewhere other than one browser.

## External code

The compiler is [Tectonic](https://tectonic-typesetting.github.io/). PDF text is read with [PyPDF2](https://pypi.org/project/PyPDF2/). Generation and the quote judgments the local check cannot make call the OpenAI API. I did not copy a tutorial into this repository.
