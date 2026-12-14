"""Run the five assessment questions and a few extra ones, then save the outputs.

The expected answers are used here only to check the results. The RAG code never sees them.
"""

import json

import config
from rag import answer

TESTS = [
    {
        "id": "Q1",
        "question": "According to the Saptanga theory section of the provided text, what are the seven "
        "constituent limbs (Prakritis) of a sovereign state?",
        "expected": "Swamin, Amatya, Janapada, Durga, Kosha, Danda or Bala, Mitra",
        "must_include": ["swamin", "amatya", "janapada", "durga", "kosha", "danda", "mitra"],
        "page": 8,
    },
    {
        "id": "Q2",
        "question": "In which year was the Battle of Plassey fought between the British East India "
        "Company and the Nawab of Bengal?",
        "expected": config.NOT_FOUND,
    },
    {
        "id": "Q3",
        "question": "How many categories of envoys (Dutas) are identified in the text according to "
        "their level of authority, and what are their designations?",
        "expected": "Three: Nisrishtarthah, Parimitarthah, Shasanaharah",
        "must_include": ["three", "nisrishtarthah", "parimitarthah", "shasanaharah"],
        "page": 19,
    },
    {
        "id": "Q4",
        "question": "What metaphor does Chapter 2 of the provided text use to explain how a person of "
        "steady wisdom (Sthitaprajna) withdraws their senses from sense objects?",
        "expected": "A tortoise (kurma) drawing its head and limbs inside its shell",
        "must_include": ["tortoise", "shell"],
        "page": 36,
    },
    {
        "id": "Q5",
        "question": "Which political coalition won the 2024 Indian General Election?",
        "expected": config.NOT_FOUND,
    },
    # Extra questions: reworded ones and one more that is not in the PDF
    {
        "id": "E1",
        "question": "Which limb of the state is the treasury?",
        "expected": "Kosha",
        "must_include": ["kosha"],
        "page": 8,
    },
    {
        "id": "E2",
        "question": "Who may deliver only written decrees?",
        "expected": "Shasanaharah",
        "must_include": ["shasanaharah"],
        "page": 19,
    },
    {"id": "E3", "question": "What is the capital of France?", "expected": config.NOT_FOUND},
]


def passed(test, result):
    if test["expected"] == config.NOT_FOUND:
        return result == {"answer": config.NOT_FOUND, "sources": []}
    text = result["answer"].lower()
    has_terms = all(term in text for term in test["must_include"])
    has_page = any(s.startswith(f"page {test['page']} ") for s in result["sources"])
    return has_terms and has_page


def save_outputs(rows):
    config.OUTPUT_DIR.mkdir(exist_ok=True)
    (config.OUTPUT_DIR / "results.json").write_text(
        json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    lines = [
        "| # | Question | Expected answer | Actual generated answer | Sources | Result |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        cells = [r["id"], r["question"], r["expected"], r["answer"], ", ".join(r["sources"]) or "none", r["result"]]
        lines.append("| " + " | ".join(c.replace("\n", "<br>").replace("|", "\\|") for c in cells) + " |")
    (config.OUTPUT_DIR / "results.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    rows = []
    for test in TESTS:
        result = answer(test["question"])
        status = "PASS" if passed(test, result) else "FAIL"
        rows.append({k: test[k] for k in ("id", "question", "expected")} | result | {"result": status})
        print(f"\n{test['id']}: {test['question']}")
        print(f"  Answer  : {result['answer']}")
        print(f"  Sources : {', '.join(result['sources']) or 'none'}")
        print(f"  Expected: {test['expected']}")
        print(f"  Result  : {status}")
    save_outputs(rows)
    print(f"\n{sum(r['result'] == 'PASS' for r in rows)} of {len(rows)} passed. Saved to outputs/")


if __name__ == "__main__":
    main()
