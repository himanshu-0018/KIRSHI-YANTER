"""Shared pytest fixtures. Creates verified users directly in Mongo since
EMERGENT_EMAIL_KEY is now set and signup no longer returns dev_otp.
"""
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

import bcrypt
import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).parent.parent.parent / "frontend" / ".env")
load_dotenv(Path(__file__).parent.parent / ".env")

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL")
            or os.environ.get("EXPO_BACKEND_URL") or "").rstrip("/")
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "krishiyanter")


@pytest.fixture(scope="session")
def base_url():
    assert BASE_URL, "Backend URL not configured"
    return BASE_URL


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def mongo_db():
    client = MongoClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


def _insert_verified_user(mongo_db, label: str) -> dict:
    unique = uuid.uuid4().hex[:8]
    email = f"test_{label}_{unique}@example.com"
    password = "TestUser@123"
    user_id = str(uuid.uuid4())
    password_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
    mongo_db.users.insert_one({
        "user_id": user_id,
        "name": f"TEST {label} {unique}",
        "mobile": f"+9190000{unique[:5]}",
        "email": email,
        "password_hash": password_hash,
        "email_verified": True,
        "role": "user",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"email": email, "password": password, "user_id": user_id,
            "name": f"TEST {label} {unique}", "mobile": f"+9190000{unique[:5]}"}


@pytest.fixture(scope="session")
def make_user(base_url, api_client, mongo_db):
    """Factory: creates a verified user via direct mongo insert, then logs in
    to obtain a JWT. Returns dict {email, password, token, user}."""
    def _make(label: str = "user") -> dict:
        info = _insert_verified_user(mongo_db, label)
        r = api_client.post(f"{base_url}/api/auth/login",
                            json={"email": info["email"], "password": info["password"]})
        assert r.status_code == 200, f"login failed for seeded user: {r.text}"
        body = r.json()
        return {"email": info["email"], "password": info["password"],
                "token": body["access_token"], "user": body["user"]}
    return _make
