#!/usr/bin/env python3
"""Grant (or revoke) admin access for an email in the Krishi Yanter database.

Why this exists
---------------
`ADMIN_EMAIL` in the environment is only used when the server *creates* an admin
account for the first time. If that email already existed as a normal signed-up
user, the old code silently skipped it and the account never got `role: "admin"`,
so the Admin Dashboard disappeared from the app. The server has since been fixed
to promote an existing verified account on startup — this script does the same
thing immediately, without waiting for a deploy.

Usage
-----
    # see every admin and the current role of one email (read-only)
    python backend/set_admin.py --check your@email.com

    # grant admin
    python backend/set_admin.py --grant your@email.com

    # remove admin (e.g. the old seeded account)
    python backend/set_admin.py --revoke old@email.com

Credentials are read from backend/.env (MONGO_URL, DB_NAME).
"""
import argparse
import os
import sys
from pathlib import Path

try:
    from dotenv import load_dotenv
except ModuleNotFoundError:
    sys.exit(
        "Missing dependency: python-dotenv\n"
        "Install the backend requirements first:\n"
        "    pip install -r backend/requirements.txt"
    )

try:
    from pymongo import MongoClient
except ModuleNotFoundError:
    sys.exit(
        "Missing dependency: pymongo\n"
        "Install the backend requirements first:\n"
        "    pip install -r backend/requirements.txt"
    )

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME")
ADMIN_EMAIL = (os.environ.get("ADMIN_EMAIL") or "").strip().lower()


def get_db():
    if not MONGO_URL or not DB_NAME:
        sys.exit("MONGO_URL / DB_NAME missing from backend/.env")
    kwargs = {}
    low = MONGO_URL.lower()
    if MONGO_URL.startswith("mongodb+srv://") or "tls=true" in low or "ssl=true" in low:
        import certifi
        kwargs["tlsCAFile"] = certifi.where()
    return MongoClient(MONGO_URL, **kwargs)[DB_NAME]


def show(db, only: str | None = None):
    print(f"database: {DB_NAME}")
    print(f"ADMIN_EMAIL in backend/.env: {ADMIN_EMAIL or '(not set)'}")
    print()
    admins = list(db.users.find({"role": "admin"}, {"_id": 0, "email": 1, "name": 1}))
    print(f"accounts with role='admin' ({len(admins)}):")
    for a in admins:
        mark = "  <- matches ADMIN_EMAIL" if a["email"] == ADMIN_EMAIL else "  <- NOT the configured ADMIN_EMAIL"
        print(f"   {a['email']}{mark}")
    if not admins:
        print("   (none — nobody currently has admin access)")
    print()
    if only:
        email = only.strip().lower()
        u = db.users.find_one({"email": email}, {"_id": 0, "email": 1, "name": 1, "role": 1, "email_verified": 1})
        if not u:
            print(f"{email}: NO ACCOUNT FOUND (sign up with it in the app first)")
        else:
            print(f"{email}: role={u.get('role')!r}  email_verified={u.get('email_verified')}")
            if u.get("role") != "admin":
                print("   -> this is why the Admin Dashboard is hidden in the app")


def main():
    ap = argparse.ArgumentParser(description="Grant or revoke Krishi Yanter admin access")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--check", metavar="EMAIL", help="show admins and this account's role (read-only)")
    g.add_argument("--grant", metavar="EMAIL", help="give this account the admin role")
    g.add_argument("--revoke", metavar="EMAIL", help="remove the admin role from this account")
    g.add_argument(
        "--revoke-all-others",
        action="store_true",
        help=f"demote EVERY admin except ADMIN_EMAIL ({ADMIN_EMAIL or 'not set'})",
    )
    args = ap.parse_args()

    db = get_db()

    if args.check:
        show(db, args.check)
        return

    # ---- make ADMIN_EMAIL the only admin ----
    if args.revoke_all_others:
        if not ADMIN_EMAIL:
            sys.exit("ADMIN_EMAIL is not set in backend/.env — refusing to touch any roles.")
        keeper = db.users.find_one({"email": ADMIN_EMAIL}, {"_id": 0, "email": 1, "role": 1})
        others = list(db.users.find({"role": "admin", "email": {"$ne": ADMIN_EMAIL}},
                                    {"_id": 0, "email": 1}))
        if not others:
            print(f"Nothing to do — {ADMIN_EMAIL} is already the only admin.")
        else:
            print(f"The only admin will be: {ADMIN_EMAIL}"
                  + ("" if keeper else "   (WARNING: that account does not exist yet!)"))
            print(f"Admin access will be REMOVED from {len(others)} account(s):")
            for o in others:
                print(f"   - {o['email']}")
            if not keeper:
                sys.exit(
                    "\nRefusing to continue: ADMIN_EMAIL has no account, so this would "
                    "leave the app with ZERO admins.\n"
                    "Sign up / verify that email first, then run this again."
                )
            if keeper.get("role") != "admin":
                print(f"Note: {ADMIN_EMAIL} is not admin yet — promoting it now.")
                db.users.update_one({"email": ADMIN_EMAIL}, {"$set": {"role": "admin"}})
            res = db.users.update_many(
                {"role": "admin", "email": {"$ne": ADMIN_EMAIL}}, {"$set": {"role": "user"}}
            )
            print(f"\n✅ removed admin from {res.modified_count} account(s)")
        print()
        show(db)
        return

    email = (args.grant or args.revoke).strip().lower()
    user = db.users.find_one({"email": email}, {"_id": 0, "email": 1, "role": 1, "email_verified": 1})
    if not user:
        sys.exit(f"No account found for {email}. Sign up with that email in the app first.")

    if args.grant:
        if not user.get("email_verified"):
            print(f"WARNING: {email} is not email-verified yet.")
            print("         The app's admin check only trusts role, and the server only")
            print("         auto-promotes verified accounts. Verify it in the app first")
            print("         to stay consistent with server behaviour.")
        db.users.update_one({"email": email}, {"$set": {"role": "admin"}})
        print(f"✅ granted admin: {email}")
    else:
        if email == ADMIN_EMAIL:
            sys.exit(
                f"Refusing to revoke {email}: it is the configured ADMIN_EMAIL. "
                "Change ADMIN_EMAIL first, or you will lock yourself out."
            )
        db.users.update_one({"email": email}, {"$set": {"role": "user"}})
        print(f"✅ revoked admin: {email}")
        print("   that account is now a normal user")

    print()
    show(db)


if __name__ == "__main__":
    main()
