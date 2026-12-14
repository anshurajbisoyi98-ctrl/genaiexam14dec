"""Web page for the RAG system. It uses the same answer() function as the terminal.

Run:  uvicorn server:app      then open http://localhost:8000
"""

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import config
from ingest import clean_text, load_pages
from rag import answer, retrieve

app = FastAPI(title="Classical Philosophy & Statecraft Text Explorer")
app.mount("/static", StaticFiles(directory=config.ROOT / "static"), name="static")

# Cleaned text of every page, so the reader can show the source of an answer
pages = {page["page"]: clean_text(page["text"]) for page in load_pages(config.PDF_PATH)}


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=500)


@app.get("/")
def home():
    return FileResponse(config.ROOT / "static" / "index.html")


@app.post("/search")
def search(body: Question):
    """Step 1: which pages are closest to the question? Fast, no LLM."""
    chunks, similarity = retrieve(body.question)
    return {
        "pages": sorted({chunk["page"] for chunk in chunks}),
        "similarity": round(similarity, 2),
        "minimum": config.MIN_SIMILARITY,
    }


@app.post("/ask")
def ask(body: Question):
    """Step 2: the grounded answer with its sources, or [not found]."""
    try:
        return answer(body.question)
    except Exception as error:
        print(f"Error: {error}")
        raise HTTPException(status_code=502, detail="Gemini did not answer.") from error


@app.get("/pages/{number}")
def read_page(number: int):
    if number not in pages:
        raise HTTPException(status_code=404, detail="There is no such page.")
    return {"page": number, "text": pages[number]}
