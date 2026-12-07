# Draft

Draft edits a `.tex` file in place. I type, or I describe the change with Ctrl+K, and the result lands at the cursor or replaces the selection. The PDF sits next to the source. A cited sentence is checked against a source I attached, and the passage is shown on screen.

Package lines go in the preamble, including when I ask for the packages a math paper needs. Compile is a button and stays off while I type. Quote checking reads `\cite{key}` and citations such as `(Beam and Kohane, 2018)`, and it only uses sources attached to the open document. A match can come from the cite key, the file name, the reference title, or the author and year. "Every time" is unsupported when the source says "25 percent." A weak match stays unsure and does not invent a quote.

## Repository

`editor/` is the page, the server, and the tests. `editor/vendor/tectonic/` holds the Windows Tectonic binary and a Fontconfig file. `editor/fixtures/` is for the compile tests. `sources/weather.txt` is the example source. `journals/` is the course writeup. `.env` holds the API key and is not committed. `previews/`, attached PDFs, and `sources/opened.txt` are created at runtime and are not in the repo.

## Setup

Windows, Node, and Python 3 with PyPDF2 (`pip install PyPDF2`). The first compile needs a network connection so Tectonic can download packages and fonts.

Put this in `.env` in the project folder, then restart the server if you change it:

```
OPENAI_API_KEY=your-key
```

The model is `gpt-4.1` unless `OPENAI_MODEL` is set. The key is required to generate LaTeX and to judge a quote the local check cannot decide.

```
node editor/serve.js
```

Open http://127.0.0.1:4173.

## Testing

These passed: `buffer.test.js`, `highlight.test.js`, `complete.test.js`, `context.test.js`, `generate.test.js`, `packages.test.js`, `check.test.js`, and `stack.test.js`, run with `node editor/<file>`. They cover in-place edits, highlighting, tab completion, sentence suggestions, where `\usepackage` lines go, a supported quote, "every time" against "25 percent", a source whose file name is not the cite key, skipped citations, and Tectonic compiles for math, a proof, an empty draft, and a bold subscript. The home page, per-document sources, and the quote panel were checked in the browser.

## Limitations

The compiler binary is Windows-only. Documents and their sources live in this browser, not on another machine. Citation matching can miss or pick the wrong file. The local quote check only settles obvious mismatches. Open source marks the quote in extracted text, not inside the PDF. PDF-to-TeX keeps the PDF's text layer, mistakes included. An empty draft compiles as a blank page.

## Next steps

Match citations from a real bibliography, mark the quoted words in the PDF, and store drafts somewhere other than one browser.

## External code

Compiling uses [Tectonic](https://tectonic-typesetting.github.io/). PDF text uses [PyPDF2](https://pypi.org/project/PyPDF2/). Generation and harder quote judgments use the OpenAI API. No tutorial code was copied into this repo.
