# CS1066FP

A LaTeX editor. Open a `.tex` file, type at the cursor, and select text. The rest of the file stays as it was.

Project writeups are in [journals](journals).

## Editor

The preview is compiled with [Tectonic](https://tectonic-typesetting.github.io/), an open-source TeX engine. The source stays on the left and the PDF opens on the right.

```bash
node editor/serve.js
```

Then open http://127.0.0.1:4173. Use **Open .tex** or **Load sample**. The PDF recompiles as you type. The first compile downloads the TeX files it needs, so it needs a network connection and can take a minute. After that, a small file compiles in one pass, about a fifth of a second, and only the latest text is compiled.

The edit rule is checked with:

```bash
node editor/buffer.test.js
```
