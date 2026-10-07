"""Tests for buyer enquiries / seller inbox endpoints (iteration 3).

Covers: POST /api/enquiries (call/whatsapp, own-listing 400, nonexistent 404,
no-auth 401, invalid channel 422, 10-min dedupe), GET /api/enquiries/mine
(seller scoping + newest-first sort), GET /api/enquiries/unread-count,
POST /api/enquiries/read-all.
"""
import uuid
import time
import pytest
import requests




def _create_listing(base_url, api_client, token, title_suffix="", photos=None):
    payload = {
        "category_key": "tractor",
        "title": f"TEST_Enq_Listing_{title_suffix}_{uuid.uuid4().hex[:6]}",
        "details": {"brand": "Mahindra"}, "photos": photos or [],
        "price": 250000, "negotiable": True,
        "district": "Nashik", "village": "Ozarkhed",
        "seller_name": "Seller", "seller_mobile": "+919000000098",
    }
    r = api_client.post(f"{base_url}/api/listings", json=payload,
                        headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 201, r.text
    return r.json()


def _enquire(base_url, api_client, token, listing_id, channel):
    return api_client.post(f"{base_url}/api/enquiries",
                           json={"listing_id": listing_id, "channel": channel},
                           headers={"Authorization": f"Bearer {token}"})


# ---------- Fixtures (isolated per test class where state matters) ----------
@pytest.fixture(scope="module")
def seller(make_user):
    return make_user("enq_seller")


@pytest.fixture(scope="module")
def buyer(make_user):
    return make_user("enq_buyer")


# ============================================================
# ENQUIRY CREATION
# ============================================================
class TestEnquiryCreate:
    def test_create_call_enquiry_with_full_fields(self, base_url, api_client, seller, buyer):
        """POST /api/enquiries (call) snapshots listing + buyer info, read=false."""
        photo = "krishi-yanter/uploads/test/photo1.jpg"
        listing = _create_listing(base_url, api_client, seller["token"], "call", photos=[photo])
        lid = listing["listing_id"]

        r = _enquire(base_url, api_client, buyer["token"], lid, "call")
        assert r.status_code == 201, r.text
        e = r.json()

        # Snapshot fields from listing
        assert e["listing_id"] == lid
        assert e["listing_title"] == listing["title"]
        assert e["listing_price"] == listing["price"]
        assert e["listing_photo"] == photo
        assert e["seller_id"] == seller["user"]["user_id"]
        # Buyer info
        assert e["buyer_id"] == buyer["user"]["user_id"]
        assert e["buyer_name"] == buyer["user"]["name"]
        assert e["buyer_mobile"] == buyer["user"]["mobile"]
        # Channel + read state + ids
        assert e["channel"] == "call"
        assert e["read"] is False
        assert e["enquiry_id"]
        assert e["created_at"]
        assert "_id" not in e

    def test_create_whatsapp_enquiry(self, base_url, api_client, seller, buyer):
        """POST /api/enquiries with channel whatsapp works."""
        listing = _create_listing(base_url, api_client, seller["token"], "wa")
        r = _enquire(base_url, api_client, buyer["token"], listing["listing_id"], "whatsapp")
        assert r.status_code == 201, r.text
        assert r.json()["channel"] == "whatsapp"

    def test_enquiry_on_own_listing_returns_400(self, base_url, api_client, seller):
        listing = _create_listing(base_url, api_client, seller["token"], "own")
        r = _enquire(base_url, api_client, seller["token"], listing["listing_id"], "call")
        assert r.status_code == 400, r.text

    def test_enquiry_on_nonexistent_listing_returns_404(self, base_url, api_client, buyer):
        r = _enquire(base_url, api_client, buyer["token"], f"nope-{uuid.uuid4()}", "call")
        assert r.status_code == 404, r.text

    def test_enquiry_on_deleted_listing_returns_404(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "del404")
        lid = listing["listing_id"]
        d = api_client.delete(f"{base_url}/api/listings/{lid}",
                              headers={"Authorization": f"Bearer {seller['token']}"})
        assert d.status_code == 200
        r = _enquire(base_url, api_client, buyer["token"], lid, "call")
        assert r.status_code == 404, r.text

    def test_enquiry_without_auth_returns_401(self, base_url, api_client, seller):
        listing = _create_listing(base_url, api_client, seller["token"], "noauth")
        r = requests.post(f"{base_url}/api/enquiries",
                          json={"listing_id": listing["listing_id"], "channel": "call"},
                          timeout=15)
        assert r.status_code == 401, r.text

    def test_enquiry_invalid_channel_returns_422(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "badchan")
        r = _enquire(base_url, api_client, buyer["token"], listing["listing_id"], "sms")
        assert r.status_code == 422, r.text


# ============================================================
# DEDUPE (same buyer + listing within 10 minutes)
# ============================================================
class TestEnquiryDedupe:
    def test_dedupe_within_10_minutes(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "dedupe")
        lid = listing["listing_id"]
        h_seller = {"Authorization": f"Bearer {seller['token']}"}

        r1 = _enquire(base_url, api_client, buyer["token"], lid, "call")
        assert r1.status_code == 201, r1.text
        e1 = r1.json()

        # Second POST (different channel, same buyer+listing) -> same enquiry, no new doc
        r2 = _enquire(base_url, api_client, buyer["token"], lid, "whatsapp")
        assert r2.status_code in (200, 201), r2.text
        e2 = r2.json()
        assert e2["enquiry_id"] == e1["enquiry_id"], "dedupe should return the same enquiry"

        # Verify only ONE doc exists for this (buyer, listing) pair in seller inbox
        inbox = api_client.get(f"{base_url}/api/enquiries/mine", headers=h_seller).json()
        matches = [e for e in inbox if e["listing_id"] == lid and e["buyer_id"] == buyer["user"]["user_id"]]
        assert len(matches) == 1, f"expected 1 enquiry doc, got {len(matches)}"

    def test_different_buyers_create_separate_enquiries(self, base_url, api_client, seller, make_user):
        listing = _create_listing(base_url, api_client, seller["token"], "multibuyer")
        lid = listing["listing_id"]
        buyer_a = make_user("enq_ba")
        buyer_b = make_user("enq_bb")

        r1 = _enquire(base_url, api_client, buyer_a["token"], lid, "call")
        r2 = _enquire(base_url, api_client, buyer_b["token"], lid, "call")
        assert r1.status_code == 201 and r2.status_code == 201
        assert r1.json()["enquiry_id"] != r2.json()["enquiry_id"]


# ============================================================
# SELLER INBOX (/api/enquiries/mine)
# ============================================================
class TestEnquiryInbox:
    def test_seller_sees_enquiry_buyer_does_not(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "scope")
        lid = listing["listing_id"]
        r = _enquire(base_url, api_client, buyer["token"], lid, "call")
        assert r.status_code == 201
        eid = r.json()["enquiry_id"]

        # Seller inbox contains it
        seller_inbox = api_client.get(f"{base_url}/api/enquiries/mine",
                                      headers={"Authorization": f"Bearer {seller['token']}"}).json()
        assert any(e["enquiry_id"] == eid for e in seller_inbox)

        # Buyer inbox does NOT contain it (buyer is not the seller)
        buyer_inbox = api_client.get(f"{base_url}/api/enquiries/mine",
                                     headers={"Authorization": f"Bearer {buyer['token']}"}).json()
        assert not any(e["enquiry_id"] == eid for e in buyer_inbox)

    def test_mine_returns_only_own_enquiries(self, base_url, api_client, buyer, make_user):
        """A seller only sees enquiries for their own listings, not others'."""
        other_seller = make_user("enq_other")
        listing = _create_listing(base_url, api_client, other_seller["token"], "isolation")
        lid = listing["listing_id"]
        r = _enquire(base_url, api_client, buyer["token"], lid, "call")
        assert r.status_code == 201
        eid = r.json()["enquiry_id"]

        # other_seller sees it
        inbox = api_client.get(f"{base_url}/api/enquiries/mine",
                               headers={"Authorization": f"Bearer {other_seller['token']}"}).json()
        assert any(e["enquiry_id"] == eid for e in inbox)
        # every item belongs to other_seller
        assert all(e["seller_id"] == other_seller["user"]["user_id"] for e in inbox)

    def test_mine_sorted_newest_first(self, base_url, api_client, make_user):
        s = make_user("enq_sort_s")
        b = make_user("enq_sort_b")
        h = {"Authorization": f"Bearer {s['token']}"}

        eids = []
        for i in range(3):
            listing = _create_listing(base_url, api_client, s["token"], f"sort{i}")
            r = _enquire(base_url, api_client, b["token"], listing["listing_id"], "call")
            assert r.status_code == 201
            eids.append(r.json()["enquiry_id"])
            time.sleep(1.1)

        inbox = api_client.get(f"{base_url}/api/enquiries/mine", headers=h).json()
        ours = [e["enquiry_id"] for e in inbox if e["enquiry_id"] in set(eids)]
        assert ours == [eids[2], eids[1], eids[0]], f"wrong order: {ours}"


# ============================================================
# UNREAD COUNT + READ-ALL
# ============================================================
class TestUnreadAndReadAll:
    def test_unread_count_and_read_all(self, base_url, api_client, make_user):
        s = make_user("enq_unread_s")
        b1 = make_user("enq_unread_b1")
        b2 = make_user("enq_unread_b2")
        h_s = {"Authorization": f"Bearer {s['token']}"}

        # Fresh seller -> count starts at 0
        c0 = api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_s)
        assert c0.status_code == 200
        assert c0.json() == {"count": 0}

        # Two enquiries from two buyers -> count 2
        for b in (b1, b2):
            listing = _create_listing(base_url, api_client, s["token"], f"unread{uuid.uuid4().hex[:4]}")
            r = _enquire(base_url, api_client, b["token"], listing["listing_id"], "call")
            assert r.status_code == 201
        c1 = api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_s).json()
        assert c1 == {"count": 2}, c1

        # read-all -> count 0
        ra = api_client.post(f"{base_url}/api/enquiries/read-all", headers=h_s)
        assert ra.status_code == 200
        c2 = api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_s).json()
        assert c2 == {"count": 0}, c2

        # Inbox items all read=true
        inbox = api_client.get(f"{base_url}/api/enquiries/mine", headers=h_s).json()
        assert all(e["read"] is True for e in inbox)

        # New enquiry after read-all -> count 1
        listing = _create_listing(base_url, api_client, s["token"], "unread_new")
        r = _enquire(base_url, api_client, b1["token"], listing["listing_id"], "whatsapp")
        assert r.status_code == 201
        c3 = api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_s).json()
        assert c3 == {"count": 1}, c3

    def test_unread_count_and_read_all_require_auth(self, base_url):
        r1 = requests.get(f"{base_url}/api/enquiries/unread-count", timeout=15)
        r2 = requests.post(f"{base_url}/api/enquiries/read-all", timeout=15)
        r3 = requests.get(f"{base_url}/api/enquiries/mine", timeout=15)
        assert r1.status_code == 401 and r2.status_code == 401 and r3.status_code == 401

    def test_read_all_does_not_touch_other_sellers(self, base_url, api_client, make_user):
        s_a = make_user("enq_ra_a")
        s_b = make_user("enq_ra_b")
        buyer = make_user("enq_ra_buyer")
        h_a = {"Authorization": f"Bearer {s_a['token']}"}
        h_b = {"Authorization": f"Bearer {s_b['token']}"}

        la = _create_listing(base_url, api_client, s_a["token"], "ra_a")
        lb = _create_listing(base_url, api_client, s_b["token"], "ra_b")
        assert _enquire(base_url, api_client, buyer["token"], la["listing_id"], "call").status_code == 201
        assert _enquire(base_url, api_client, buyer["token"], lb["listing_id"], "call").status_code == 201

        # Seller A reads all; seller B's unread must remain 1
        api_client.post(f"{base_url}/api/enquiries/read-all", headers=h_a)
        assert api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_a).json() == {"count": 0}
        assert api_client.get(f"{base_url}/api/enquiries/unread-count", headers=h_b).json() == {"count": 1}
