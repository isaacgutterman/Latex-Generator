# Journal 2

## Video Link

[https://drive.google.com/file/d/1gwurgH_wK8FdQldN2BEg1m_Nr3gHx_Vn/view?usp=sharing](https://drive.google.com/file/d/1gwurgH_wK8FdQldN2BEg1m_Nr3gHx_Vn/view?usp=sharing)

## Project Decomposition

The first task is to open a `.tex` file and edit it. The goal is so that you can type, move the cursor, and select text. For the check we need to see that the characters you type show up where the cursor is and the rest of the file stays as it was.

The next task is to be able to generate LaTeX in line. This is so that you can describe a change, or you can accept a suggestion, and the new LaTeX lands at the cursor or replaces the selection. Only that part should change. The rest of the file stays the same and it still compiles. I have already seen some of the ways this breaks so you can hand those cases over and keep a result only when the edit is in the right place. The wording of a request is open ended so I can iterate with an LLM and accept a result only when the edit is in the right place.

The next task is to be able to show a preview next to the source. In this the rendered page will sit beside the file. I can specify a test which is that a heading I typed shows up on the page. I can explore the rendering logic with an AI and simply judge its performance by looking at the page. If I want I can go farther into this looking into complexity and compilation time to see if I can make the rendering logic faster. 

The next task will be to find the citations in the file. The goal is to pull out each cited sentence and its cite key. I can write a small test file and list the sentences and keys that shoudl come out while including a commment line that should be skipped. With the help of an LLM I can continuously adjust the parser until the lists match.

The next task will be to check a citation against a local document. We need to match the cite key to a file that I have stored and returna quote copied from that file. I can plant one passage that should succeed and one that should not. An LLM can then change the scoring iteratively and then I keep the scoring settings only when the right quote comes back across multiple files. 

The next task will be to judge the quote. We now need to decide whether those lines support the sentence. A test can be a line that says something happens 25 percent of the time and then a sentence that says it happened every time is not supportered. I can iterate the prompt with an LLM then grade it by reading the same lines. 

The final task will be to run the check from the editor. This is putting everything together so after an in line edit the quote shows up next to the sentence. The test wil be an edit that adds a bad citation has to come back with the real quote from my document. An AI can wire the two pieces together fairly simply and I can accept the changes when the quote appears.

## Order

1. Open a `.tex` file and edit it.
2. Generate LaTex in line and show a preview next to the source at the same time.
3. Find the citations in the file and then check a citation against a local document.
4. Judge the quote.
5. Run the check from the editor.

The reasoning behind the order is that I am starting with the editor because the other pieces need a file on screen before I can make progress on them. The inline LaTeX edits and the preview and the citation check must be in taht file. The editor is the start and is necessary to do the other things but is not the part I am the most excited about. I am more excited about the inline generation of LaTeX.

Once the file opens and I can type in it I can then do the inline generation and preview at the same time as they do not depend on each other. Then I can build the citations work which is finding the cited sentences and returning a quote from the local file and lastly judging the quote. Putting all of this inside of the editor is last because that step needs both the inline edit and the judgement.

## Questions

1. For the inline edit is it enough if the new LaTeX lands on the selection or should I also build ghost text that I accept with Tab the way Cursor does?
2. For the preview how hard is it to go from a compiled PDF to something that auto-updates with reasonable efficiency?
3. Is a folder of local PDFs enough or should the tool also read a `.bib` file?
4. How do I handel unsure checks?

