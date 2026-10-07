"""Tests for new favorites + admin endpoints (iteration 2)."""
import uuid
import time
import pytest
import requests

ADMIN_EMAIL = "admin@krishiyanter.com"
ADMIN_PASSWORD = "Admin@KrishiYanter2026"


# ---------- Shared fixtures ----------
@pytest.fixture(scope="module")
def admin_token(base_url, api_client):
    r = api_client.post(f"{base_url}/api/auth/login",
                        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"admin login failed: {r.text}"
    data = r.json()
    assert data["user"]["role"] == "admin"
    return data["access_token"]


@pytest.fixture(scope="module")
def admin_user(base_url, api_client, admin_token):
    r = api_client.get(f"{base_url}/api/auth/me",
                       headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    return r.json()




@pytest.fixture(scope="module")
def seller(make_user):
    return make_user("seller")


@pytest.fixture(scope="module")
def buyer(make_user):
    return make_user("buyer")


def _create_listing(base_url, api_client, token, title_suffix=""):
    payload = {
        "category_key": "tractor",
        "title": f"TEST_Fav_Listing_{title_suffix}_{uuid.uuid4().hex[:6]}",
        "details": {"brand": "Mahindra"}, "photos": [],
        "price": 100000, "negotiable": True,
        "district": "Pune", "village": "Baramati",
        "seller_name": "Seller", "seller_mobile": "+919000000099",
    }
    r = api_client.post(f"{base_url}/api/listings", json=payload,
                        headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 201, r.text
    return r.json()


# ============================================================
# FAVORITES
# ============================================================
class TestFavorites:
    def test_add_favorite_requires_auth(self, base_url, api_client, seller):
        listing = _create_listing(base_url, api_client, seller["token"], "auth")
        # No auth header
        r = requests.post(f"{base_url}/api/favorites/{listing['listing_id']}", timeout=15)
        assert r.status_code == 401, r.text

    def test_add_favorite_nonexistent_returns_404(self, base_url, api_client, buyer):
        fake_id = f"nonexistent-{uuid.uuid4()}"
        r = api_client.post(f"{base_url}/api/favorites/{fake_id}",
                            headers={"Authorization": f"Bearer {buyer['token']}"})
        assert r.status_code == 404, r.text

    def test_add_is_idempotent_and_list_returns_listing(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "idemp")
        lid = listing["listing_id"]
        h = {"Authorization": f"Bearer {buyer['token']}"}

        r1 = api_client.post(f"{base_url}/api/favorites/{lid}", headers=h)
        assert r1.status_code == 201, r1.text
        assert r1.json()["saved"] == lid

        # Duplicate - should still succeed (upsert, idempotent)
        r2 = api_client.post(f"{base_url}/api/favorites/{lid}", headers=h)
        assert r2.status_code == 201, r2.text

        # ids endpoint
        ids = api_client.get(f"{base_url}/api/favorites/ids", headers=h)
        assert ids.status_code == 200
        body = ids.json()
        assert "ids" in body and lid in body["ids"]
        # idempotency: id appears only once
        assert body["ids"].count(lid) == 1

        # favorites list contains listing
        favs = api_client.get(f"{base_url}/api/favorites", headers=h)
        assert favs.status_code == 200
        assert any(x["listing_id"] == lid for x in favs.json())

    def test_favorites_reverse_chrono_order(self, base_url, api_client, seller, buyer):
        l1 = _create_listing(base_url, api_client, seller["token"], "ord1")
        time.sleep(1.1)
        l2 = _create_listing(base_url, api_client, seller["token"], "ord2")
        time.sleep(1.1)
        l3 = _create_listing(base_url, api_client, seller["token"], "ord3")

        h = {"Authorization": f"Bearer {buyer['token']}"}
        # Save in order l1, l2, l3 (l3 saved last → should appear first)
        for L in (l1, l2, l3):
            r = api_client.post(f"{base_url}/api/favorites/{L['listing_id']}", headers=h)
            assert r.status_code == 201
            time.sleep(1.1)

        favs = api_client.get(f"{base_url}/api/favorites", headers=h).json()
        # Filter to our three
        ids_in_order = [x["listing_id"] for x in favs
                        if x["listing_id"] in {l1["listing_id"], l2["listing_id"], l3["listing_id"]}]
        assert ids_in_order == [l3["listing_id"], l2["listing_id"], l1["listing_id"]], \
            f"wrong order: {ids_in_order}"

    def test_delete_favorite_removes_from_list(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "del")
        lid = listing["listing_id"]
        h = {"Authorization": f"Bearer {buyer['token']}"}

        api_client.post(f"{base_url}/api/favorites/{lid}", headers=h)
        d = api_client.delete(f"{base_url}/api/favorites/{lid}", headers=h)
        assert d.status_code == 200
        assert d.json()["removed"] == lid

        favs = api_client.get(f"{base_url}/api/favorites", headers=h).json()
        assert not any(x["listing_id"] == lid for x in favs)
        ids = api_client.get(f"{base_url}/api/favorites/ids", headers=h).json()
        assert lid not in ids["ids"]

    def test_deleted_listing_excluded_from_favorites(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "sdel")
        lid = listing["listing_id"]
        h_buyer = {"Authorization": f"Bearer {buyer['token']}"}
        h_seller = {"Authorization": f"Bearer {seller['token']}"}

        r = api_client.post(f"{base_url}/api/favorites/{lid}", headers=h_buyer)
        assert r.status_code == 201

        # Seller soft-deletes their listing
        d = api_client.delete(f"{base_url}/api/listings/{lid}", headers=h_seller)
        assert d.status_code == 200

        favs = api_client.get(f"{base_url}/api/favorites", headers=h_buyer).json()
        assert not any(x["listing_id"] == lid for x in favs), \
            "soft-deleted listing should be excluded from /api/favorites"


# ============================================================
# ADMIN - USERS
# ============================================================
class TestAdminUsers:
    def test_non_admin_cannot_list_users(self, base_url, api_client, buyer):
        r = api_client.get(f"{base_url}/api/admin/users",
                           headers={"Authorization": f"Bearer {buyer['token']}"})
        assert r.status_code == 403, r.text

    def test_admin_list_users(self, base_url, api_client, admin_token, buyer):
        r = api_client.get(f"{base_url}/api/admin/users",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        users = r.json()
        assert isinstance(users, list) and len(users) >= 1
        # ensure no password_hash / _id leaked
        for u in users:
            assert "password_hash" not in u
            assert "_id" not in u
        # buyer should appear
        assert any(u["email"] == buyer["email"].lower() for u in users)

    def test_admin_users_search_filter(self, base_url, api_client, admin_token, buyer):
        # Search by substring of email (case-insensitive)
        substr = buyer["email"].split("@")[0][5:12]  # middle slice
        r = api_client.get(f"{base_url}/api/admin/users",
                           params={"q": substr.upper()},
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        results = r.json()
        assert any(u["email"] == buyer["email"].lower() for u in results), \
            f"search for {substr!r} did not return buyer; got {[u['email'] for u in results]}"


# ============================================================
# ADMIN - BAN / UNBAN
# ============================================================
class TestAdminBan:
    def test_cannot_ban_admin(self, base_url, api_client, admin_token, admin_user):
        r = api_client.patch(f"{base_url}/api/admin/users/{admin_user['user_id']}/ban",
                             headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 400, r.text

    def test_ban_blocks_login_and_jwt_calls_then_unban(self, base_url, api_client, admin_token, make_user):
        # Create dedicated victim user
        victim = make_user("victim")
        uid = victim["user"]["user_id"]
        h_admin = {"Authorization": f"Bearer {admin_token}"}
        h_victim = {"Authorization": f"Bearer {victim['token']}"}

        # Sanity: /listings/mine works
        pre = api_client.get(f"{base_url}/api/listings/mine", headers=h_victim)
        assert pre.status_code == 200

        # Ban
        b = api_client.patch(f"{base_url}/api/admin/users/{uid}/ban", headers=h_admin)
        assert b.status_code == 200
        assert b.json() == {"user_id": uid, "is_banned": True}

        # Login now 403
        login = api_client.post(f"{base_url}/api/auth/login", json={
            "email": victim["email"], "password": victim["password"]})
        assert login.status_code == 403, f"expected 403 got {login.status_code}: {login.text}"

        # Existing JWT also 403 (current_user dependency)
        mine = api_client.get(f"{base_url}/api/listings/mine", headers=h_victim)
        assert mine.status_code == 403, f"banned JWT should 403, got {mine.status_code}: {mine.text}"

        # Unban (second toggle call)
        u = api_client.patch(f"{base_url}/api/admin/users/{uid}/ban", headers=h_admin)
        assert u.status_code == 200
        assert u.json() == {"user_id": uid, "is_banned": False}

        # Login works again
        login2 = api_client.post(f"{base_url}/api/auth/login", json={
            "email": victim["email"], "password": victim["password"]})
        assert login2.status_code == 200, login2.text


# ============================================================
# ADMIN - LISTINGS
# ============================================================
class TestAdminListings:
    def test_non_admin_delete_listing_forbidden(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "nonadmin_del")
        r = api_client.delete(f"{base_url}/api/listings/{listing['listing_id']}",
                              headers={"Authorization": f"Bearer {buyer['token']}"})
        assert r.status_code == 403, r.text

    def test_admin_list_and_filter_by_status(self, base_url, api_client, admin_token, seller):
        listing = _create_listing(base_url, api_client, seller["token"], "admfilter")
        lid = listing["listing_id"]
        h = {"Authorization": f"Bearer {admin_token}"}

        # Default (no status filter) -> returns all; must include our active one
        r_all = api_client.get(f"{base_url}/api/admin/listings", headers=h)
        assert r_all.status_code == 200
        assert any(x["listing_id"] == lid for x in r_all.json())

        # Filter active
        r_act = api_client.get(f"{base_url}/api/admin/listings",
                               params={"status": "active"}, headers=h)
        assert r_act.status_code == 200
        assert any(x["listing_id"] == lid for x in r_act.json())
        assert all(x["status"] == "active" for x in r_act.json())

        # Admin soft-deletes (even though not owner)
        d = api_client.delete(f"{base_url}/api/admin/listings/{lid}", headers=h)
        assert d.status_code == 200
        assert d.json()["deleted"] == lid

        # Now status=deleted includes it
        r_del = api_client.get(f"{base_url}/api/admin/listings",
                               params={"status": "deleted"}, headers=h)
        assert r_del.status_code == 200
        assert any(x["listing_id"] == lid for x in r_del.json())
        assert all(x["status"] == "deleted" for x in r_del.json())

        # And public /api/listings excludes it
        pub = api_client.get(f"{base_url}/api/listings").json()
        assert not any(x["listing_id"] == lid for x in pub)

    def test_admin_delete_nonexistent_returns_404(self, base_url, api_client, admin_token):
        r = api_client.delete(f"{base_url}/api/admin/listings/nope-{uuid.uuid4()}",
                              headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 404
