"""Tests for Chat Inbox / Threads endpoints (iteration 4).

Covers:
- POST /api/threads (create + idempotent, own listing 400, nonexistent 404,
  no-auth 401, deleted listing 404)
- POST /api/threads/{tid}/messages (buyer->seller unread_for_seller, seller->buyer
  unread_for_buyer, text empty/>2000 -> 422, stranger -> 404, updates thread's
  last_message / last_message_at / last_sender_id)
- GET /api/threads/{tid}/messages (sorted ascending by created_at; stranger -> 404)
- GET /api/threads (both roles, annotated role/other_name/unread_count,
  newest-activity first)
- GET /api/threads/{tid} (own thread, 404 for stranger)
- POST /api/threads/{tid}/read (zeros only the caller's side)
- GET /api/threads/unread/count (sums correct side across threads)
- /api/health returns email_configured:true
- Signup no longer returns dev_otp
"""
import time
import uuid

import pytest
import requests


# -------------------- Helpers --------------------
def _create_listing(base_url, api_client, token, title_suffix="", photos=None):
    payload = {
        "category_key": "tractor",
        "title": f"TEST_Thread_Listing_{title_suffix}_{uuid.uuid4().hex[:6]}",
        "details": {"brand": "Mahindra"}, "photos": photos or [],
        "price": 300000, "negotiable": True,
        "district": "Pune", "village": "TestVillage",
        "seller_name": "Thread Seller", "seller_mobile": "+919000012345",
    }
    r = api_client.post(f"{base_url}/api/listings", json=payload,
                        headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 201, r.text
    return r.json()


def _h(token):
    return {"Authorization": f"Bearer {token}"}


# -------------------- Fixtures --------------------
@pytest.fixture(scope="module")
def seller(make_user):
    return make_user("thr_seller")


@pytest.fixture(scope="module")
def buyer(make_user):
    return make_user("thr_buyer")


# -------------------- Signup / health behavior --------------------
class TestSignupNoDevOtp:
    def test_health_reports_email_configured_true(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/health")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ok"
        assert body["email_configured"] is True, body

    def test_signup_response_has_no_dev_otp(self, base_url, api_client):
        unique = uuid.uuid4().hex[:8]
        email = f"TEST_nodevotp_{unique}@example.com"
        r = api_client.post(f"{base_url}/api/auth/signup", json={
            "name": "NoDevOtp", "mobile": "+919000000777",
            "email": email, "password": "TestUser@123",
        })
        assert r.status_code == 202, r.text
        body = r.json()
        assert "dev_otp" not in body, body


# -------------------- POST /api/threads --------------------
class TestStartThread:
    def test_start_thread_returns_snapshot(self, base_url, api_client, seller, buyer):
        photo = "krishi-yanter/uploads/test/photo-thr.jpg"
        listing = _create_listing(base_url, api_client, seller["token"],
                                  "start", photos=[photo])
        r = api_client.post(f"{base_url}/api/threads",
                            json={"listing_id": listing["listing_id"]},
                            headers=_h(buyer["token"]))
        assert r.status_code == 201, r.text
        t = r.json()
        assert t["enquiry_id"]
        assert t["listing_id"] == listing["listing_id"]
        assert t["listing_title"] == listing["title"]
        assert t["listing_price"] == listing["price"]
        assert t["listing_photo"] == photo
        assert t["seller_id"] == seller["user"]["user_id"]
        assert t["buyer_id"] == buyer["user"]["user_id"]
        assert t["buyer_name"] == buyer["user"]["name"]
        assert t.get("channel") == "chat"
        assert t["unread_for_seller"] == 0
        assert t["unread_for_buyer"] == 0
        assert t["last_message"] is None
        assert t["last_message_at"] is None
        assert "_id" not in t

    def test_start_thread_is_idempotent(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "idemp")
        r1 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": listing["listing_id"]},
                             headers=_h(buyer["token"]))
        assert r1.status_code == 201
        r2 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": listing["listing_id"]},
                             headers=_h(buyer["token"]))
        assert r2.status_code == 201
        assert r1.json()["enquiry_id"] == r2.json()["enquiry_id"]

    def test_start_thread_on_own_listing_returns_400(
        self, base_url, api_client, seller
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "own")
        r = api_client.post(f"{base_url}/api/threads",
                            json={"listing_id": listing["listing_id"]},
                            headers=_h(seller["token"]))
        assert r.status_code == 400, r.text

    def test_start_thread_on_nonexistent_listing_returns_404(
        self, base_url, api_client, buyer
    ):
        r = api_client.post(f"{base_url}/api/threads",
                            json={"listing_id": f"nope-{uuid.uuid4()}"},
                            headers=_h(buyer["token"]))
        assert r.status_code == 404, r.text

    def test_start_thread_on_deleted_listing_returns_404(
        self, base_url, api_client, seller, buyer
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "del")
        lid = listing["listing_id"]
        d = api_client.delete(f"{base_url}/api/listings/{lid}",
                              headers=_h(seller["token"]))
        assert d.status_code == 200
        r = api_client.post(f"{base_url}/api/threads",
                            json={"listing_id": lid},
                            headers=_h(buyer["token"]))
        assert r.status_code == 404, r.text

    def test_start_thread_without_auth_returns_401(
        self, base_url, api_client, seller
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "noauth")
        r = requests.post(f"{base_url}/api/threads",
                          json={"listing_id": listing["listing_id"]}, timeout=15)
        assert r.status_code == 401, r.text


# -------------------- Messages --------------------
class TestMessages:
    def test_buyer_message_increments_unread_for_seller(
        self, base_url, api_client, seller, buyer
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "msg_b2s")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]

        r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": "Hello seller, available?"},
                            headers=_h(buyer["token"]))
        assert r.status_code == 201, r.text
        m = r.json()
        assert m["text"] == "Hello seller, available?"
        assert m["sender_id"] == buyer["user"]["user_id"]
        assert m["thread_id"] == tid
        assert m["msg_id"]

        t = api_client.get(f"{base_url}/api/threads/{tid}",
                           headers=_h(seller["token"])).json()
        assert t["last_message"] == "Hello seller, available?"
        assert t["last_sender_id"] == buyer["user"]["user_id"]
        assert t["last_message_at"]
        assert t["unread_for_seller"] == 1
        assert t["unread_for_buyer"] == 0

    def test_seller_message_increments_unread_for_buyer(
        self, base_url, api_client, seller, buyer
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "msg_s2b")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]

        r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": "Yes, come by tomorrow"},
                            headers=_h(seller["token"]))
        assert r.status_code == 201, r.text

        t = api_client.get(f"{base_url}/api/threads/{tid}",
                           headers=_h(buyer["token"])).json()
        assert t["last_message"] == "Yes, come by tomorrow"
        assert t["last_sender_id"] == seller["user"]["user_id"]
        assert t["unread_for_seller"] == 0
        assert t["unread_for_buyer"] == 1

    def test_message_empty_returns_422(self, base_url, api_client, seller, buyer):
        listing = _create_listing(base_url, api_client, seller["token"], "empty")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": ""}, headers=_h(buyer["token"]))
        assert r.status_code == 422, r.text

    def test_message_too_long_returns_422(
        self, base_url, api_client, seller, buyer
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "toolong")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": "x" * 2001},
                            headers=_h(buyer["token"]))
        assert r.status_code == 422, r.text

    def test_message_by_stranger_returns_404(
        self, base_url, api_client, seller, buyer, make_user
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "stranger")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        stranger = make_user("thr_stranger")
        r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": "sneaky"},
                            headers=_h(stranger["token"]))
        assert r.status_code == 404, r.text

    def test_get_messages_sorted_ascending(
        self, base_url, api_client, seller, buyer
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "sortmsg")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        texts = ["first", "second", "third"]
        for i, txt in enumerate(texts):
            sender = buyer if i % 2 == 0 else seller
            r = api_client.post(f"{base_url}/api/threads/{tid}/messages",
                                json={"text": txt}, headers=_h(sender["token"]))
            assert r.status_code == 201
            time.sleep(0.05)
        msgs = api_client.get(f"{base_url}/api/threads/{tid}/messages",
                              headers=_h(buyer["token"])).json()
        assert [m["text"] for m in msgs] == texts
        # ascending created_at
        for a, b in zip(msgs, msgs[1:]):
            assert a["created_at"] <= b["created_at"]

    def test_get_messages_forbidden_for_stranger_returns_404(
        self, base_url, api_client, seller, buyer, make_user
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "strgetmsg")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        stranger = make_user("thr_strgetmsg")
        r = api_client.get(f"{base_url}/api/threads/{tid}/messages",
                           headers=_h(stranger["token"]))
        assert r.status_code == 404, r.text


# -------------------- Thread list / get / read / unread-count --------------------
class TestThreadListAndRead:
    def test_list_threads_annotations_and_sort(
        self, base_url, api_client, make_user
    ):
        s = make_user("thr_list_s")
        b1 = make_user("thr_list_b1")
        b2 = make_user("thr_list_b2")
        l1 = _create_listing(base_url, api_client, s["token"], "list1")
        l2 = _create_listing(base_url, api_client, s["token"], "list2")

        t1 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": l1["listing_id"]},
                             headers=_h(b1["token"])).json()
        time.sleep(0.1)
        t2 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": l2["listing_id"]},
                             headers=_h(b2["token"])).json()
        # b1 sends message in t1 -> this makes t1 the newest-activity thread
        time.sleep(0.1)
        api_client.post(f"{base_url}/api/threads/{t1['enquiry_id']}/messages",
                        json={"text": "ping"}, headers=_h(b1["token"]))

        # seller view: both threads, role=seller, newest-activity first
        slist = api_client.get(f"{base_url}/api/threads",
                               headers=_h(s["token"])).json()
        s_ours = [t for t in slist
                  if t["enquiry_id"] in (t1["enquiry_id"], t2["enquiry_id"])]
        assert len(s_ours) == 2
        for t in s_ours:
            assert t["role"] == "seller"
            assert "unread_count" in t
            assert "other_name" in t
        # t1 should come before t2 for seller (t1 has last_message_at, t2 doesn't
        # but t2 was created after t1; fallback sort uses created_at. After the
        # message, t1's last_message_at > t2's created_at.)
        assert s_ours[0]["enquiry_id"] == t1["enquiry_id"]
        # t1 unread for seller == 1 (b1's message)
        t1_for_s = next(t for t in s_ours if t["enquiry_id"] == t1["enquiry_id"])
        assert t1_for_s["unread_count"] == 1
        assert t1_for_s["other_name"] == b1["user"]["name"]

        # buyer b1 view: only their one thread, role=buyer, unread_count=0
        blist = api_client.get(f"{base_url}/api/threads",
                               headers=_h(b1["token"])).json()
        b_ours = [t for t in blist if t["enquiry_id"] == t1["enquiry_id"]]
        assert len(b_ours) == 1
        assert b_ours[0]["role"] == "buyer"
        assert b_ours[0]["unread_count"] == 0
        assert b_ours[0]["other_name"]  # seller name/placeholder, not empty
        # buyer must NOT see other buyer's thread
        assert not any(t["enquiry_id"] == t2["enquiry_id"] for t in blist)

    def test_get_thread_404_for_stranger(
        self, base_url, api_client, seller, buyer, make_user
    ):
        listing = _create_listing(base_url, api_client, seller["token"], "getstr")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(buyer["token"])).json()["enquiry_id"]
        stranger = make_user("thr_getstr")
        r = api_client.get(f"{base_url}/api/threads/{tid}",
                           headers=_h(stranger["token"]))
        assert r.status_code == 404, r.text

    def test_mark_read_zeros_only_caller_side(
        self, base_url, api_client, make_user
    ):
        s = make_user("thr_read_s")
        b = make_user("thr_read_b")
        listing = _create_listing(base_url, api_client, s["token"], "read")
        tid = api_client.post(f"{base_url}/api/threads",
                              json={"listing_id": listing["listing_id"]},
                              headers=_h(b["token"])).json()["enquiry_id"]
        # buyer sends 2 messages (unread_for_seller=2)
        for _ in range(2):
            api_client.post(f"{base_url}/api/threads/{tid}/messages",
                            json={"text": "hi"}, headers=_h(b["token"]))
        # seller sends 1 message (unread_for_buyer=1)
        api_client.post(f"{base_url}/api/threads/{tid}/messages",
                        json={"text": "reply"}, headers=_h(s["token"]))

        pre = api_client.get(f"{base_url}/api/threads/{tid}",
                             headers=_h(s["token"])).json()
        assert pre["unread_for_seller"] == 2
        assert pre["unread_for_buyer"] == 1

        # seller marks read -> only seller side zeros
        r = api_client.post(f"{base_url}/api/threads/{tid}/read",
                            headers=_h(s["token"]))
        assert r.status_code == 200
        mid = api_client.get(f"{base_url}/api/threads/{tid}",
                             headers=_h(s["token"])).json()
        assert mid["unread_for_seller"] == 0
        assert mid["unread_for_buyer"] == 1

        # buyer marks read -> only buyer side zeros
        r2 = api_client.post(f"{base_url}/api/threads/{tid}/read",
                             headers=_h(b["token"]))
        assert r2.status_code == 200
        post = api_client.get(f"{base_url}/api/threads/{tid}",
                              headers=_h(b["token"])).json()
        assert post["unread_for_seller"] == 0
        assert post["unread_for_buyer"] == 0

    def test_unread_count_sums_correct_side(
        self, base_url, api_client, make_user
    ):
        s = make_user("thr_cnt_s")
        b1 = make_user("thr_cnt_b1")
        b2 = make_user("thr_cnt_b2")
        # seller unread count across 2 threads
        l1 = _create_listing(base_url, api_client, s["token"], "cnt1")
        l2 = _create_listing(base_url, api_client, s["token"], "cnt2")
        t1 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": l1["listing_id"]},
                             headers=_h(b1["token"])).json()["enquiry_id"]
        t2 = api_client.post(f"{base_url}/api/threads",
                             json={"listing_id": l2["listing_id"]},
                             headers=_h(b2["token"])).json()["enquiry_id"]
        # b1 sends 2 msgs, b2 sends 3 msgs -> seller unread total = 5
        for _ in range(2):
            api_client.post(f"{base_url}/api/threads/{t1}/messages",
                            json={"text": "a"}, headers=_h(b1["token"]))
        for _ in range(3):
            api_client.post(f"{base_url}/api/threads/{t2}/messages",
                            json={"text": "b"}, headers=_h(b2["token"]))

        c = api_client.get(f"{base_url}/api/threads/unread/count",
                           headers=_h(s["token"])).json()
        assert c == {"count": 5}, c

        # buyer b1 has unread_for_buyer=0 across their thread
        c_b1 = api_client.get(f"{base_url}/api/threads/unread/count",
                              headers=_h(b1["token"])).json()
        assert c_b1 == {"count": 0}, c_b1

        # Seller replies 4 times in t1 -> buyer b1 unread = 4
        for _ in range(4):
            api_client.post(f"{base_url}/api/threads/{t1}/messages",
                            json={"text": "ok"}, headers=_h(s["token"]))
        c_b1b = api_client.get(f"{base_url}/api/threads/unread/count",
                               headers=_h(b1["token"])).json()
        assert c_b1b == {"count": 4}, c_b1b

        # seller read-marks t1 -> seller unread total drops to 3 (just from t2)
        api_client.post(f"{base_url}/api/threads/{t1}/read",
                        headers=_h(s["token"]))
        c2 = api_client.get(f"{base_url}/api/threads/unread/count",
                            headers=_h(s["token"])).json()
        assert c2 == {"count": 3}, c2

    def test_thread_endpoints_require_auth(self, base_url):
        for method, path in [
            ("post", "/api/threads"),
            ("get", "/api/threads"),
            ("get", "/api/threads/unread/count"),
            ("get", "/api/threads/any-id"),
            ("get", "/api/threads/any-id/messages"),
            ("post", "/api/threads/any-id/messages"),
            ("post", "/api/threads/any-id/read"),
        ]:
            fn = getattr(requests, method)
            kw = {"json": {}} if method == "post" else {}
            r = fn(f"{base_url}{path}", timeout=15, **kw)
            assert r.status_code == 401, f"{method} {path} -> {r.status_code}"


# -------------------- Regression: enquiries still work --------------------
class TestEnquiriesRegression:
    def test_enquiry_create_and_mine_still_work(
        self, base_url, api_client, make_user
    ):
        s = make_user("regr_enq_s")
        b = make_user("regr_enq_b")
        listing = _create_listing(base_url, api_client, s["token"], "regr")
        r = api_client.post(f"{base_url}/api/enquiries",
                            json={"listing_id": listing["listing_id"],
                                  "channel": "call"},
                            headers=_h(b["token"]))
        assert r.status_code == 201, r.text
        eid = r.json()["enquiry_id"]
        mine = api_client.get(f"{base_url}/api/enquiries/mine",
                              headers=_h(s["token"])).json()
        assert any(e["enquiry_id"] == eid for e in mine)
        c = api_client.get(f"{base_url}/api/enquiries/unread-count",
                           headers=_h(s["token"])).json()
        assert c["count"] >= 1
        ra = api_client.post(f"{base_url}/api/enquiries/read-all",
                             headers=_h(s["token"]))
        assert ra.status_code == 200
        c2 = api_client.get(f"{base_url}/api/enquiries/unread-count",
                            headers=_h(s["token"])).json()
        assert c2 == {"count": 0}
