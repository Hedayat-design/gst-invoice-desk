import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from backend import main


@pytest.fixture
def client(monkeypatch, tmp_path):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setattr(main, "DATA", tmp_path)
    monkeypatch.setenv("APP_TOKEN", "test-only-token")
    monkeypatch.setenv("DEMO_ENABLED", "true")
    with TestClient(main.app) as session:
        session.headers["Authorization"] = "Bearer test-only-token"
        yield session
    engine.dispose()
