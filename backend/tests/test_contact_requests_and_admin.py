"""
Tests for Issue 1-4 verification:
- Contact-request create / incoming / mine / for-listing / pending-count / accept-reject
- Notifications list / unread-count / read endpoints
- Admin endpoints: contact-requests, threads, messages
- Soft-delete listing: my-listings excludes deleted
"""
import os
import uuid
import pytest
import requests

BASE = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"


def _login(session: requests.Session, email: str) -> str:
    """Return JWT access_token for an OTP email login."""
    r = session.post(f"{BASE}/auth/login", json={"email": email})
    if r.status_code == 404:
        # Need to signup first
        name = email.split("@")[0]
        mobile = "+9199" + str(abs(hash(email)) % 100000000).zfill(8)
        s = session.post(
            f"{BASE}/auth/signup",
            json={"name": name, "email": email, "mobile": mobile},
        )
        assert s.status_code in (200, 202), s.text
        otp = s.json()["dev_otp"]
    else:
        assert r.status_code == 200, r.text
        otp = r.json()["dev_otp"]
    r = session.post(f"{BASE}/auth/verify-email", json={"email": email, "otp": otp})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def admin_token(session):
    return _login(session, "admin@krishiyanter.com")


@pytest.fixture(scope="module")
def seller(session):
    email = f"TEST_seller_{uuid.uuid4().hex[:6]}@test.com"
    tok = _login(session, email)
    # Fetch me
    me = session.get(f"{BASE}/me", headers={"Authorization": f"Bearer {tok}"}).json()
    return {"email": email, "token": tok, "user_id": me.get("user_id") or me.get("id"), "me": me}


@pytest.fixture(scope="module")
def buyer(session):
    email = f"TEST_buyer_{uuid.uuid4().hex[:6]}@test.com"
    tok = _login(session, email)
    me = session.get(f"{BASE}/me", headers={"Authorization": f"Bearer {tok}"}).json()
    return {"email": email, "token": tok, "user_id": me.get("user_id") or me.get("id"), "me": me}


@pytest.fixture(scope="module")
def listing(session, seller):
    hdrs = {"Authorization": f"Bearer {seller['token']}"}
    # Get a category key
    cats = session.get(f"{BASE}/categories").json()
    cat_key = cats[0]["key"] if cats else "tractor"
    payload = {
        "title": "TEST_Tractor_For_Sale",
        "description": "Great condition test tractor",
        "price": 150000,
        "category_key": cat_key,
        "state": "Punjab",
        "district": "Ludhiana",
        "village": "TestVillage",
        "photos": [],
        "seller_name": seller["me"].get("name") or "Seller",
        "seller_mobile": seller["me"].get("mobile") or "+919111111111",
    }
    r = session.post(f"{BASE}/listings", json=payload, headers=hdrs)
    assert r.status_code in (200, 201), r.text
    body = r.json()
    return body


# --- Issue 2: soft-delete listing excludes from mine ---
class TestSoftDelete:
    def test_create_and_soft_delete(self, session, seller):
        hdrs = {"Authorization": f"Bearer {seller['token']}"}
        cats = session.get(f"{BASE}/categories").json()
        cat_key = cats[0]["key"] if cats else "tractor"
        r = session.post(
            f"{BASE}/listings",
            json={
                "title": "TEST_ToDelete",
                "description": "x",
                "price": 1000,
                "category_key": cat_key,
                "state": "S",
                "district": "D",
                "village": "V",
                "photos": [],
                "seller_name": seller["me"].get("name") or "Seller",
                "seller_mobile": seller["me"].get("mobile") or "+919111111111",
            },
            headers=hdrs,
        )
        assert r.status_code in (200, 201), r.text
        lid = r.json()["listing_id"]
        # mine includes it
        mine = session.get(f"{BASE}/listings/mine", headers=hdrs).json()
        assert any(x["listing_id"] == lid for x in mine)
        # soft-delete
        d = session.delete(f"{BASE}/listings/{lid}", headers=hdrs)
        assert d.status_code in (200, 204), d.text
        # mine excludes it
        mine2 = session.get(f"{BASE}/listings/mine", headers=hdrs).json()
        assert not any(x["listing_id"] == lid for x in mine2), "deleted listing still in mine"


# --- Issue 3: Contact request flow + notifications ---
class TestContactRequestFlow:
    def test_full_flow(self, session, seller, buyer, listing):
        bhdr = {"Authorization": f"Bearer {buyer['token']}"}
        shdr = {"Authorization": f"Bearer {seller['token']}"}
        lid = listing["listing_id"]

        # Buyer creates request
        r = session.post(
            f"{BASE}/contact-requests",
            json={"listing_id": lid, "channel": "call"},
            headers=bhdr,
        )
        assert r.status_code == 201, r.text
        req = r.json()
        req_id = req["request_id"]
        assert req["status"] == "pending"

        # for-listing shows pending for buyer
        fl = session.get(f"{BASE}/contact-requests/for-listing/{lid}", headers=bhdr).json()
        assert any(x["request_id"] == req_id for x in fl)

        # Seller incoming pending-count >= 1
        cnt = session.get(f"{BASE}/contact-requests/incoming/pending-count", headers=shdr).json()
        assert cnt["count"] >= 1

        # Seller sees it in incoming
        inc = session.get(f"{BASE}/contact-requests/incoming", headers=shdr).json()
        assert any(x["request_id"] == req_id for x in inc)

        # Buyer sees it in mine
        mine = session.get(f"{BASE}/contact-requests/mine", headers=bhdr).json()
        assert any(x["request_id"] == req_id for x in mine)

        # Seller gets a notification (request_received)
        snotif = session.get(f"{BASE}/notifications", headers=shdr).json()
        assert any(n["type"] == "request_received" for n in snotif), snotif

        unread_s = session.get(f"{BASE}/notifications/unread-count", headers=shdr).json()
        assert unread_s["count"] >= 1

        # Seller accepts
        a = session.patch(
            f"{BASE}/contact-requests/{req_id}",
            json={"action": "accept"},
            headers=shdr,
        )
        assert a.status_code == 200, a.text
        assert a.json()["status"] == "accepted"

        # Buyer gets request_accepted notif
        bnotif = session.get(f"{BASE}/notifications", headers=bhdr).json()
        assert any(n["type"] == "request_accepted" for n in bnotif), bnotif

        # Mark all read
        session.post(f"{BASE}/notifications/read-all", headers=bhdr)
        assert session.get(f"{BASE}/notifications/unread-count", headers=bhdr).json()["count"] == 0


# --- Issue 4: Admin endpoints ---
class TestAdminEndpoints:
    def test_admin_contact_requests(self, session, admin_token):
        r = session.get(
            f"{BASE}/admin/contact-requests",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert r.status_code == 200, r.text
        assert isinstance(r.json(), list)

    def test_admin_threads(self, session, admin_token):
        r = session.get(
            f"{BASE}/admin/threads",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert r.status_code == 200, r.text
        assert isinstance(r.json(), list)

    def test_admin_access_denied_non_admin(self, session, buyer):
        r = session.get(
            f"{BASE}/admin/contact-requests",
            headers={"Authorization": f"Bearer {buyer['token']}"},
        )
        assert r.status_code in (401, 403)
