"""Krishi Yanter backend API tests - full flow coverage."""
import io
import uuid
import time
import pytest
import requests

ADMIN_EMAIL = "admin@krishiyanter.com"
ADMIN_PASSWORD = "Admin@KrishiYanter2026"
EXPECTED_CATEGORIES = {"tractor", "trolley", "rotavator", "cultivator",
                       "seed_drill", "disc_harrow", "thresher", "sprayer", "reaper"}


# ---------- Shared fixtures ----------
@pytest.fixture(scope="module")
def admin_token(base_url, api_client):
    r = api_client.post(f"{base_url}/api/auth/login",
                        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    data = r.json()
    assert data["user"]["role"] == "admin"
    return data["access_token"]


@pytest.fixture(scope="module")
def test_user(make_user):
    """Verified user via direct mongo insert (EMERGENT_EMAIL_KEY is set,
    signup no longer returns dev_otp)."""
    return make_user("user")


# ---------- Health & Categories ----------
class TestHealth:
    def test_health_ok(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"


class TestCategories:
    def test_list_contains_seeded_categories(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/categories")
        assert r.status_code == 200
        cats = r.json()
        keys = {c["key"] for c in cats}
        assert EXPECTED_CATEGORIES.issubset(keys), f"missing: {EXPECTED_CATEGORIES - keys}"
        # Validate structure of one record
        tractor = next(c for c in cats if c["key"] == "tractor")
        for k in ("label_en", "label_hi", "emoji", "icon", "schema_type"):
            assert k in tractor

    def test_create_category_requires_admin(self, base_url, api_client, test_user):
        headers = {"Authorization": f"Bearer {test_user['token']}"}
        payload = {"key": "TEST_cat_nonadmin", "label_en": "x", "label_hi": "x",
                   "emoji": "x", "icon": "x", "schema_type": "generic"}
        r = api_client.post(f"{base_url}/api/categories", json=payload, headers=headers)
        assert r.status_code == 403

    def test_admin_create_and_delete_category(self, base_url, api_client, admin_token):
        key = f"TEST_cat_{uuid.uuid4().hex[:6]}"
        headers = {"Authorization": f"Bearer {admin_token}"}
        payload = {"key": key, "label_en": "Test", "label_hi": "टेस्ट",
                   "emoji": "✅", "icon": "test", "schema_type": "generic"}
        r = api_client.post(f"{base_url}/api/categories", json=payload, headers=headers)
        assert r.status_code == 201, r.text
        assert r.json()["key"] == key

        # Verify present
        lst = api_client.get(f"{base_url}/api/categories").json()
        assert any(c["key"] == key for c in lst)

        d = api_client.delete(f"{base_url}/api/categories/{key}", headers=headers)
        assert d.status_code == 200
        assert d.json()["deleted"] == key

        # Verify absent
        lst2 = api_client.get(f"{base_url}/api/categories").json()
        assert not any(c["key"] == key for c in lst2)


# ---------- Auth ----------
class TestAuth:
    def test_admin_login_returns_admin_role(self, base_url, api_client, admin_token):
        # admin_token fixture already validates. Just double-check /me.
        r = api_client.get(f"{base_url}/api/auth/me",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        assert r.json()["role"] == "admin"
        assert r.json()["email"] == ADMIN_EMAIL

    def test_login_wrong_password_returns_401(self, base_url, api_client):
        r = api_client.post(f"{base_url}/api/auth/login",
                            json={"email": ADMIN_EMAIL, "password": "WRONGPASS"})
        assert r.status_code == 401

    def test_login_unverified_returns_403(self, base_url, api_client):
        unique = uuid.uuid4().hex[:8]
        email = f"TEST_unverified_{unique}@example.com"
        password = "TestUser@123"
        s = api_client.post(f"{base_url}/api/auth/signup", json={
            "name": "Unverified", "mobile": "+919000000002",
            "email": email, "password": password})
        assert s.status_code == 202
        # Attempt login before verification
        r = api_client.post(f"{base_url}/api/auth/login",
                            json={"email": email, "password": password})
        assert r.status_code == 403, f"expected 403 got {r.status_code}: {r.text}"

    def test_me_with_valid_token(self, base_url, api_client, test_user):
        r = api_client.get(f"{base_url}/api/auth/me",
                           headers={"Authorization": f"Bearer {test_user['token']}"})
        assert r.status_code == 200
        assert r.json()["email"] == test_user["email"].lower()

    def test_me_without_token(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 401

    def test_resend_otp_now_sends_email_no_dev_otp(self, base_url, api_client):
        """With EMERGENT_EMAIL_KEY set: signup + resend-otp must NOT return dev_otp."""
        unique = uuid.uuid4().hex[:8]
        email = f"TEST_resend_{unique}@example.com"
        password = "TestUser@123"
        s = api_client.post(f"{base_url}/api/auth/signup", json={
            "name": "Resend Tester", "mobile": "+919000000003",
            "email": email, "password": password})
        assert s.status_code == 202
        body = s.json()
        assert "dev_otp" not in body, "dev_otp must NOT be returned when email key is set"
        assert body.get("email_sent") in (True, False)  # just must exist

        r = api_client.post(f"{base_url}/api/auth/resend-otp", json={"email": email})
        assert r.status_code == 200
        assert "dev_otp" not in r.json(), "resend-otp must NOT return dev_otp when email key is set"


# ---------- Listings ----------
class TestListings:
    def test_create_list_mine_detail_delete_flow(self, base_url, api_client, test_user):
        headers = {"Authorization": f"Bearer {test_user['token']}"}
        payload = {
            "category_key": "tractor",
            "title": "TEST_Mahindra 575 DI",
            "details": {"brand": "Mahindra", "model": "575 DI", "hp": 45, "year": 2020},
            "photos": [],
            "price": 450000,
            "negotiable": True,
            "district": "Pune",
            "village": "Baramati",
            "seller_name": "Test Farmer",
            "seller_mobile": "+919000000001",
        }
        c = api_client.post(f"{base_url}/api/listings", json=payload, headers=headers)
        assert c.status_code == 201, c.text
        listing = c.json()
        lid = listing["listing_id"]
        assert listing["title"] == payload["title"]
        assert listing["category_key"] == "tractor"
        assert listing["owner_id"] == test_user["user"]["user_id"]
        assert listing["status"] == "active"

        # Public listing endpoint
        lst = api_client.get(f"{base_url}/api/listings")
        assert lst.status_code == 200
        assert any(x["listing_id"] == lid for x in lst.json())

        # Mine
        mine = api_client.get(f"{base_url}/api/listings/mine", headers=headers)
        assert mine.status_code == 200
        assert any(x["listing_id"] == lid for x in mine.json())

        # Detail
        det = api_client.get(f"{base_url}/api/listings/{lid}")
        assert det.status_code == 200
        assert det.json()["listing_id"] == lid

        # Delete (soft)
        d = api_client.delete(f"{base_url}/api/listings/{lid}", headers=headers)
        assert d.status_code == 200
        assert d.json()["deleted"] == lid

        # Should disappear from public listings
        lst2 = api_client.get(f"{base_url}/api/listings")
        assert not any(x["listing_id"] == lid for x in lst2.json())

    def test_create_listing_invalid_category(self, base_url, api_client, test_user):
        headers = {"Authorization": f"Bearer {test_user['token']}"}
        payload = {
            "category_key": "nonexistent_category_xyz",
            "title": "TEST_bad",
            "details": {},
            "photos": [],
            "price": 1000,
            "district": "D", "village": "V",
            "seller_name": "x", "seller_mobile": "+911234567890",
        }
        r = api_client.post(f"{base_url}/api/listings", json=payload, headers=headers)
        assert r.status_code == 400

    def test_create_listing_requires_auth(self, base_url, api_client):
        r = api_client.post(f"{base_url}/api/listings", json={
            "category_key": "tractor", "title": "x", "details": {}, "photos": [],
            "price": 1, "district": "D", "village": "V",
            "seller_name": "x", "seller_mobile": "+911111111111"})
        assert r.status_code == 401


# ---------- Upload ----------
class TestUpload:
    def test_upload_and_fetch_file(self, base_url, test_user):
        # Can't use shared json-content-type session; build fresh
        headers = {"Authorization": f"Bearer {test_user['token']}"}
        files = {"file": ("test.txt", io.BytesIO(b"hello krishi yanter"), "text/plain")}
        r = requests.post(f"{base_url}/api/upload", headers=headers, files=files, timeout=60)
        if r.status_code == 402:
            pytest.skip("Storage credits exhausted (402)")
        assert r.status_code == 200, f"upload failed: {r.status_code} {r.text}"
        body = r.json()
        assert "path" in body and "url" in body
        assert body["url"].startswith("/api/files/")

        # Fetch
        fr = requests.get(f"{base_url}{body['url']}", timeout=60)
        assert fr.status_code == 200
        assert fr.content == b"hello krishi yanter"
