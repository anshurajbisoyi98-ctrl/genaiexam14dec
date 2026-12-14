"""Build the vector database: load PDF -> clean -> chunk -> embed -> save to ChromaDB.

Run:  python ingest.py            (builds once, then reloads the saved database)
      python ingest.py --rebuild  (deletes the saved chunks and builds again)
"""

import re
import sys

import chromadb
import pymupdf
from chromadb.config import Settings
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sentence_transformers import SentenceTransformer

import config

# Lines that repeat on every page and say nothing about the topic
BOILERPLATE_LINES = re.compile(
    r"^(Compendium of Classical Statecraft.*Official Referen\w*"
    r"|Document Page \d+ of \d+"
    r"|Page \d+ of \d+ \|.*"
    r"|=+)$"
)
# The same compliance note is printed at the end of some pages
COMPLIANCE_NOTE = re.compile(r"\n\W*Operational Compliance Note \(Ref.*", re.DOTALL)


model = SentenceTransformer(config.EMBED_MODEL)


def get_collection():
    """Open the saved ChromaDB collection, or create an empty one."""
    client = chromadb.PersistentClient(
        path=str(config.CHROMA_DIR), settings=Settings(anonymized_telemetry=False)
    )
    return client.get_or_create_collection(
        name=config.COLLECTION_NAME, metadata={"hnsw:space": "cosine"}
    )


def embed(texts):
    """Turn each text into a vector of 384 numbers."""
    return model.encode(texts, normalize_embeddings=True).tolist()


def load_pages(pdf_path):
    """Return one record per page. Page numbers start at 1."""
    pages = []
    for number, page in enumerate(pymupdf.open(pdf_path), start=1):
        pages.append({"page": number, "text": page.get_text()})
    return pages


def clean_text(text):
    """Remove repeated lines but keep line breaks, so numbered lists stay readable."""
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.split("\n")]
    lines = [line for line in lines if line and not BOILERPLATE_LINES.match(line)]
    return COMPLIANCE_NOTE.sub("", "\n".join(lines)).strip()


def make_chunks(pages):
    """Split each page on its own, so every chunk belongs to exactly one page."""
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=config.CHUNK_SIZE, chunk_overlap=config.CHUNK_OVERLAP
    )
    chunks = []
    for page in pages:
        parts = splitter.split_text(clean_text(page["text"]))
        for n, text in enumerate(parts, start=1):
            chunk_id = f"p{page['page']:02d}_c{n:02d}"
            chunks.append({"id": chunk_id, "page": page["page"], "text": text})
    return chunks


def build_database(rebuild=False):
    """Fill the collection. If it is already filled, reuse it without embedding again."""
    collection = get_collection()
    if collection.count() > 0 and not rebuild:
        print(f"Loaded existing database, no re-embedding ({collection.count()} chunks)")
        return collection

    if not config.PDF_PATH.exists():
        raise FileNotFoundError(f"Put the PDF here first: {config.PDF_PATH}")

    old_ids = collection.get()["ids"]
    if old_ids:
        collection.delete(ids=old_ids)

    pages = load_pages(config.PDF_PATH)
    print(f"Pages loaded   : {len(pages)}")
    chunks = make_chunks(pages)
    print(f"Chunks created : {len(chunks)}")
    vectors = embed([c["text"] for c in chunks])
    print(f"Embeddings     : {len(vectors)} vectors of size {len(vectors[0])}")
    collection.add(
        ids=[c["id"] for c in chunks],
        documents=[c["text"] for c in chunks],
        embeddings=vectors,
        metadatas=[{"page": c["page"], "chunk_id": c["id"]} for c in chunks],
    )
    print(f"Saved to       : {config.CHROMA_DIR.name}/ ({collection.count()} chunks)")
    return collection


if __name__ == "__main__":
    build_database(rebuild="--rebuild" in sys.argv)
