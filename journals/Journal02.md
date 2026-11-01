# Journal 2

**Video:** Replace this sentence with a link anyone can view. Record `python src/find_passage.py --test`.

I have not been asked to change the problem statement. I still want an in-place LaTeX editor: I describe a change, it lands at the cursor or the selection, a preview sits beside the source, and each cited sentence is checked against the local PDF with the quoted lines on screen.

## Tasks

1. Extract cited sentences from a `.tex` file. A fixture has a known list of sentences and cite keys, including one sentence with two keys. An AI can iterate on the parser, and I accept a change only when that list matches.

2. Load the local source for a cite key. A key names one file, and a missing file is an error. PDF text extraction is the part I cannot fully specify, so I will iterate by opening the PDF and comparing it to the extracted text.

3. Find the passage. Split the source into paragraphs, score each against the sentence with cosine similarity on word counts, and return the winner copied from the source. I can plant a relevant paragraph and a distractor and require the right one to rank first. This is the task I prototyped.

4. Mark the result supported, weak, or not found. Retrieval is not that decision. I can specify the case I care about: the quote is visible, and a sentence that overclaims those lines is not marked supported. I will iterate the prompt that reads the sentence next to the quote, then grade it by reading the same lines.

5. Apply an in-place edit. An instruction changes the selected span and leaves the rest of the file the same. I already have breaks from trying this by hand, so I can give an AI those cases and check the diff.

6. Show a preview beside the source. One fixture is enough to test: a heading I wrote has to show up on the rendered page. I can iterate because I can see the page.

7. Run one loop, edit then check a cite the edit just added. The test is a planted bad citation that must come back with a quote. I can specify that test now. I cannot run it until the edit and the verdict exist.

## Order

Tasks 1, 2, and 3 go in that order, because each one consumes the previous output. I built task 3 first, on plain text, because the score is the piece I can already falsify and it is the check I am most worried about. I will fit 1 and 2 under it before I trust a quote from a real PDF. Tasks 5 and 6 can then run in parallel, since they do not depend on each other. Task 4 comes before task 7, and task 7 is last, because its test needs both an edit and a verdict. I am not starting with the editor. An edit I cannot check is the failure from journal 1.

## Questions for my mentor

- Does supported require a verbatim span, or is a close paraphrase enough if the tool shows it?
- Is a folder of PDFs named by cite key enough, or should I also resolve a `.bib` file?
- May an edit touch only the selection, or may it rewrite the file if I can see the diff?
- Is a compiled PDF next to the source enough for the preview, or should it update while I type?
- If the check is unsure, is showing the quote and letting me accept or reject an acceptable stop?

## What I prototyped

I prototyped task 3. `fixtures/draft.tex` cites `smith2020` twice. The source says the hospital model cut the error rate by 12 percent, and it also has a paragraph about rainfall. Cosine similarity ranks the 12 percent paragraph first for the sentence that states that claim, and the printed quote is copied from the file. The second sentence says the model removed every error. Retrieval still returns the 12 percent paragraph, which does not contain that overclaim. The verdict is task 4, not this one. `python src/find_passage.py --test` checks both sentences.
