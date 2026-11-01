"""Find the local passage a cited sentence depends on.

This is retrieval only. It ranks paragraphs with cosine similarity on word
counts and returns a quote copied from the source. It does not decide whether
the sentence is supported.
"""

import argparse
import math
import re
import sys
from pathlib import Path

TOKEN = re.compile(r"[a-z0-9]+")
CITE = re.compile(r"\\cite\{([^}]+)\}")


def tokenize(text):
    return TOKEN.findall(text.lower())


def counts(tokens):
    bag = {}
    for token in tokens:
        bag[token] = bag.get(token, 0) + 1.0
    return bag


def cosine(left, right):
    if not left or not right:
        return 0.0
    dot = sum(left[token] * right[token] for token in left if token in right)
    left_norm = math.sqrt(sum(value * value for value in left.values()))
    right_norm = math.sqrt(sum(value * value for value in right.values()))
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return dot / (left_norm * right_norm)


def passages_of(source):
    parts = [part.strip() for part in re.split(r"\n\s*\n", source) if part.strip()]
    if not parts:
        raise ValueError("source has no passages")
    return parts


def find_passage(sentence, source):
    """Return the source paragraph closest to sentence, copied verbatim."""
    passages = passages_of(source)
    query = counts(tokenize(sentence))
    ranked = sorted(
        ((cosine(query, counts(tokenize(passage))), passage) for passage in passages),
        key=lambda item: item[0],
        reverse=True,
    )
    score, quote = ranked[0]
    if quote not in source:
        raise RuntimeError("quote is not an exact slice of the source")
    runner_up = ranked[1][0] if len(ranked) > 1 else 0.0
    return {"quote": quote, "score": score, "runner_up": runner_up}


def cited_sentences(tex):
    """Yield (sentence without the cite command, cite key) pairs."""
    body = re.search(r"\\begin\{document\}(.*)\\end\{document\}", tex, re.S)
    tex = body.group(1) if body else tex
    chunks = re.split(r"(?<=[.!?])\s+", tex.strip())
    found = []
    for chunk in chunks:
        keys = CITE.findall(chunk)
        if not keys:
            continue
        sentence = CITE.sub("", chunk)
        sentence = re.sub(r"\s+", " ", sentence)
        sentence = re.sub(r"\s+([.!?])", r"\1", sentence).strip()
        for group in keys:
            for key in group.split(","):
                key = key.strip()
                if key:
                    found.append((sentence, key))
    return found


def load_source(folder, key):
    path = Path(folder) / f"{key}.txt"
    if not path.is_file():
        raise FileNotFoundError(f"no source file for cite key {key}")
    return path.read_text(encoding="utf-8")


def check_draft(tex_path, source_folder):
    tex = Path(tex_path).read_text(encoding="utf-8")
    rows = []
    for sentence, key in cited_sentences(tex):
        source = load_source(source_folder, key)
        hit = find_passage(sentence, source)
        rows.append({"sentence": sentence, "key": key, **hit})
    return rows


def assert_fixture(rows):
    if len(rows) != 2:
        raise AssertionError(f"expected 2 cited sentences, found {len(rows)}")
    supported, overclaim = rows
    if "12 percent" not in supported["quote"]:
        raise AssertionError("supported sentence did not retrieve the 12 percent passage")
    if supported["score"] <= supported["runner_up"]:
        raise AssertionError("supported sentence did not outrank the distractor")
    if "12 percent" not in overclaim["quote"]:
        raise AssertionError("overclaim did not surface the passage it has to be checked against")
    if "removed every error" in overclaim["quote"]:
        raise AssertionError("quote invented the overclaim instead of copying the source")
    for row in rows:
        if row["quote"] not in load_source(
            Path(__file__).resolve().parents[1] / "fixtures" / "sources", row["key"]
        ):
            raise AssertionError("quote was not copied from the source")


def print_rows(rows):
    for index, row in enumerate(rows, start=1):
        print(f"[{index}] cite key: {row['key']}")
        print(f"    sentence: {row['sentence']}")
        print(f"    cosine: {row['score']:.3f}  runner-up: {row['runner_up']:.3f}")
        print(f"    quote: {row['quote']}")
        print()


def main(argv):
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Find the passage behind a cited sentence.")
    parser.add_argument("--tex", type=Path, default=root / "fixtures" / "draft.tex")
    parser.add_argument("--sources", type=Path, default=root / "fixtures" / "sources")
    parser.add_argument("--test", action="store_true", help="check the planted fixture and exit")
    args = parser.parse_args(argv)
    rows = check_draft(args.tex, args.sources)
    print_rows(rows)
    if args.test:
        assert_fixture(rows)
        print("fixture check passed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
