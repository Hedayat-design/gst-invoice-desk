"""Shared database setup. Local data stays outside Git."""

import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
DATA = Path(os.getenv("DATA_DIR", str(ROOT / "data")))
DATA.mkdir(parents=True, exist_ok=True)
engine = create_engine(os.getenv("DATABASE_URL", f"sqlite:///{DATA / 'gst.db'}"))
Base = declarative_base()
