import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_livercare.db"
os.environ["RATE_LIMIT_REQUESTS_PER_MINUTE"] = "1000"

from app.core.database import Base, get_db  # noqa: E402
from app.main import create_app  # noqa: E402
from app.seeds.seed_data import seed_database  # noqa: E402


@pytest.fixture(scope="session")
def test_engine():
    db_path = "./test_livercare.db"
    if os.path.exists(db_path):
        os.remove(db_path)
    engine = create_engine("sqlite:///./test_livercare.db", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    with TestingSession() as db:
        seed_database(db)
    yield engine
    Base.metadata.drop_all(bind=engine)
    if os.path.exists(db_path):
        os.remove(db_path)


@pytest.fixture
def db_session(test_engine) -> Generator[Session, None, None]:
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    with TestingSession() as db:
        yield db


@pytest.fixture
def client(test_engine) -> Generator[TestClient, None, None]:
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)

    def override_get_db():
        with TestingSession() as db:
            yield db

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
