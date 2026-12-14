"""All settings for the project in one place."""

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")

PDF_PATH = ROOT / "arthashastra_and_gita_compendium_50p.pdf"
CHROMA_DIR = ROOT / "chroma_db"
OUTPUT_DIR = ROOT / "outputs"
COLLECTION_NAME = "statecraft_gita"

# Chunking: big enough to keep a full numbered list together
CHUNK_SIZE = 800
CHUNK_OVERLAP = 150

# Local embedding model, so no API key is needed for embeddings
EMBED_MODEL = "all-MiniLM-L6-v2"

# Retrieval
CANDIDATES = 10          # results taken from each search before merging
TOP_K = 5                # chunks given to the LLM
RRF_K = 60               # standard constant for Reciprocal Rank Fusion
MIN_SIMILARITY = 0.25    # below this the question is clearly unrelated

# Answering
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
NOT_FOUND = "[not found]"
