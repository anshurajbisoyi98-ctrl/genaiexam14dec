# Classical Philosophy & Statecraft Text Explorer

Project 5: a RAG system that answers questions from one PDF, `arthashastra_and_gita_compendium_50p.pdf` (50 pages). Every answer comes with its source page and chunk id. If the PDF does not contain the answer, the output is exactly `[not found]`.

## RAG architecture and workflow

```mermaid
flowchart TD
    subgraph Ingestion [ingest.py - run once]
        A[PDF, 50 pages] --> B[Load text page by page<br/>PyMuPDF]
        B --> C[Clean<br/>remove repeated header and footer]
        C --> D[Chunk<br/>800 characters, 150 overlap]
        D --> E[Embed<br/>all-MiniLM-L6-v2]
        E --> F[(ChromaDB<br/>saved in chroma_db/)]
    end
    subgraph Answering [rag.py - every question]
        Q[Question] --> G[Dense search + BM25 keyword search]
        F --> G
        G --> H[Merge with RRF, keep top 5]
        H --> I{Best similarity<br/>at least 0.25?}
        I -- no --> N["[not found]"]
        I -- yes --> J[Gemini, strict prompt, JSON reply]
        J --> K{Answer found and quote<br/>really in the chunk?}
        K -- no --> N
        K -- yes --> L[Answer + page and chunk id]
    end
```

## How each part works

**PDF ingestion.** PyMuPDF reads the text of each page and the page number is kept. The title line, `Document Page N of 50`, the `=====` line, the footer and the repeated compliance note are removed, because they appear again and again and would confuse the search. The chapter and section headings are kept.

**Text chunking.** `RecursiveCharacterTextSplitter` with 800 characters and 150 overlap. This size keeps each numbered list whole in one chunk. Every page is split separately, so a chunk always has one page number. Chunk ids look like `p08_c01` (page 8, chunk 1).

**Embedding generation.** `all-MiniLM-L6-v2` from Sentence Transformers gives a vector of 384 numbers for each chunk. It runs locally and needs no API key.

**ChromaDB.** Chunks, vectors and page numbers are stored in a persistent collection with cosine distance. When the program starts again it loads the saved `chroma_db/` folder and does not embed the chunks again. Only the new question is embedded.

**Retrieval.** Most pages of this PDF are almost the same filler text, so two searches are used. Dense search finds similar meaning and BM25 finds exact words such as "Dutas". Reciprocal Rank Fusion, `1 / (60 + rank)`, merges both lists and the top 5 chunks go to the LLM.

**Strict grounding and `[not found]`.** There are three checks:
1. If the best similarity is below 0.25, the question is unrelated and the LLM is not called.
2. The prompt tells Gemini to use only the given chunks and to say when they do not contain the answer.
3. Gemini must copy a quote from the chunk it used. The code checks that every line of the quote is really there. If not, the result is `[not found]`.

A failed API call shows an error. It is never reported as `[not found]`. If the free Gemini limit is reached, the program waits 40 seconds and tries once more.

**LLM.** The code asks for `gemini-2.5-flash` at temperature 0. During testing, Google answered these calls with `gemini-3.5-flash-lite`. Set `GEMINI_MODEL` in `.env` to use another model.

## Required function

```python
from rag import answer

answer("Which limb of the state is the treasury?")
# {"answer": <str>, "sources": [<page and chunk id>, ...]}
```

## Setup and run

Needs Python 3.12 and a Gemini API key. Python 3.15 does not work yet, because ChromaDB cannot be installed on it.

```bash
git clone https://github.com/anshurajbisoyi98-ctrl/genaiexam14dec.git
cd genaiexam14dec
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

1. Put your key in `.env`.
2. Download the [PDF](https://drive.google.com/file/d/13D8QjU6l7G8umY3bGet-tTmPDmaMNt_l/view?usp=drive_link) into the project folder. It is not in this repo because its pages are marked "Do Not Distribute".
3. Run:

```bash
python ingest.py      # builds the database, the second run only loads it
python run_tests.py   # runs all the questions and saves outputs/
python main.py        # ask your own questions
```

4. To use the web page instead of the terminal, run this and open http://localhost:8000:

```bash
uvicorn server:app
```

## Assessment questions: expected and actual answers

These are copied from `outputs/results.md`, which `run_tests.py` writes. E1 to E3 are extra questions to show that nothing is hardcoded.

| # | Question | Expected answer | Actual generated answer | Sources | Result |
|---|---|---|---|---|---|
| Q1 | According to the Saptanga theory section of the provided text, what are the seven constituent limbs (Prakritis) of a sovereign state? | Swamin, Amatya, Janapada, Durga, Kosha, Danda or Bala, Mitra | 1. Swamin (The Sovereign Ruler or King), 2. Amatya (The Council of Ministers and High Officials), 3. Janapada (The Territory and its Settled Population), 4. Durga (The Fortified Capital and Defensive Strongholds), 5. Kosha (The Royal Treasury and Financial Reserves), 6. Danda or Bala (The Standing Army and Coercive Authority), 7. Mitra (The Steadfast Foreign Ally) | page 8 (p08_c01) | PASS |
| Q2 | In which year was the Battle of Plassey fought between the British East India Company and the Nawab of Bengal? | [not found] | [not found] | none | PASS |
| Q3 | How many categories of envoys (Dutas) are identified in the text according to their level of authority, and what are their designations? | Three: Nisrishtarthah, Parimitarthah, Shasanaharah | Envoys (Dutas) are classified into exactly three distinct categories: 1. Nisrishtarthah (A Plenipotentiary Ambassador), 2. Parimitarthah (An Envoy Extraordinary), 3. Shasanaharah (A Royal Messenger or Bearer of Dispatches). | page 19 (p19_c01) | PASS |
| Q4 | What metaphor does Chapter 2 of the provided text use to explain how a person of steady wisdom (Sthitaprajna) withdraws their senses from sense objects? | A tortoise (kurma) drawing its head and limbs inside its shell | Chapter 2 compares the sage of steady wisdom, who completely withdraws their senses from external sense objects, to a tortoise (kurma) drawing its head and limbs entirely inside its protective shell. | page 36 (p36_c01) | PASS |
| Q5 | Which political coalition won the 2024 Indian General Election? | [not found] | [not found] | none | PASS |
| E1 | Which limb of the state is the treasury? | Kosha | Kosha (The Royal Treasury and Financial Reserves) | page 8 (p08_c01) | PASS |
| E2 | Who may deliver only written decrees? | Shasanaharah | Shasanaharah: A Royal Messenger or Bearer of Dispatches authorized only to deliver written decrees. | page 19 (p19_c01) | PASS |
| E3 | What is the capital of France? | [not found] | [not found] | none | PASS |

## Screenshot of the execution output

![Output of ingest.py and run_tests.py](outputs/screenshot.png)

The same output as text: [outputs/terminal_output.txt](outputs/terminal_output.txt).

## Web UI

`server.py` is a small FastAPI server that calls the same `answer()` function as the terminal. The 50 pages are shown as a 3D palm-leaf book made with Three.js. The searched pages rise in dark blue. The page with the answer comes out of the book and opens next to the answer, so the source can be checked. Click any leaf to read that page. If the browser cannot show 3D, a flat version is used.

**Home page**

![Home page with the 3D palm-leaf book](outputs/ui_home.png)

**Answer with its source page**

![The seven limbs of the state, with page 8 open as the source](outputs/ui_answer.png)

**Question that is not in the PDF**

![The result is [not found]](outputs/ui_not_found.png)

## Files

| File | Job |
|---|---|
| `config.py` | All settings |
| `ingest.py` | Load, clean, chunk, embed and store |
| `rag.py` | Retrieval and `answer()` |
| `run_tests.py` | Runs the questions and saves the outputs |
| `main.py` | Chat in the terminal |
| `server.py` | Web server for the UI |
| `static/` | The web page, `scene.js` draws the 3D book |
| `outputs/` | Results and screenshots |
