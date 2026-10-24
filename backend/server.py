"""Krishi Yanter - Agricultural Marketplace Backend."""
import os
import asyncio
import hmac
import hashlib
import json
import mimetypes
import re
import secrets
import time
import uuid
import certifi
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional, List, Any, Dict

import bcrypt
import jwt
import requests
import httpx
import boto3
from botocore.config import Config
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query, BackgroundTasks
from fastapi.responses import Response
from fastapi.security import OAuth2PasswordBearer
from fastapi.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s %(message)s')
logger = logging.getLogger("krishiyanter")

# ---- Config ----
MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
JWT_SECRET = os.environ['JWT_SECRET']
JWT_ISSUER = os.environ.get('JWT_ISSUER', 'krishi-yanter')
# Sessions are meant to survive until the user taps Logout. The default is 10 years
# (~5256000 minutes) and clients silently rotate the token on every app start via
# POST /api/auth/refresh, so the effective session never expires in practice.
JWT_MINUTES = int(os.environ.get('JWT_MINUTES', '5256000'))
OTP_PEPPER = os.environ['OTP_PEPPER'].encode()
ADMIN_EMAIL = os.environ.get('ADMIN_EMAIL', 'admin@krishiyanter.com').lower()
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'Admin@KrishiYanter2026')
ADMIN_NAME = os.environ.get('ADMIN_NAME', 'Krishi Yanter Admin')
ADMIN_MOBILE = os.environ.get('ADMIN_MOBILE', '+919999999999')


def norm_phone(value: Optional[str]) -> Optional[str]:
    """Indian mobile number -> E.164 (+91XXXXXXXXXX).

    Accepts the bare 10 digits ("9876543210") as well as "+91 98765 43210",
    "09876543210" and "919876543210". Returns None when it is not a plausible
    Indian mobile (must be 10 digits and start with 6-9).
    """
    if not value:
        return None
    digits = re.sub(r"\D", "", str(value))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in "6789":
        return None
    return "+91" + digits


# Admin phone identity. Set ADMIN_MOBILE in Railway as the bare 10-digit number
# (e.g. 9876543210) - +91 is added here. Change the variable and the admin
# account follows on the next restart; nothing else to edit.
ADMIN_PHONE = norm_phone(os.environ.get('ADMIN_MOBILE', ''))

# ---- Email Config (Google HTTPS Webhook / Brevo fallback) ----
GMAIL_WEBHOOK_URL = os.environ.get('GMAIL_WEBHOOK_URL', '').strip()
BREVO_API_KEY = os.environ.get('BREVO_API_KEY', '').strip()
EMAIL_CONFIGURED = bool(GMAIL_WEBHOOK_URL or BREVO_API_KEY)

# ---- SMS OTP delivery ----------------------------------------------------
# Two providers are supported. Pick one with SMS_PROVIDER, otherwise it is
# inferred from whichever key is present.
#
#   2factor  -> GET https://2factor.in/API/V1/{key}/SMS/+91{number}/{otp}/{template}
#               AUTOGEN lets 2Factor generate the code (their default flow), in
#               which case we store the returned session id and verify through
#               their API. TWO_FACTOR_OTP_MODE="manual" makes us own the code.
#   fast2sms -> FAST2SMS_ROUTE="otp" (/dev/otp/send, needs a DLT template id)
#               FAST2SMS_ROUTE="q"   (/dev/bulkV2 quick route, no DLT, throttled)
SMS_PROVIDER = os.environ.get('SMS_PROVIDER', '').strip().lower()

TWO_FACTOR_API_KEY = os.environ.get('TWO_FACTOR_API_KEY', '').strip()
TWO_FACTOR_TEMPLATE = os.environ.get('TWO_FACTOR_TEMPLATE', 'OTP1').strip()
# Country code prepended to the 10-digit number in the URL. Users only ever type
# the 10 digits; this keeps the +91 in the request, as 2Factor expects.
TWO_FACTOR_COUNTRY_CODE = os.environ.get('TWO_FACTOR_COUNTRY_CODE', '+91').strip()
# "autogen" (2Factor generates the OTP) or "manual" (we generate and verify it).
TWO_FACTOR_OTP_MODE = os.environ.get('TWO_FACTOR_OTP_MODE', 'autogen').strip().lower()
if TWO_FACTOR_OTP_MODE not in ('autogen', 'manual'):
    TWO_FACTOR_OTP_MODE = 'autogen'

FAST2SMS_API_KEY = os.environ.get('FAST2SMS_API_KEY', '').strip()
FAST2SMS_ROUTE = os.environ.get('FAST2SMS_ROUTE', 'otp').strip().lower()
FAST2SMS_OTP_ID = os.environ.get('FAST2SMS_OTP_ID', '').strip()
FAST2SMS_CONFIGURED = bool(FAST2SMS_API_KEY) and (
    FAST2SMS_ROUTE == 'q' or bool(FAST2SMS_OTP_ID)
)

if SMS_PROVIDER not in ('2factor', 'fast2sms', 'none'):
    SMS_PROVIDER = '2factor' if TWO_FACTOR_API_KEY else ('fast2sms' if FAST2SMS_API_KEY else 'none')

SMS_CONFIGURED = (
    (SMS_PROVIDER == '2factor' and bool(TWO_FACTOR_API_KEY))
    or (SMS_PROVIDER == 'fast2sms' and FAST2SMS_CONFIGURED)
)

OTP_TTL_MINUTES = int(os.environ.get('OTP_TTL_MINUTES', '5'))
OTP_MAX_ATTEMPTS = int(os.environ.get('OTP_MAX_ATTEMPTS', '5'))
OTP_RESEND_SECONDS = int(os.environ.get('OTP_RESEND_SECONDS', '60'))

# ---- Cloudflare R2 Storage Config (with safe local-disk fallback) ----
R2_ACCESS_KEY_ID = os.environ.get('R2_ACCESS_KEY_ID', '').strip()
R2_SECRET_ACCESS_KEY = os.environ.get('R2_SECRET_ACCESS_KEY', '').strip()
R2_BUCKET = os.environ.get('R2_BUCKET', 'krishiyanter-uploads')
R2_ENDPOINT_URL = os.environ.get('R2_ENDPOINT_URL', '').strip()


def _is_placeholder(v: str) -> bool:
    low = (v or "").lower()
    return (not v) or ("your_" in low) or ("your-account" in low) or ("youraccount" in low) or ("account_id" in low)


R2_CONFIGURED = (
    bool(R2_ACCESS_KEY_ID) and bool(R2_SECRET_ACCESS_KEY) and bool(R2_ENDPOINT_URL)
    and not _is_placeholder(R2_ACCESS_KEY_ID)
    and not _is_placeholder(R2_SECRET_ACCESS_KEY)
    and not _is_placeholder(R2_ENDPOINT_URL)
    and R2_ENDPOINT_URL.startswith("http")
)

r2_client = None
if R2_CONFIGURED:
    try:
        r2_client = boto3.client(
            's3',
            endpoint_url=R2_ENDPOINT_URL,
            aws_access_key_id=R2_ACCESS_KEY_ID,
            aws_secret_access_key=R2_SECRET_ACCESS_KEY,
            region_name='auto',
            config=Config(signature_version='s3v4')
        )
    except Exception as e:
        logging.getLogger("krishiyanter").error(f"R2 init failed, falling back to local storage: {e}")
        r2_client = None

APP_NAME = "krishi-yanter"
LOCAL_STORAGE_DIR = ROOT_DIR / "local_uploads"

# ---- Push Notifications ---------------------------------------------------
# Primary provider is Firebase Cloud Messaging (HTTP v1), using the same
# Firebase project the Android app is built against (frontend/google-services.json).
# This is what makes a notification appear in the phone's tray even when the
# app is closed or killed - an in-app bell entry alone cannot do that.
#
# Credentials: download a service-account key from
#   Firebase Console -> Project settings -> Service accounts -> Generate new private key
# then set ONE of:
#   FCM_SERVICE_ACCOUNT_JSON = <the whole JSON on one line>
#   FCM_PROJECT_ID + FCM_CLIENT_EMAIL + FCM_PRIVATE_KEY
# The legacy Emergent relay is still supported if EMERGENT_PUSH_KEY is a real key.
FCM_PROJECT_ID = os.environ.get("FCM_PROJECT_ID", "krishi-yanter").strip()
FCM_CLIENT_EMAIL = os.environ.get("FCM_CLIENT_EMAIL", "").strip()
FCM_PRIVATE_KEY = os.environ.get("FCM_PRIVATE_KEY", "").replace("\\n", "\n").strip()
FCM_SERVICE_ACCOUNT_JSON = os.environ.get("FCM_SERVICE_ACCOUNT_JSON", "").strip()

_fcm_creds: Optional[Dict[str, str]] = None
if FCM_SERVICE_ACCOUNT_JSON:
    try:
        _info = json.loads(FCM_SERVICE_ACCOUNT_JSON)
        _fcm_creds = {
            "project_id": str(_info.get("project_id") or FCM_PROJECT_ID),
            "client_email": _info["client_email"],
            "private_key": _info["private_key"],
        }
    except Exception as e:  # pragma: no cover - config error path
        logger.error(f"FCM_SERVICE_ACCOUNT_JSON is set but could not be parsed: {e}")
elif FCM_CLIENT_EMAIL and FCM_PRIVATE_KEY:
    _fcm_creds = {
        "project_id": FCM_PROJECT_ID,
        "client_email": FCM_CLIENT_EMAIL,
        "private_key": FCM_PRIVATE_KEY,
    }

FCM_CONFIGURED = _fcm_creds is not None

# ---- Firebase Admin (verifies the phone sign-in token issued by the app) ----
try:
    import firebase_admin
    from firebase_admin import auth as fb_auth, credentials as fb_credentials
except Exception:  # pragma: no cover - optional dependency
    firebase_admin = None
    fb_auth = None
    fb_credentials = None

FIREBASE_ADMIN_READY = False
if _fcm_creds and firebase_admin:
    try:
        try:
            firebase_admin.get_app()
            FIREBASE_ADMIN_READY = True
        except ValueError:
            firebase_admin.initialize_app(fb_credentials.Certificate({
                "type": "service_account",
                "project_id": _fcm_creds["project_id"],
                "private_key": _fcm_creds["private_key"],
                "client_email": _fcm_creds["client_email"],
                "token_uri": "https://oauth2.googleapis.com/token",
            }))
            FIREBASE_ADMIN_READY = True
    except Exception as e:  # pragma: no cover
        logger.error(f"Firebase Admin init failed (phone sign-in disabled): {e}")

PUSH_BASE_URL = "https://integrations.emergentagent.com"
PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
EMERGENT_PUSH_CONFIGURED = PUSH_KEY not in ("", "placeholder")

PUSH_CONFIGURED = FCM_CONFIGURED or EMERGENT_PUSH_CONFIGURED
PUSH_PROVIDER = "fcm" if FCM_CONFIGURED else ("emergent" if EMERGENT_PUSH_CONFIGURED else "none")

# Android notification channel the app creates in app/_layout.tsx. Sending on a
# named channel is what makes the tray notification use our sound/importance.
ANDROID_CHANNEL_ID = "default"

_fcm_http = httpx.AsyncClient(timeout=20.0)
_push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL,
    headers={"X-Push-Key": PUSH_KEY},
    timeout=10.0,
)

# ---- Translation (for bilingual broadcasts) ------------------------------
# Preferred: Google Cloud Translation v2 with GOOGLE_TRANSLATE_API_KEY.
# Fallback: Google's public endpoint (no key). The admin can always edit the
# Hindi by hand, so a failed translation is never a dead end.
GOOGLE_TRANSLATE_API_KEY = os.environ.get("GOOGLE_TRANSLATE_API_KEY", "").strip()
_translate_http = httpx.AsyncClient(timeout=12.0)


def norm_lang(value: Optional[str]) -> str:
    """Collapse anything into the two languages the app ships ('en' | 'hi')."""
    v = (value or "").strip().lower()
    return "hi" if v.startswith("hi") or v.startswith("हि") else "en"


async def translate_text(text: str, target: str = "hi") -> Dict[str, str]:
    """Translate English text to `target`. Returns {text, provider}."""
    text = (text or "").strip()
    if not text:
        return {"text": "", "provider": "none"}
    target = target if target in ("en", "hi") else "hi"

    if GOOGLE_TRANSLATE_API_KEY:
        try:
            resp = await _translate_http.post(
                "https://translation.googleapis.com/language/translate/v2",
                params={"key": GOOGLE_TRANSLATE_API_KEY},
                json={"q": text, "source": "en", "target": target, "format": "text"},
            )
            if resp.status_code == 200:
                tr = (resp.json().get("data", {}).get("translations") or [{}])[0].get("translatedText")
                if tr:
                    return {"text": tr, "provider": "google-cloud"}
            else:
                logger.warning(f"Cloud Translation rejected ({resp.status_code}): {resp.text[:200]}")
        except Exception as e:
            logger.warning(f"Cloud Translation error: {e}")

    try:
        resp = await _translate_http.get(
            "https://translate.googleapis.com/translate_a/single",
            params={"client": "gtx", "sl": "en", "tl": target, "dt": "t", "q": text},
        )
        if resp.status_code == 200:
            data = resp.json()
            parts = data[0] if isinstance(data, list) and data else []
            out = "".join(p[0] for p in parts if isinstance(p, list) and p and p[0])
            if out.strip():
                return {"text": out.strip(), "provider": "google-public"}
    except Exception as e:
        logger.warning(f"public translation error: {e}")

    raise HTTPException(502, "Translation service unavailable")

_fcm_access: Optional[str] = None
_fcm_access_exp: float = 0.0


async def _fcm_access_token() -> str:
    """OAuth2 access token for FCM v1, minted from the service-account key."""
    global _fcm_access, _fcm_access_exp
    if _fcm_access and time.time() < _fcm_access_exp - 90:
        return _fcm_access
    if not _fcm_creds:
        raise RuntimeError("FCM credentials are not configured")
    now = int(time.time())
    assertion = jwt.encode(
        {
            "iss": _fcm_creds["client_email"],
            "scope": "https://www.googleapis.com/auth/firebase.messaging",
            "aud": "https://oauth2.googleapis.com/token",
            "iat": now,
            "exp": now + 3600,
        },
        _fcm_creds["private_key"],
        algorithm="RS256",
    )
    resp = await _fcm_http.post(
        "https://oauth2.googleapis.com/token",
        data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": assertion,
        },
    )
    if resp.status_code != 200:
        raise RuntimeError(f"FCM auth failed ({resp.status_code}): {resp.text[:300]}")
    data = resp.json()
    _fcm_access = data["access_token"]
    _fcm_access_exp = time.time() + int(data.get("expires_in", 3600))
    return _fcm_access


async def _fcm_send_one(token: str, title: str, body: str,
                        data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Send one notification to one device. Returns {ok, dead?, error?}."""
    access = await _fcm_access_token()
    message: Dict[str, Any] = {
        "message": {
            "token": token,
            # The `notification` block is what the OS displays by itself when the
            # app is backgrounded or killed. A data-only message would not show.
            "notification": {"title": title, "body": body},
            "android": {
                "priority": "HIGH",
                "notification": {
                    "channel_id": ANDROID_CHANNEL_ID,
                    "sound": "default",
                    "color": "#2A6F41",
                    "default_vibrate_timings": True,
                },
            },
            "apns": {"payload": {"aps": {"sound": "default"}}},
        }
    }
    if data:
        # FCM data values must all be strings.
        message["message"]["data"] = {k: str(v) for k, v in data.items() if v is not None}

    resp = await _fcm_http.post(
        f"https://fcm.googleapis.com/v1/projects/{_fcm_creds['project_id']}/messages:send",
        json=message,
        headers={"Authorization": f"Bearer {access}"},
    )
    if resp.status_code == 200:
        return {"ok": True}

    try:
        err = resp.json().get("error", {})
    except Exception:
        err = {}
    details = err.get("details") or []
    error_code = None
    for d in details:
        if isinstance(d, dict) and d.get("errorCode"):
            error_code = d["errorCode"]
            break
    state = err.get("status")
    # A token that FCM no longer recognises is dead - stop sending to it.
    dead = state in ("NOT_FOUND", "UNREGISTERED") or error_code == "UNREGISTERED"
    return {
        "ok": False,
        "dead": dead,
        "status": resp.status_code,
        "error": err.get("message") or resp.text[:200],
    }


async def _fcm_send_many(tokens: List[str], title: str, body: str,
                         data: Optional[Dict[str, Any]] = None,
                         concurrency: int = 12) -> Dict[str, Any]:
    """Fan out to many devices with bounded concurrency."""
    if not tokens:
        return {"sent": 0, "failed": 0, "dead": []}
    sem = asyncio.Semaphore(concurrency)
    sent = 0
    failed = 0
    dead: List[str] = []
    lock = asyncio.Lock()

    async def one(tok: str) -> None:
        nonlocal sent, failed
        async with sem:
            try:
                res = await _fcm_send_one(tok, title, body, data)
            except Exception as e:
                async with lock:
                    failed += 1
                logger.warning(f"FCM send error: {e}")
                return
            async with lock:
                if res.get("ok"):
                    sent += 1
                else:
                    failed += 1
                    if res.get("dead"):
                        dead.append(tok)
                    logger.warning(
                        f"FCM rejected token …{tok[-8:]}: {res.get('status')} {res.get('error')}"
                    )

    await asyncio.gather(*(one(t) for t in tokens))
    return {"sent": sent, "failed": failed, "dead": dead}


async def _tokens_for_users(user_ids: List[str]) -> List[str]:
    if not user_ids:
        return []
    rows = await db.push_tokens.find(
        {"user_id": {"$in": user_ids}, "active": True}, {"_id": 0, "device_token": 1}
    ).to_list(20000)
    return [r["device_token"] for r in rows if r.get("device_token")]


async def _all_active_tokens() -> List[Dict[str, str]]:
    """Every live device token, excluding banned accounts."""
    banned = set()
    async for u in db.users.find({"is_banned": True}, {"_id": 0, "user_id": 1}):
        banned.add(u["user_id"])
    out: List[Dict[str, str]] = []
    async for d in db.push_tokens.find(
        {"active": True}, {"_id": 0, "user_id": 1, "device_token": 1, "platform": 1, "lang": 1}
    ):
        if d.get("user_id") not in banned and d.get("device_token"):
            out.append(d)
    return out


async def _deactivate_tokens(tokens: List[str]) -> None:
    if not tokens:
        return
    await db.push_tokens.update_many(
        {"device_token": {"$in": tokens}},
        {"$set": {"active": False, "deactivated_at": datetime.now(timezone.utc).isoformat()}},
    )


async def send_push(recipients: List[str], data: Dict[str, Any], idempotency_key: Optional[str] = None) -> None:
    """Deliver a push to the devices belonging to `recipients` (user ids).

    Used by every existing notification (contact requests, chat messages,
    request accepted/declined). Silently no-ops when no provider is configured,
    so callers keep working.
    """
    recipients = [r for r in (recipients or []) if r][:5000]
    if not recipients:
        return
    title = data.get("title")
    message = data.get("message")
    if not title or not message:
        raise ValueError("push data must include title and message")
    extra = {k: v for k, v in data.items() if k not in ("title", "message")}

    if FCM_CONFIGURED:
        tokens = await _tokens_for_users(recipients)
        if not tokens:
            logger.info(f"push skipped: {len(recipients)} recipient(s) have no registered device")
            return
        res = await _fcm_send_many(tokens, str(title), str(message), extra)
        if res["dead"]:
            await _deactivate_tokens(res["dead"])
        return

    if EMERGENT_PUSH_CONFIGURED:
        for i in range(0, len(recipients), 100):
            payload: Dict[str, Any] = {"recipients": recipients[i:i + 100], "data": data}
            if idempotency_key:
                payload["$idempotency_key"] = f"{idempotency_key}:{i}"
            resp = await _push_client.post("/api/v1/push/trigger", json=payload)
            resp.raise_for_status()
        return

    logger.info("push skipped: no push provider configured (set FCM_* or EMERGENT_PUSH_KEY)")


async def create_notification(
    user_id: str,
    ntype: str,
    title: str,
    body: str,
    data: Optional[Dict[str, Any]] = None,
    push: bool = True,
) -> None:
    """Persist an in-app notification and optionally relay a device push."""
    doc = {
        "notif_id": str(uuid.uuid4()),
        "user_id": user_id,
        "type": ntype,
        "title": title,
        "body": body,
        "data": data or {},
        "read": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.notifications.insert_one(doc)
    if push:
        try:
            await send_push(
                recipients=[user_id],
                data={"title": title, "message": body, **({"action_url": data.get("action_url")} if data and data.get("action_url") else {})},
                idempotency_key=doc["notif_id"],
            )
        except Exception as e:
            logger.warning(f"Push failed (non-blocking): {e}")

# ---- Mongo ----
_mongo_kwargs: Dict[str, Any] = {}
if MONGO_URL.startswith("mongodb+srv://") or "tls=true" in MONGO_URL.lower() or "ssl=true" in MONGO_URL.lower():
    _mongo_kwargs["tlsCAFile"] = certifi.where()
client = AsyncIOMotorClient(MONGO_URL, **_mongo_kwargs)
db = client[DB_NAME]

# ---- App ----
app = FastAPI(title="Krishi Yanter API")
api = APIRouter(prefix="/api")
oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


# ---- Helpers ----
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()

def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False

def norm_email(email: str) -> str:
    return email.strip().lower()

def otp_digest(email: str, otp: str) -> str:
    return hmac.new(OTP_PEPPER, f"{norm_email(email)}:{otp}".encode(), hashlib.sha256).hexdigest()

def otp_digest_for(identifier: str, otp: str) -> str:
    """OTP digest for any identifier (email or E.164 phone)."""
    return hmac.new(OTP_PEPPER, f"{identifier}:{otp}".encode(), hashlib.sha256).hexdigest()

def make_token(user: dict) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user["user_id"],
        "email": user["email"],
        "role": user.get("role", "user"),
        "iss": JWT_ISSUER,
        "iat": now,
        "exp": now + timedelta(minutes=JWT_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


# ---- HTTPS Email Delivery (Port 443) ----
def _send_email_http_sync(to_email: str, subject: str, html_content: str) -> bool:
    """Sends email over HTTPS port 443 to bypass Railway SMTP port blocking."""
    # Method 1: Google Apps Script Webhook (Direct Gmail delivery)
    if GMAIL_WEBHOOK_URL:
        try:
            resp = requests.post(
                GMAIL_WEBHOOK_URL,
                json={"to": to_email, "subject": subject, "html": html_content},
                timeout=12,
                allow_redirects=True,
            )
            if resp.status_code == 200:
                logger.info(f"OTP email sent to {to_email} via Google Apps Script")
                return True
            logger.warning(f"Google Webhook returned status {resp.status_code}: {resp.text}")
        except Exception as e:
            logger.error(f"Google Webhook call failed: {e}")

    # Method 2: Brevo HTTPS REST API (Fallback)
    if BREVO_API_KEY:
        try:
            resp = requests.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": BREVO_API_KEY, "Content-Type": "application/json"},
                json={
                    "sender": {"name": "Krishi Yanter", "email": "krishiyanter@gmail.com"},
                    "to": [{"email": to_email}],
                    "subject": subject,
                    "htmlContent": html_content,
                },
                timeout=10,
            )
            if resp.status_code in (200, 201):
                logger.info(f"OTP email sent to {to_email} via Brevo")
                return True
            logger.warning(f"Brevo returned status {resp.status_code}: {resp.text}")
        except Exception as e:
            logger.error(f"Brevo API call failed: {e}")

    return False


async def send_otp_email(to_email: str, otp: str, name: str) -> bool:
    """Send OTP verification email via HTTPS webhook."""
    if not EMAIL_CONFIGURED:
        logger.info(f"[DEV] OTP for {to_email}: {otp}")
        return False
    html = (
        f'<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;background:#F9F8F6">'
        f'<h2 style="color:#2A6F41;margin:0 0 12px">Krishi Yanter</h2>'
        f'<p>Hi {name},</p>'
        f'<p>Your verification code is:</p>'
        f'<p style="font-size:28px;font-weight:bold;letter-spacing:4px;color:#1A2421;background:#D8E6DC;padding:12px 20px;border-radius:12px;display:inline-block">{otp}</p>'
        f'<p>This code expires in 10 minutes.</p>'
        f'<p style="font-size:12px;color:#5C6B61;margin-top:24px">Sent by Krishi Yanter. We never ask for your password by email.</p>'
        f'</td></tr></table>'
    )
    try:
        sent = await run_in_threadpool(_send_email_http_sync, to_email, "Your Krishi Yanter verification code", html)
        if not sent:
            logger.info(f"[FALLBACK] OTP for {to_email}: {otp}")
        return sent
    except Exception as e:
        logger.error(f"Email delivery error: {e}")
        logger.info(f"[FALLBACK] OTP for {to_email}: {otp}")
        return False


# ---- SMS OTP delivery ----
_fast2sms_http = httpx.AsyncClient(base_url="https://www.fast2sms.com", timeout=15.0)
_twofactor_http = httpx.AsyncClient(base_url="https://2factor.in", timeout=15.0)


def _sms_number(mobile: str) -> str:
    """E.164 (+91XXXXXXXXXX) -> bare 10-digit national number."""
    digits = mobile.lstrip("+")
    return digits[2:] if digits.startswith("91") else digits


def _2factor_number(mobile: str) -> str:
    """10 digits with the country code in front: +91XXXXXXXXXX."""
    return f"{TWO_FACTOR_COUNTRY_CODE}{_sms_number(mobile)}"


async def _send_fast2sms(mobile: str, otp: str) -> Dict[str, Any]:
    number = _sms_number(mobile)
    headers = {"Authorization": FAST2SMS_API_KEY}
    try:
        if FAST2SMS_ROUTE == "q":
            message = (
                f"{otp} is your Krishi Yanter verification code. "
                f"Valid for {OTP_TTL_MINUTES} minutes. Do not share it with anyone."
            )
            resp = await _fast2sms_http.get(
                "/dev/bulkV2",
                params={"route": "q", "message": message, "numbers": number},
                headers=headers,
            )
        else:
            resp = await _fast2sms_http.post(
                "/dev/otp/send",
                json={
                    "mobile": number,
                    "otp_id": FAST2SMS_OTP_ID,
                    "otp": otp,
                    "otp_expiry": OTP_TTL_MINUTES,
                    "otp_length": len(otp),
                },
                headers=headers,
            )
        payload = resp.json() if resp.content else {}
        if resp.status_code == 200 and payload.get("return") is True:
            logger.info(f"OTP SMS sent to {number} via Fast2SMS ({FAST2SMS_ROUTE})")
            return {"ok": True, "mode": "manual", "session_id": None}
        logger.warning(
            f"Fast2SMS rejected OTP to {number} ({resp.status_code}): "
            f"{payload.get('message') or resp.text[:200]}"
        )
        return {"ok": False, "mode": "manual", "session_id": None}
    except Exception as e:
        logger.warning(f"Fast2SMS request failed: {e}")
        return {"ok": False, "mode": "manual", "session_id": None}


async def _send_2factor(mobile: str, otp: str) -> Dict[str, Any]:
    """GET https://2factor.in/API/V1/{key}/SMS/+91{number}/{otp|AUTOGEN}/{template}

    In AUTOGEN mode 2Factor creates the code, so the returned session id is what
    we keep; verification then goes through their VERIFY endpoint. In manual mode
    we keep our own HMAC digest and never call them again.
    """
    number = _2factor_number(mobile)
    otp_value = "AUTOGEN" if TWO_FACTOR_OTP_MODE == "autogen" else otp
    url = f"/API/V1/{TWO_FACTOR_API_KEY}/SMS/{number}/{otp_value}/{TWO_FACTOR_TEMPLATE}"
    mode = "autogen" if TWO_FACTOR_OTP_MODE == "autogen" else "manual"
    try:
        resp = await _twofactor_http.get(url)
        payload = resp.json() if resp.content else {}
        status = str(payload.get("Status", "")).lower()
        details = payload.get("Details")
        if resp.status_code == 200 and status == "success":
            logger.info(
                f"OTP SMS sent to {number} via 2Factor "
                f"(mode={mode}, template={TWO_FACTOR_TEMPLATE}, session={details})"
            )
            return {"ok": True, "mode": mode, "session_id": details if mode == "autogen" else None}
        # Never log the URL - it contains the API key.
        logger.warning(
            f"2Factor rejected OTP to {number} ({resp.status_code}): "
            f"{details or resp.text[:200]}"
        )
        return {"ok": False, "mode": mode, "session_id": None}
    except Exception as e:
        logger.warning(f"2Factor request failed: {e}")
        return {"ok": False, "mode": mode, "session_id": None}


async def _verify_2factor(session_id: str, mobile: str, otp: str) -> bool:
    """Check an AUTOGEN code with 2Factor.

    Their docs are inconsistent about `Status` (one example says
    {"Status":"Error","Details":"OTP Matched"}), so `Details` is the signal we
    trust. If the session id is not recognised we retry by phone number.
    """
    number = _2factor_number(mobile)

    async def attempt(path: str) -> tuple[bool, bool]:
        try:
            resp = await _twofactor_http.get(path)
            payload = resp.json() if resp.content else {}
        except Exception as e:
            logger.warning(f"2Factor verify failed: {e}")
            return False, True
        details = str(payload.get("Details", ""))
        low = details.lower()
        status = str(payload.get("Status", "")).lower()
        if "mismatch" in low:
            return False, True
        if "matched" in low or status == "success":
            return True, True
        # Unknown/expired session -> caller may retry with the phone number.
        session_problem = "session" in low or "expire" in low or resp.status_code in (400, 404)
        return False, not session_problem

    matched, session_ok = await attempt(
        f"/API/V1/{TWO_FACTOR_API_KEY}/SMS/VERIFY/{session_id}/{otp}"
    )
    if matched:
        return True
    if not session_ok:
        matched, _ = await attempt(
            f"/API/V1/{TWO_FACTOR_API_KEY}/SMS/VERIFY3/{number}/{otp}"
        )
        return matched
    return False


async def send_otp_sms(mobile: str, otp: str) -> Dict[str, Any]:
    """Send a login code by SMS.

    Returns {"ok": bool, "mode": "autogen"|"manual", "session_id": str|None}.
    """
    if not SMS_CONFIGURED:
        logger.info(f"[DEV] OTP for {mobile}: {otp}")
        return {"ok": False, "mode": "manual", "session_id": None}
    if SMS_PROVIDER == "2factor":
        return await _send_2factor(mobile, otp)
    if SMS_PROVIDER == "fast2sms":
        return await _send_fast2sms(mobile, otp)
    logger.warning(f"unknown SMS_PROVIDER={SMS_PROVIDER!r}")
    return {"ok": False, "mode": "manual", "session_id": None}


# ---- Object Storage (Cloudflare R2 — cloud only) ----
def _put_object_sync(path: str, data: bytes, content_type: str) -> dict:
    if not r2_client:
        # Local-disk fallback (used in preview/dev when R2 is not configured).
        dest = LOCAL_STORAGE_DIR / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        return {"path": path, "size": len(data)}
    r2_client.put_object(
        Bucket=R2_BUCKET,
        Key=path,
        Body=data,
        ContentType=content_type,
    )
    return {"path": path, "size": len(data)}

def _get_object_sync(path: str):
    if not r2_client:
        src = LOCAL_STORAGE_DIR / path
        if not src.exists():
            raise HTTPException(404, "File not found")
        content = src.read_bytes()
        content_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
        return content, content_type
    response = r2_client.get_object(Bucket=R2_BUCKET, Key=path)
    content = response['Body'].read()
    content_type = response.get('ContentType', 'application/octet-stream')
    return content, content_type


# ---- Models ----
class SignupIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    mobile: str = Field(min_length=7, max_length=20)
    email: EmailStr

class VerifyIn(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)

class LoginIn(BaseModel):
    email: EmailStr

class ResendIn(BaseModel):
    email: EmailStr

class LanguageIn(BaseModel):
    lang: str = Field(pattern="^(en|hi)$")

class FirebaseLoginIn(BaseModel):
    """Phone sign-in: the app proves ownership with Firebase, we issue the session."""
    id_token: str = Field(min_length=20)
    name: Optional[str] = Field(default=None, max_length=100)

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]

class CategoryIn(BaseModel):
    key: str
    label_en: str
    label_hi: str
    emoji: str = "🌾"
    image: Optional[str] = None
    icon: str = "cog"
    schema_type: str = "generic"

class ListingIn(BaseModel):
    category_key: str
    title: str
    description: Optional[str] = None
    details: Dict[str, Any] = {}
    photos: List[str] = []
    video: Optional[str] = None
    price: float
    negotiable: bool = True
    state: Optional[str] = None
    district: str
    village: str
    seller_name: str
    seller_mobile: str
    seller_type: str = "Farmer"
    whatsapp: bool = True


# ---- Deps ----
async def current_user(token: Optional[str] = Depends(oauth2)) -> dict:
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        p = jwt.decode(token, JWT_SECRET, algorithms=["HS256"], issuer=JWT_ISSUER)
    except Exception:
        raise HTTPException(401, "Invalid token")
    user = await db.users.find_one({"user_id": p["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(401, "Invalid token")
    if user.get("is_banned"):
        raise HTTPException(403, "Account banned")
    return user

async def admin_only(user=Depends(current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(403, "Admin only")
    return user


# ---- Default Categories ----
DEFAULT_CATEGORIES = [
    {"key": "tractor", "label_en": "Tractor", "label_hi": "ट्रैक्टर", "emoji": "🚜", "icon": "tractor", "schema_type": "tractor"},
    {"key": "trolley", "label_en": "Tractor Trolley", "label_hi": "ट्रॉली", "emoji": "🚛", "icon": "truck-trailer", "schema_type": "trolley"},
    {"key": "rotavator", "label_en": "Rotavator", "label_hi": "रोटावेटर", "emoji": "⚙️", "icon": "cog", "schema_type": "rotavator"},
    {"key": "cultivator", "label_en": "Cultivator", "label_hi": "कल्टीवेटर", "emoji": "🌾", "icon": "sprout", "schema_type": "generic"},
    {"key": "seed_drill", "label_en": "Seed Drill", "label_hi": "सीड ड्रिल", "emoji": "🌱", "icon": "seed", "schema_type": "seed_drill"},
    {"key": "disc_harrow", "label_en": "Disc Harrow", "label_hi": "डिस्क हैरो", "emoji": "🌾", "icon": "circle-slice-8", "schema_type": "disc_harrow"},
    {"key": "thresher", "label_en": "Thresher", "label_hi": "थ्रेशर", "emoji": "🌾", "icon": "grain", "schema_type": "thresher"},
    {"key": "sprayer", "label_en": "Sprayer", "label_hi": "स्प्रेयर", "emoji": "💧", "icon": "spray", "schema_type": "sprayer"},
    {"key": "reaper", "label_en": "Reaper", "label_hi": "रीपर", "emoji": "🌾", "icon": "barley", "schema_type": "generic"},
    {"key": "godi", "label_en": "Godi", "label_hi": "गोड़ी", "emoji": "🔱", "icon": "shovel", "schema_type": "godi"},
    {"key": "laser_leveler", "label_en": "Laser Land Leveler", "label_hi": "लेज़र लैंड लेवलर", "emoji": "📐", "icon": "laser-pointer", "schema_type": "laser_leveler"},
    {"key": "engine", "label_en": "Engine", "label_hi": "इंजन", "emoji": "🛠️", "icon": "engine", "schema_type": "engine"},
    {"key": "submersible_motor", "label_en": "Submersible Motor", "label_hi": "सबमर्सिबल मोटर", "emoji": "💦", "icon": "water-pump", "schema_type": "submersible_motor"},
    {"key": "simple_motor", "label_en": "Simple Motor", "label_hi": "सामान्य मोटर", "emoji": "🔌", "icon": "fan", "schema_type": "simple_motor"},
    {"key": "combine_harvester", "label_en": "Combine Harvester", "label_hi": "कंबाइन हार्वेस्टर", "emoji": "🚜", "icon": "tractor-variant", "schema_type": "combine_harvester"},
]

MIN_PHOTOS = 4


# ---- Startup ----
@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.email_otps.create_index("expires_at", expireAfterSeconds=0)
    await db.email_otps.create_index("email")
    await db.phone_otps.create_index("mobile", unique=True)
    await db.phone_otps.create_index("expires_at", expireAfterSeconds=0)
    await db.listings.create_index("listing_id", unique=True)
    await db.listings.create_index("category_key")
    await db.listings.create_index("owner_id")
    await db.listings.create_index([("created_at", -1)])
    await db.categories.create_index("key", unique=True)
    await db.favorites.create_index([("user_id", 1), ("listing_id", 1)], unique=True)
    await db.favorites.create_index("user_id")
    await db.enquiries.create_index("seller_id")
    await db.enquiries.create_index([("listing_id", 1), ("buyer_id", 1)])
    await db.messages.create_index([("thread_id", 1), ("created_at", 1)])
    await db.contact_requests.create_index("seller_id")
    await db.contact_requests.create_index("buyer_id")
    await db.contact_requests.create_index([("listing_id", 1), ("buyer_id", 1)])
    await db.notifications.create_index([("user_id", 1), ("created_at", -1)])
    await db.push_tokens.create_index("device_token", unique=True)
    await db.push_tokens.create_index("user_id")
    await db.broadcasts.create_index("broadcast_id", unique=True)
    await db.broadcasts.create_index([("created_at", -1)])

    for c in DEFAULT_CATEGORIES:
        # schema_type is always synced so existing categories pick up their dedicated forms
        on_insert = {k: v for k, v in c.items() if k != "schema_type"}
        await db.categories.update_one(
            {"key": c["key"]},
            {"$setOnInsert": on_insert, "$set": {"schema_type": c["schema_type"]}},
            upsert=True,
        )

    # ---- Normalise existing mobile numbers (required before phone sign-in) ----
    # Older accounts stored numbers as "+91 98765 43210", "09876543210", etc.
    # Phone login looks up the E.164 form, so convert them in place. If two
    # accounts would collapse onto the same number we leave both alone and log it.
    fixed = collisions = 0
    async for u in db.users.find(
        {"mobile": {"$exists": True, "$ne": None}}, {"_id": 0, "user_id": 1, "mobile": 1}
    ):
        current = u.get("mobile")
        normalised = norm_phone(current)
        if not normalised or normalised == current:
            continue
        clash = await db.users.find_one(
            {"mobile": normalised, "user_id": {"$ne": u["user_id"]}}, {"_id": 0, "user_id": 1}
        )
        if clash:
            collisions += 1
            logger.warning(f"mobile normalisation skipped (already taken): {current} -> {normalised}")
            continue
        await db.users.update_one({"user_id": u["user_id"]}, {"$set": {"mobile": normalised}})
        fixed += 1
    if fixed:
        logger.info(f"mobile normalisation: {fixed} account(s) converted to E.164 (+91…)")

    # ---- Admin identity: phone (primary) + email (fallback) ----
    PLACEHOLDER_PHONE = "+919999999999"
    email_user = await db.users.find_one({"email": ADMIN_EMAIL}) if ADMIN_EMAIL else None
    phone_user = await db.users.find_one({"mobile": ADMIN_PHONE}) if ADMIN_PHONE else None

    if email_user and phone_user and email_user["user_id"] != phone_user["user_id"]:
        logger.warning(
            f"Admin email ({ADMIN_EMAIL}) and admin mobile ({ADMIN_PHONE}) belong to "
            "different accounts. Both are admins; the admin dashboard works with either."
        )

    # Promote both identities when possible: the phone account is the primary
    # admin and the email account is kept as the fallback (Option A).
    async def _make_admin(doc: dict, extra: Optional[Dict[str, Any]] = None) -> bool:
        updates: Dict[str, Any] = dict(extra or {})
        if doc.get("role") != "admin":
            updates["role"] = "admin"
        if not updates:
            return False
        await db.users.update_one({"user_id": doc["user_id"]}, {"$set": updates})
        logger.info(
            f"Admin account updated ({doc.get('email') or doc.get('mobile')}): "
            f"{', '.join(sorted(updates))}"
        )
        return True

    changed = False
    if phone_user:
        changed |= await _make_admin(phone_user)
    if email_user and (not phone_user or email_user["user_id"] != phone_user["user_id"]):
        # No account owns the configured phone yet? Attach it to the email admin,
        # so phone login and email login resolve to the same account.
        extra = {"mobile": ADMIN_PHONE} if (ADMIN_PHONE and not phone_user) else None
        changed |= await _make_admin(email_user, extra)

    if not phone_user and not email_user:
        seeded_phone = ADMIN_PHONE or ADMIN_MOBILE
        seeded_email = ADMIN_EMAIL or (
            f"{ADMIN_PHONE[3:]}@phone.krishiyanter.app" if ADMIN_PHONE else "admin@krishiyanter.com"
        )
        await db.users.insert_one({
            "user_id": str(uuid.uuid4()),
            "name": ADMIN_NAME,
            "mobile": seeded_phone,
            "email": seeded_email,
            "password_hash": hash_password(ADMIN_PASSWORD),
            "email_verified": True,
            "role": "admin",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        changed = True
        logger.info(f"Seeded admin: {seeded_email} / {seeded_phone}")
    elif not changed:
        logger.info(
            f"Admin account already active: "
            f"{(phone_user or {}).get('email') or ADMIN_PHONE or ADMIN_EMAIL}"
        )

    stale_admins = await db.users.find(
        {"role": "admin", "email": {"$nin": [ADMIN_EMAIL]}}, {"_id": 0, "email": 1, "mobile": 1}
    ).to_list(20)
    others = [a for a in stale_admins if norm_phone(a.get("mobile")) != ADMIN_PHONE]
    if others:
        logger.warning(
            "Other admin accounts still have access: "
            + ", ".join(a.get("email") or a.get("mobile") or "?" for a in others)
        )

    logger.info(
        f"Krishi Yanter API started | email_configured={EMAIL_CONFIGURED} | "
        f"admin_phone={ADMIN_PHONE or '(not set)'} | phone_login={FIREBASE_ADMIN_READY}"
    )


# ---- Routes ----
@api.get("/")
async def root():
    return {"message": "Krishi Yanter API"}

@api.get("/health")
async def health():
    return {
        "status": "ok",
        "email_configured": EMAIL_CONFIGURED,
        "storage_configured": True,
        "storage_mode": "r2" if r2_client else "local",
        "push_configured": PUSH_CONFIGURED,
        "push_provider": PUSH_PROVIDER,
        "sms_otp_configured": SMS_CONFIGURED,
        "sms_otp_provider": SMS_PROVIDER if SMS_CONFIGURED else "not-configured",
    }


# ---- Push Notification Registration ----
class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str
    # App language of this device, so a broadcast can be sent in the right one.
    lang: Optional[str] = None


@api.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, user=Depends(current_user)):
    """Store this device's FCM token against the signed-in user.

    Tokens are kept in Mongo so we can address the device directly (FCM v1),
    which is what lets notifications arrive when the app is closed. A token is
    unique per device: if somebody else logs in on the same phone, the token
    simply moves to that account instead of duplicating.
    """
    token = (body.device_token or "").strip()
    if not token:
        raise HTTPException(400, "Invalid device token")
    lang = norm_lang(body.lang)
    now = datetime.now(timezone.utc).isoformat()
    await db.push_tokens.update_one(
        {"device_token": token},
        {
            "$set": {
                "user_id": user["user_id"],
                "platform": body.platform,
                "active": True,
                "lang": lang,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    # Remember the preference on the account too - the in-app notification copy
    # is written per user, and this is what tells us which language to use.
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"lang": lang}})

    # Keep mirroring to the Emergent relay if that (legacy) provider is in use.
    if EMERGENT_PUSH_CONFIGURED and not FCM_CONFIGURED:
        try:
            resp = await _push_client.post(
                "/api/v1/push/users/register",
                json={"user_id": user["user_id"], "platform": body.platform, "device_token": token},
            )
            resp.raise_for_status()
        except Exception as e:
            logger.warning(f"emergent register-push failed (non-blocking): {e}")

    return {"status": "registered", "provider": PUSH_PROVIDER}


@api.delete("/register-push")
async def unregister_push(body: RegisterPushBody, user=Depends(current_user)):
    """Drop a device token (called on logout if the app wants to stop alerts)."""
    token = (body.device_token or "").strip()
    if not token:
        raise HTTPException(400, "Invalid device token")
    await db.push_tokens.update_one(
        {"device_token": token, "user_id": user["user_id"]},
        {"$set": {"active": False, "deactivated_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {"status": "unregistered"}


# ---- Auth ----
@api.post("/auth/signup", status_code=202)
async def signup(body: SignupIn):
    email = norm_email(str(body.email))
    existing = await db.users.find_one({"email": email})
    if existing:
        if existing.get("email_verified"):
            raise HTTPException(409, "Email already registered")
        await db.users.update_one(
            {"email": email},
            {"$set": {
                "name": body.name.strip(),
                "mobile": body.mobile.strip(),
            }}
        )
    else:
        await db.users.insert_one({
            "user_id": str(uuid.uuid4()),
            "name": body.name.strip(),
            "mobile": body.mobile.strip(),
            "email": email,
            "email_verified": False,
            "role": "user",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })

    otp = f"{secrets.randbelow(1_000_000):06d}"
    await db.email_otps.delete_many({"email": email})
    await db.email_otps.insert_one({
        "email": email,
        "digest": otp_digest(email, otp),
        "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=5),
    })
    sent = await send_otp_email(email, otp, body.name)
    resp = {"message": "Verification code sent", "email_sent": sent}
    if not EMAIL_CONFIGURED:
        resp["dev_otp"] = otp
    return resp


@api.post("/auth/resend-otp")
async def resend_otp(body: ResendIn):
    email = norm_email(str(body.email))
    user = await db.users.find_one({"email": email})
    if not user:
        raise HTTPException(404, "User not found")
    otp = f"{secrets.randbelow(1_000_000):06d}"
    await db.email_otps.delete_many({"email": email})
    await db.email_otps.insert_one({
        "email": email,
        "digest": otp_digest(email, otp),
        "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=5),
    })
    sent = await send_otp_email(email, otp, user["name"])
    resp = {"message": "OTP resent", "email_sent": sent}
    if not EMAIL_CONFIGURED:
        resp["dev_otp"] = otp
    return resp


@api.post("/auth/verify-email", response_model=Token)
async def verify_email(body: VerifyIn):
    email = norm_email(str(body.email))
    record = await db.email_otps.find_one({"email": email})
    if not record or record.get("attempts", 0) >= 5:
        raise HTTPException(400, "Invalid or expired code")
    if datetime.now(timezone.utc) > record["expires_at"].replace(tzinfo=timezone.utc):
        await db.email_otps.delete_one({"_id": record["_id"]})
        raise HTTPException(400, "Code expired")
    if not hmac.compare_digest(record["digest"], otp_digest(email, body.otp)):
        await db.email_otps.update_one({"_id": record["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(400, "Invalid code")
    await db.users.update_one({"email": email}, {"$set": {"email_verified": True}})
    await db.email_otps.delete_one({"_id": record["_id"]})
    user = await db.users.find_one({"email": email}, {"_id": 0, "password_hash": 0})
    return Token(access_token=make_token(user), user=user)


@api.post("/auth/login")
async def login(body: LoginIn):
    email = norm_email(str(body.email))
    user = await db.users.find_one({"email": email})
    if not user:
        raise HTTPException(404, "No account found with this email. Please sign up.")
    if user.get("is_banned"):
        raise HTTPException(403, "Account has been banned")
    otp = f"{secrets.randbelow(1_000_000):06d}"
    await db.email_otps.delete_many({"email": email})
    await db.email_otps.insert_one({
        "email": email,
        "digest": otp_digest(email, otp),
        "attempts": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=5),
    })
    sent = await send_otp_email(email, otp, user.get("name", ""))
    resp = {"message": "Login code sent", "email_sent": sent}
    if not EMAIL_CONFIGURED:
        resp["dev_otp"] = otp
    return resp


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return user


@api.post("/auth/language")
async def set_language(body: LanguageIn, user=Depends(current_user)):
    """Remember which language this user reads, so broadcasts can be sent in it."""
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"lang": body.lang}})
    return {"lang": body.lang}


@api.post("/auth/firebase", response_model=Token)
async def auth_firebase(body: FirebaseLoginIn):
    """Log in / sign up with a phone number verified by Firebase.

    The app runs Firebase's phone flow (SMS or the configured test number), then
    sends us the resulting ID token. We verify it with Firebase Admin, resolve the
    account by phone number and issue the app's own long-lived JWT - so roles,
    bans and sessions all keep working exactly as before.
    """
    if not FIREBASE_ADMIN_READY:
        raise HTTPException(503, "Phone sign-in is not configured on the server")
    try:
        decoded = fb_auth.verify_id_token(body.id_token, check_revoked=False)
    except Exception as e:
        logger.warning(f"firebase id token rejected: {e}")
        raise HTTPException(401, "Could not verify this phone number. Please try again.")

    phone = norm_phone(decoded.get("phone_number"))
    if not phone:
        raise HTTPException(400, "Firebase did not return a phone number")

    user = await db.users.find_one({"mobile": phone}, {"_id": 0, "password_hash": 0})
    if user and user.get("is_banned"):
        raise HTTPException(403, "Account has been banned")

    if not user:
        is_admin_phone = bool(ADMIN_PHONE and phone == ADMIN_PHONE)
        doc = {
            "user_id": str(uuid.uuid4()),
            "name": (body.name or decoded.get("name") or "Farmer")[:100],
            "mobile": phone,
            "email": f"{phone[3:]}@phone.krishiyanter.app",
            "email_verified": True,
            "role": "admin" if is_admin_phone else "user",
            "signup_method": "phone",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(doc)
        user = await db.users.find_one({"user_id": doc["user_id"]}, {"_id": 0, "password_hash": 0})
        logger.info(f"phone signup: {phone}" + (" (admin)" if is_admin_phone else ""))
    else:
        updates: Dict[str, Any] = {}
        if body.name and not user.get("name"):
            updates["name"] = body.name[:100]
        if ADMIN_PHONE and phone == ADMIN_PHONE and user.get("role") != "admin":
            updates["role"] = "admin"
        if updates:
            await db.users.update_one({"user_id": user["user_id"]}, {"$set": updates})
            user = await db.users.find_one(
                {"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0}
            )

    return Token(access_token=make_token(user), user=user)


# ---- Phone login with SMS OTP (Fast2SMS) ----------------------------------
class PhoneOtpIn(BaseModel):
    mobile: str = Field(min_length=10, max_length=20)

class PhoneVerifyIn(BaseModel):
    mobile: str = Field(min_length=10, max_length=20)
    otp: str = Field(min_length=4, max_length=10)
    name: Optional[str] = Field(default=None, max_length=100)


async def _resolve_phone_user(phone: str, name: Optional[str]) -> dict:
    """Find the account for a verified phone number, creating it on first login."""
    user = await db.users.find_one({"mobile": phone}, {"_id": 0, "password_hash": 0})
    if user and user.get("is_banned"):
        raise HTTPException(403, "Account has been banned")

    if not user:
        is_admin_phone = bool(ADMIN_PHONE and phone == ADMIN_PHONE)
        doc = {
            "user_id": str(uuid.uuid4()),
            "name": (name or "Farmer")[:100],
            "mobile": phone,
            "email": f"{phone[3:]}@phone.krishiyanter.app",
            "email_verified": True,
            "role": "admin" if is_admin_phone else "user",
            "signup_method": "phone",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(doc)
        logger.info(f"phone signup: {phone}" + (" (admin)" if is_admin_phone else ""))
        return await db.users.find_one({"user_id": doc["user_id"]}, {"_id": 0, "password_hash": 0})

    updates: Dict[str, Any] = {}
    if name and not user.get("name"):
        updates["name"] = name[:100]
    if ADMIN_PHONE and phone == ADMIN_PHONE and user.get("role") != "admin":
        updates["role"] = "admin"
    if updates:
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": updates})
        user = await db.users.find_one(
            {"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0}
        )
    return user


@api.post("/auth/phone/otp")
async def phone_send_otp(body: PhoneOtpIn):
    """Send a 6-digit login code to an Indian mobile number by SMS."""
    phone = norm_phone(body.mobile)
    if not phone:
        raise HTTPException(400, "Enter a valid 10-digit mobile number")

    now = datetime.now(timezone.utc)
    existing = await db.phone_otps.find_one({"mobile": phone})
    if existing and existing.get("sent_at"):
        try:
            last = datetime.fromisoformat(existing["sent_at"])
            elapsed = (now - last).total_seconds()
            if elapsed < OTP_RESEND_SECONDS:
                wait = int(OTP_RESEND_SECONDS - elapsed)
                raise HTTPException(429, f"Please wait {wait}s before requesting another code")
        except HTTPException:
            raise
        except Exception:
            pass

    otp = f"{secrets.randbelow(1_000_000):06d}"

    # Send first: in AUTOGEN mode 2Factor creates the code, so the session id we
    # must store only exists after the request succeeds.
    result = await send_otp_sms(phone, otp)
    sent = bool(result.get("ok"))
    mode = result.get("mode") or "manual"
    session_id = result.get("session_id")

    if SMS_CONFIGURED and not sent:
        raise HTTPException(502, "Could not send the code. Please try again.")
    if not SMS_CONFIGURED:
        mode = "manual"  # nothing was sent; we verify the code ourselves

    record: Dict[str, Any] = {
        "mobile": phone,
        "mode": mode,
        "attempts": 0,
        "sent_at": now.isoformat(),
        "expires_at": now + timedelta(minutes=OTP_TTL_MINUTES),
    }
    if mode == "autogen" and session_id:
        record["session_id"] = session_id
    else:
        record["mode"] = "manual"
        record["digest"] = otp_digest_for(phone, otp)

    # Build the update explicitly: MongoDB rejects an empty "$unset".
    update: Dict[str, Any] = {"$set": record}
    if record["mode"] == "manual":
        update["$unset"] = {"session_id": ""}

    await db.phone_otps.update_one({"mobile": phone}, update, upsert=True)

    # `resend_after` lets the app start its countdown from the server's real
    # cooldown, so the button never unlocks before the server would allow it.
    resp: Dict[str, Any] = {
        "message": "Code sent",
        "sent": sent,
        "resend_after": OTP_RESEND_SECONDS,
        "mode": record["mode"],
    }

    if not SMS_CONFIGURED:
        # Nothing configured yet: hand the code back so the flow is testable.
        resp["dev_otp"] = otp
        logger.info(f"[DEV] OTP for {phone}: {otp}")
    return resp


@api.post("/auth/phone/verify", response_model=Token)
async def phone_verify_otp(body: PhoneVerifyIn):
    """Verify the SMS code and issue the app's own long-lived JWT."""
    phone = norm_phone(body.mobile)
    if not phone:
        raise HTTPException(400, "Enter a valid 10-digit mobile number")

    record = await db.phone_otps.find_one({"mobile": phone})
    if not record or record.get("attempts", 0) >= OTP_MAX_ATTEMPTS:
        raise HTTPException(400, "Invalid or expired code")

    expires = record["expires_at"]
    if isinstance(expires, str):
        expires = datetime.fromisoformat(expires)
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expires:
        await db.phone_otps.delete_one({"_id": record["_id"]})
        raise HTTPException(400, "Code expired")

    if record.get("mode") == "autogen" and record.get("session_id"):
        # 2Factor generated the code; ask them whether it matches.
        ok = await _verify_2factor(str(record["session_id"]), phone, body.otp)
    else:
        ok = hmac.compare_digest(record.get("digest", ""), otp_digest_for(phone, body.otp))

    if not ok:
        await db.phone_otps.update_one({"_id": record["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(400, "Invalid code")

    await db.phone_otps.delete_one({"_id": record["_id"]})
    user = await _resolve_phone_user(phone, body.name)
    return Token(access_token=make_token(user), user=user)


@api.post("/auth/refresh", response_model=Token)
async def refresh_token(user=Depends(current_user)):
    """Silently re-issue a long-lived token for an already-authenticated user.

    Called by the app on launch and whenever it returns to the foreground, so a
    signed-in session keeps rolling forward and is never dropped because of token
    expiry. Users only ever leave a session via the Logout button.
    """
    return Token(access_token=make_token(user), user=user)


# ---- Categories ----
@api.get("/categories")
async def list_categories():
    cats = await db.categories.find({}, {"_id": 0}).to_list(100)
    return cats

@api.post("/categories", status_code=201)
async def create_category(body: CategoryIn, _=Depends(admin_only)):
    from pymongo.errors import DuplicateKeyError
    data = body.model_dump()
    try:
        await db.categories.insert_one(data)
    except DuplicateKeyError:
        raise HTTPException(409, "Category key exists")
    data.pop("_id", None)
    return data

@api.delete("/categories/{key}")
async def delete_category(key: str, _=Depends(admin_only)):
    r = await db.categories.delete_one({"key": key})
    if r.deleted_count == 0:
        raise HTTPException(404, "Category not found")
    return {"deleted": key}


# ---- App Settings (admin-controlled) ----
class SettingsIn(BaseModel):
    show_location: bool


async def _get_settings_doc() -> dict:
    doc = await db.settings.find_one({"_id": "app"})
    if not doc:
        await db.settings.update_one(
            {"_id": "app"},
            {"$setOnInsert": {"show_location": True}},
            upsert=True,
        )
        doc = {"show_location": True}
    return {"show_location": bool(doc.get("show_location", True))}


@api.get("/settings")
async def get_settings():
    return await _get_settings_doc()


@api.patch("/settings")
async def update_settings(body: SettingsIn, _=Depends(admin_only)):
    await db.settings.update_one(
        {"_id": "app"},
        {"$set": {"show_location": body.show_location}},
        upsert=True,
    )
    return await _get_settings_doc()


# ---- Uploads ----
@api.post("/upload")
async def upload_file(file: UploadFile = File(...), user=Depends(current_user)):
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(400, "File too large (max 15MB)")
    ext = (file.filename or "bin").rsplit(".", 1)[-1].lower()[:5] or "bin"
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4().hex}.{ext}"
    try:
        result = await run_in_threadpool(
            _put_object_sync, path, content, file.content_type or "application/octet-stream"
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Upload failed: {e}")
    await db.uploads.insert_one({
        "path": result["path"],
        "owner_id": user["user_id"],
        "size": result.get("size", len(content)),
        "content_type": file.content_type,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"path": result["path"], "url": f"/api/files/{result['path']}"}


@api.get("/files/{file_path:path}")
async def get_file(file_path: str, token: Optional[str] = Query(None)):
    try:
        content, ct = await run_in_threadpool(_get_object_sync, file_path)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(404, f"File not found: {e}")
    return Response(content=content, media_type=ct)


# ---- Listings ----
@api.post("/listings", status_code=201)
async def create_listing(body: ListingIn, user=Depends(current_user)):
    cat = await db.categories.find_one({"key": body.category_key})
    if not cat:
        raise HTTPException(400, "Invalid category")
    if len(body.photos) < MIN_PHOTOS:
        raise HTTPException(400, f"Please add at least {MIN_PHOTOS} photos")
    listing_id = str(uuid.uuid4())
    doc = {
        "listing_id": listing_id,
        "owner_id": user["user_id"],
        "owner_name": user["name"],
        "owner_mobile": user["mobile"],
        "category_key": body.category_key,
        "title": body.title.strip(),
        "description": (body.description or "").strip(),
        "details": body.details,
        "photos": body.photos,
        "video": body.video,
        "price": body.price,
        "negotiable": body.negotiable,
        "state": body.state,
        "district": body.district,
        "village": body.village,
        "seller_name": body.seller_name,
        "seller_mobile": body.seller_mobile,
        "seller_type": body.seller_type,
        "whatsapp": body.whatsapp,
        "status": "active",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.listings.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api.get("/listings")
async def list_listings(
    category: Optional[str] = None,
    q: Optional[str] = None,
    district: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    limit: int = 50,
    skip: int = 0,
):
    query: Dict[str, Any] = {"status": "active"}
    if category:
        query["category_key"] = category
    if district:
        query["district"] = {"$regex": district, "$options": "i"}
    if q:
        query["$or"] = [
            {"title": {"$regex": q, "$options": "i"}},
            {"details.brand": {"$regex": q, "$options": "i"}},
        ]
    if min_price is not None or max_price is not None:
        price_q: Dict[str, float] = {}
        if min_price is not None:
            price_q["$gte"] = min_price
        if max_price is not None:
            price_q["$lte"] = max_price
        query["price"] = price_q
    items = await db.listings.find(query, {"_id": 0}).sort("created_at", -1).skip(skip).limit(min(limit, 100)).to_list(100)
    return items

@api.get("/listings/mine")
async def my_listings(user=Depends(current_user)):
    items = await db.listings.find(
        {"owner_id": user["user_id"], "status": {"$ne": "deleted"}}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)
    return items

@api.get("/listings/{listing_id}")
async def get_listing(listing_id: str):
    item = await db.listings.find_one({"listing_id": listing_id}, {"_id": 0})
    if not item:
        raise HTTPException(404, "Listing not found")
    return item

@api.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user=Depends(current_user)):
    item = await db.listings.find_one({"listing_id": listing_id})
    if not item:
        raise HTTPException(404, "Listing not found")
    if item["owner_id"] != user["user_id"] and user.get("role") != "admin":
        raise HTTPException(403, "Not allowed")
    await db.listings.update_one({"listing_id": listing_id}, {"$set": {"status": "deleted"}})
    return {"deleted": listing_id}


class ListingUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    photos: Optional[List[str]] = None
    price: Optional[float] = None
    negotiable: Optional[bool] = None


@api.patch("/listings/{listing_id}")
async def update_listing(listing_id: str, body: ListingUpdate, user=Depends(current_user)):
    item = await db.listings.find_one({"listing_id": listing_id})
    if not item:
        raise HTTPException(404, "Listing not found")
    if item["owner_id"] != user["user_id"] and user.get("role") != "admin":
        raise HTTPException(403, "Not allowed")
    updates: Dict[str, Any] = {}
    if body.title is not None and body.title.strip():
        updates["title"] = body.title.strip()
    if body.description is not None:
        updates["description"] = body.description.strip()
    if body.photos is not None:
        if len(body.photos) < MIN_PHOTOS:
            raise HTTPException(400, f"Please add at least {MIN_PHOTOS} photos")
        updates["photos"] = body.photos
    if body.price is not None:
        updates["price"] = body.price
    if body.negotiable is not None:
        updates["negotiable"] = body.negotiable
    if updates:
        updates["updated_at"] = datetime.now(timezone.utc).isoformat()
        await db.listings.update_one({"listing_id": listing_id}, {"$set": updates})
    doc = await db.listings.find_one({"listing_id": listing_id}, {"_id": 0})
    return doc


# ---- Chat Threads & Messages ----
class ThreadStartIn(BaseModel):
    listing_id: str

class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


async def _get_or_create_thread(listing_id: str, buyer_id: str) -> dict:
    listing = await db.listings.find_one({"listing_id": listing_id, "status": "active"}, {"_id": 0})
    if not listing:
        raise HTTPException(404, "Listing not found")
    if listing["owner_id"] == buyer_id:
        raise HTTPException(400, "Cannot chat on your own listing")
    thread = await db.enquiries.find_one(
        {"listing_id": listing_id, "buyer_id": buyer_id},
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    if thread:
        return thread
    buyer = await db.users.find_one({"user_id": buyer_id}, {"_id": 0, "password_hash": 0})
    doc = {
        "enquiry_id": str(uuid.uuid4()),
        "listing_id": listing_id,
        "listing_title": listing["title"],
        "listing_price": listing["price"],
        "listing_photo": (listing.get("photos") or [None])[0],
        "seller_id": listing["owner_id"],
        "seller_name": listing.get("owner_name") or listing.get("seller_name"),
        "buyer_id": buyer_id,
        "buyer_name": buyer["name"],
        "buyer_mobile": buyer["mobile"],
        "channel": "chat",
        "read": False,
        "last_message": None,
        "last_message_at": None,
        "last_sender_id": None,
        "unread_for_seller": 0,
        "unread_for_buyer": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.enquiries.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.post("/threads", status_code=201)
async def start_thread(body: ThreadStartIn, user=Depends(current_user)):
    return await _get_or_create_thread(body.listing_id, user["user_id"])


@api.get("/threads")
async def list_threads(user=Depends(current_user)):
    uid = user["user_id"]
    items = await db.enquiries.find(
        {"channel": "chat", "$or": [{"seller_id": uid}, {"buyer_id": uid}]},
        {"_id": 0},
    ).sort("last_message_at", -1).to_list(500)
    items.sort(key=lambda x: x.get("last_message_at") or x.get("created_at"), reverse=True)
    for t in items:
        t["role"] = "seller" if t["seller_id"] == uid else "buyer"
        if t["role"] == "seller":
            t["other_name"] = t.get("buyer_name")
            t["other_mobile"] = t.get("buyer_mobile")
            t["unread_count"] = t.get("unread_for_seller", 0)
        else:
            t["other_name"] = t.get("seller_name") or "Seller"
            t["other_mobile"] = None
            t["unread_count"] = t.get("unread_for_buyer", 0)
    return items


def _thread_filter(thread_id: str, uid: str) -> dict:
    return {"enquiry_id": thread_id, "$or": [{"seller_id": uid}, {"buyer_id": uid}]}


@api.get("/threads/{thread_id}")
async def get_thread(thread_id: str, user=Depends(current_user)):
    t = await db.enquiries.find_one(_thread_filter(thread_id, user["user_id"]), {"_id": 0})
    if not t:
        raise HTTPException(404, "Thread not found")
    uid = user["user_id"]
    t["role"] = "seller" if t["seller_id"] == uid else "buyer"
    t["other_name"] = t.get("buyer_name") if t["role"] == "seller" else (t.get("seller_name") or "Seller")
    return t


@api.get("/threads/{thread_id}/messages")
async def get_messages(thread_id: str, user=Depends(current_user)):
    t = await db.enquiries.find_one(_thread_filter(thread_id, user["user_id"]), {"_id": 0, "enquiry_id": 1})
    if not t:
        raise HTTPException(404, "Thread not found")
    msgs = await db.messages.find({"thread_id": thread_id}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return msgs


@api.post("/threads/{thread_id}/messages", status_code=201)
async def send_message(thread_id: str, body: MessageIn, user=Depends(current_user)):
    t = await db.enquiries.find_one(_thread_filter(thread_id, user["user_id"]))
    if not t:
        raise HTTPException(404, "Thread not found")
    uid = user["user_id"]
    msg = {
        "msg_id": str(uuid.uuid4()),
        "thread_id": thread_id,
        "sender_id": uid,
        "sender_name": user["name"],
        "text": body.text.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.messages.insert_one(msg)
    msg.pop("_id", None)
    inc_field = "unread_for_buyer" if t["seller_id"] == uid else "unread_for_seller"
    await db.enquiries.update_one(
        {"enquiry_id": thread_id},
        {
            "$set": {
                "last_message": msg["text"][:200],
                "last_message_at": msg["created_at"],
                "last_sender_id": uid,
            },
            "$inc": {inc_field: 1},
        },
    )
    recipient_id = t["buyer_id"] if t["seller_id"] == uid else t["seller_id"]
    try:
        await send_push(
            recipients=[recipient_id],
            data={
                "title": user["name"],
                "message": msg["text"][:120],
                "action_url": f"/chat/{thread_id}",
            },
            idempotency_key=msg["msg_id"],
        )
    except Exception as e:
        logger.warning(f"Push failed (non-blocking): {e}")
    return msg


@api.post("/threads/{thread_id}/read")
async def mark_thread_read(thread_id: str, user=Depends(current_user)):
    t = await db.enquiries.find_one(_thread_filter(thread_id, user["user_id"]))
    if not t:
        raise HTTPException(404, "Thread not found")
    uid = user["user_id"]
    field = "unread_for_seller" if t["seller_id"] == uid else "unread_for_buyer"
    await db.enquiries.update_one({"enquiry_id": thread_id}, {"$set": {field: 0, "read": True}})
    return {"ok": True}


@api.get("/threads/unread/count")
async def threads_unread_count(user=Depends(current_user)):
    uid = user["user_id"]
    threads = await db.enquiries.find(
        {"channel": "chat", "$or": [{"seller_id": uid}, {"buyer_id": uid}]},
        {"_id": 0, "seller_id": 1, "unread_for_seller": 1, "unread_for_buyer": 1},
    ).to_list(1000)
    total = 0
    for t in threads:
        if t["seller_id"] == uid:
            total += int(t.get("unread_for_seller") or 0)
        else:
            total += int(t.get("unread_for_buyer") or 0)
    return {"count": total}


# ---- Enquiries (buyer leads for sellers) ----
class EnquiryIn(BaseModel):
    listing_id: str
    channel: str = Field(pattern="^(call|whatsapp)$")


@api.post("/enquiries", status_code=201)
async def create_enquiry(body: EnquiryIn, user=Depends(current_user)):
    listing = await db.listings.find_one({"listing_id": body.listing_id, "status": "active"}, {"_id": 0})
    if not listing:
        raise HTTPException(404, "Listing not found")
    if listing["owner_id"] == user["user_id"]:
        raise HTTPException(400, "Cannot enquire on your own listing")
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
    existing = await db.enquiries.find_one(
        {"listing_id": body.listing_id, "buyer_id": user["user_id"], "created_at": {"$gte": cutoff}},
        {"_id": 0},
    )
    if existing:
        if existing.get("channel") != body.channel:
            await db.enquiries.update_one(
                {"enquiry_id": existing["enquiry_id"]},
                {"$set": {"channel": body.channel}},
            )
            existing["channel"] = body.channel
        return existing
    doc = {
        "enquiry_id": str(uuid.uuid4()),
        "listing_id": body.listing_id,
        "listing_title": listing["title"],
        "listing_price": listing["price"],
        "listing_photo": (listing.get("photos") or [None])[0],
        "seller_id": listing["owner_id"],
        "buyer_id": user["user_id"],
        "buyer_name": user["name"],
        "buyer_mobile": user["mobile"],
        "channel": body.channel,
        "read": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.enquiries.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/enquiries/mine")
async def my_enquiries(user=Depends(current_user)):
    items = await db.enquiries.find({"seller_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return items


@api.get("/enquiries/unread-count")
async def unread_count(user=Depends(current_user)):
    count = await db.enquiries.count_documents({"seller_id": user["user_id"], "read": False})
    return {"count": count}


@api.post("/enquiries/read-all")
async def read_all_enquiries(user=Depends(current_user)):
    await db.enquiries.update_many({"seller_id": user["user_id"], "read": False}, {"$set": {"read": True}})
    return {"marked": "all"}


# ---- Favorites ----
@api.post("/favorites/{listing_id}", status_code=201)
async def add_favorite(listing_id: str, user=Depends(current_user)):
    listing = await db.listings.find_one({"listing_id": listing_id, "status": "active"})
    if not listing:
        raise HTTPException(404, "Listing not found")
    await db.favorites.update_one(
        {"user_id": user["user_id"], "listing_id": listing_id},
        {"$setOnInsert": {
            "user_id": user["user_id"],
            "listing_id": listing_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    return {"saved": listing_id}


@api.delete("/favorites/{listing_id}")
async def remove_favorite(listing_id: str, user=Depends(current_user)):
    await db.favorites.delete_one({"user_id": user["user_id"], "listing_id": listing_id})
    return {"removed": listing_id}


@api.get("/favorites")
async def list_favorites(user=Depends(current_user)):
    favs = await db.favorites.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    ids = [f["listing_id"] for f in favs]
    if not ids:
        return []
    listings = await db.listings.find({"listing_id": {"$in": ids}, "status": "active"}, {"_id": 0}).to_list(500)
    order = {lid: i for i, lid in enumerate(ids)}
    listings.sort(key=lambda x: order.get(x["listing_id"], 0))
    return listings


@api.get("/favorites/ids")
async def favorite_ids(user=Depends(current_user)):
    favs = await db.favorites.find({"user_id": user["user_id"]}, {"_id": 0, "listing_id": 1}).to_list(1000)
    return {"ids": [f["listing_id"] for f in favs]}


# ---- Admin ----
@api.get("/admin/users")
async def admin_list_users(_=Depends(admin_only), q: Optional[str] = None):
    query: Dict[str, Any] = {}
    if q:
        query["$or"] = [
            {"name": {"$regex": q, "$options": "i"}},
            {"email": {"$regex": q, "$options": "i"}},
            {"mobile": {"$regex": q, "$options": "i"}},
        ]
    users = await db.users.find(query, {"_id": 0, "password_hash": 0}).sort("created_at", -1).limit(200).to_list(200)
    return users


@api.patch("/admin/users/{user_id}/ban")
async def admin_toggle_ban(user_id: str, admin=Depends(admin_only)):
    target = await db.users.find_one({"user_id": user_id})
    if not target:
        raise HTTPException(404, "User not found")
    if target.get("role") == "admin":
        raise HTTPException(400, "Cannot ban admin")
    new_val = not bool(target.get("is_banned"))
    await db.users.update_one({"user_id": user_id}, {"$set": {"is_banned": new_val}})
    return {"user_id": user_id, "is_banned": new_val}


@api.get("/admin/listings")
async def admin_list_listings(_=Depends(admin_only), status: Optional[str] = None):
    query: Dict[str, Any] = {}
    if status:
        query["status"] = status
    items = await db.listings.find(query, {"_id": 0}).sort("created_at", -1).limit(500).to_list(500)
    return items


@api.delete("/admin/listings/{listing_id}")
async def admin_delete_listing(listing_id: str, _=Depends(admin_only)):
    r = await db.listings.update_one({"listing_id": listing_id}, {"$set": {"status": "deleted"}})
    if r.matched_count == 0:
        raise HTTPException(404, "Listing not found")
    return {"deleted": listing_id}


# ---- Contact Requests (gated call / whatsapp access) ----
class ContactRequestIn(BaseModel):
    listing_id: str
    channel: str = Field(pattern="^(call|whatsapp)$")


class ContactActionIn(BaseModel):
    action: str = Field(pattern="^(accept|reject)$")


def _public_request(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


@api.post("/contact-requests", status_code=201)
async def create_contact_request(body: ContactRequestIn, user=Depends(current_user)):
    listing = await db.listings.find_one({"listing_id": body.listing_id, "status": "active"}, {"_id": 0})
    if not listing:
        raise HTTPException(404, "Listing not found")
    if listing["owner_id"] == user["user_id"]:
        raise HTTPException(400, "Cannot request contact on your own listing")

    # Reuse a non-rejected request for the same listing+buyer+channel so buyers
    # don't spam duplicate pending requests.
    existing = await db.contact_requests.find_one(
        {
            "listing_id": body.listing_id,
            "buyer_id": user["user_id"],
            "channel": body.channel,
            "status": {"$in": ["pending", "accepted"]},
        },
        {"_id": 0},
    )
    if existing:
        return existing

    doc = {
        "request_id": str(uuid.uuid4()),
        "listing_id": body.listing_id,
        "listing_title": listing["title"],
        "listing_photo": (listing.get("photos") or [None])[0],
        "seller_id": listing["owner_id"],
        "seller_name": listing.get("owner_name") or listing.get("seller_name"),
        "seller_mobile": listing.get("seller_mobile") or listing.get("owner_mobile"),
        "whatsapp": bool(listing.get("whatsapp", True)),
        "buyer_id": user["user_id"],
        "buyer_name": user["name"],
        "buyer_mobile": user["mobile"],
        "channel": body.channel,
        "status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.contact_requests.insert_one(doc)
    doc.pop("_id", None)

    ch = "call" if body.channel == "call" else "WhatsApp"
    await create_notification(
        user_id=listing["owner_id"],
        ntype="request_received",
        title="New contact request",
        body=f"{user['name']} requested to {ch} about {listing['title']}",
        data={"action_url": "/requests", "request_id": doc["request_id"]},
    )
    return doc


@api.get("/contact-requests/incoming")
async def incoming_contact_requests(user=Depends(current_user)):
    items = await db.contact_requests.find(
        {"seller_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return items


@api.get("/contact-requests/mine")
async def my_contact_requests(user=Depends(current_user)):
    items = await db.contact_requests.find(
        {"buyer_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    return items


@api.get("/contact-requests/for-listing/{listing_id}")
async def contact_requests_for_listing(listing_id: str, user=Depends(current_user)):
    items = await db.contact_requests.find(
        {"listing_id": listing_id, "buyer_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).to_list(50)
    return items


@api.get("/contact-requests/incoming/pending-count")
async def incoming_pending_count(user=Depends(current_user)):
    count = await db.contact_requests.count_documents(
        {"seller_id": user["user_id"], "status": "pending"}
    )
    return {"count": count}


@api.patch("/contact-requests/{request_id}")
async def act_on_contact_request(request_id: str, body: ContactActionIn, user=Depends(current_user)):
    req = await db.contact_requests.find_one({"request_id": request_id})
    if not req:
        raise HTTPException(404, "Request not found")
    if req["seller_id"] != user["user_id"]:
        raise HTTPException(403, "Only the ad owner can respond to this request")
    if req["status"] != "pending":
        raise HTTPException(400, "Request already handled")

    new_status = "accepted" if body.action == "accept" else "rejected"
    await db.contact_requests.update_one(
        {"request_id": request_id},
        {"$set": {"status": new_status, "responded_at": datetime.now(timezone.utc).isoformat()}},
    )
    ch = "call" if req["channel"] == "call" else "WhatsApp"
    if new_status == "accepted":
        title = "Request accepted ✅"
        bdy = f"{req['seller_name'] or 'The seller'} accepted your {ch} request for {req['listing_title']}"
    else:
        title = "Request declined"
        bdy = f"{req['seller_name'] or 'The seller'} declined your {ch} request for {req['listing_title']}"
    await create_notification(
        user_id=req["buyer_id"],
        ntype=f"request_{new_status}",
        title=title,
        body=bdy,
        data={"action_url": f"/listing/{req['listing_id']}", "request_id": request_id},
    )
    updated = await db.contact_requests.find_one({"request_id": request_id}, {"_id": 0})
    return updated


# ---- Notifications (in-app) ----
@api.get("/notifications")
async def list_notifications(user=Depends(current_user)):
    items = await db.notifications.find(
        {"user_id": user["user_id"]}, {"_id": 0}
    ).sort("created_at", -1).limit(100).to_list(100)
    return items


@api.get("/notifications/unread-count")
async def notifications_unread_count(user=Depends(current_user)):
    count = await db.notifications.count_documents({"user_id": user["user_id"], "read": False})
    return {"count": count}


@api.post("/notifications/read-all")
async def mark_all_notifications_read(user=Depends(current_user)):
    await db.notifications.update_many(
        {"user_id": user["user_id"], "read": False}, {"$set": {"read": True}}
    )
    return {"marked": "all"}


@api.post("/notifications/{notif_id}/read")
async def mark_notification_read(notif_id: str, user=Depends(current_user)):
    await db.notifications.update_one(
        {"notif_id": notif_id, "user_id": user["user_id"]}, {"$set": {"read": True}}
    )
    return {"ok": True}


# ---- Admin: Deals (contact requests) & Chats (read-only) ----
@api.get("/admin/contact-requests")
async def admin_contact_requests(_=Depends(admin_only), status: Optional[str] = None):
    query: Dict[str, Any] = {}
    if status:
        query["status"] = status
    items = await db.contact_requests.find(query, {"_id": 0}).sort("created_at", -1).limit(500).to_list(500)
    return items


@api.get("/admin/threads")
async def admin_threads(_=Depends(admin_only)):
    items = await db.enquiries.find({"channel": "chat"}, {"_id": 0}).to_list(1000)
    items.sort(key=lambda x: x.get("last_message_at") or x.get("created_at"), reverse=True)
    return items


@api.get("/admin/threads/{thread_id}")
async def admin_get_thread(thread_id: str, _=Depends(admin_only)):
    t = await db.enquiries.find_one({"enquiry_id": thread_id}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Thread not found")
    return t


@api.get("/admin/threads/{thread_id}/messages")
async def admin_thread_messages(thread_id: str, _=Depends(admin_only)):
    msgs = await db.messages.find({"thread_id": thread_id}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return msgs


# ---- Admin: broadcast notifications ---------------------------------------
class BroadcastIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=600)
    # Optional Hindi versions. Hindi users get these; English users get the above.
    title_hi: Optional[str] = Field(default=None, max_length=120)
    message_hi: Optional[str] = Field(default=None, max_length=600)
    deeplink: Optional[str] = None
    also_in_app: bool = True


class TranslateIn(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    to: str = "hi"


async def _bulk_in_app_notifications(title: str, body: str, deeplink: Optional[str],
                                     title_hi: Optional[str] = None,
                                     message_hi: Optional[str] = None) -> int:
    """Write the same notification into every active user's in-app bell,
    in the language that user reads."""
    now = datetime.now(timezone.utc).isoformat()
    data = {"action_url": deeplink} if deeplink else {}
    batch: List[dict] = []
    total = 0
    async for u in db.users.find(
        {"is_banned": {"$ne": True}}, {"_id": 0, "user_id": 1, "lang": 1}
    ):
        use_hi = u.get("lang") == "hi" and (message_hi or title_hi)
        batch.append({
            "notif_id": str(uuid.uuid4()),
            "user_id": u["user_id"],
            "type": "broadcast",
            "title": (title_hi or title) if use_hi else title,
            "body": (message_hi or body) if use_hi else body,
            "data": data,
            "read": False,
            "created_at": now,
        })
        if len(batch) >= 1000:
            await db.notifications.insert_many(batch)
            total += len(batch)
            batch = []
    if batch:
        await db.notifications.insert_many(batch)
        total += len(batch)
    return total


async def _run_broadcast(broadcast_id: str) -> None:
    """Background worker: fan the message out, then record the outcome."""
    b = await db.broadcasts.find_one({"broadcast_id": broadcast_id})
    if not b:
        return
    title, message = b["title"], b["message"]
    title_hi, message_hi = b.get("title_hi") or "", b.get("message_hi") or ""
    extra = {"deeplink": b["deeplink"]} if b.get("deeplink") else None
    sent = failed = 0
    status = "sent"
    try:
        if b.get("also_in_app"):
            try:
                await _bulk_in_app_notifications(title, message, b.get("deeplink"), title_hi, message_hi)
            except Exception as e:
                logger.warning(f"broadcast {broadcast_id}: in-app insert failed: {e}")

        if FCM_CONFIGURED:
            devices = await _all_active_tokens()
            # Two audiences: users reading Hindi, and everyone else.
            groups = {
                "hi": [(d["device_token"], title_hi or title, message_hi or message)
                       for d in devices if norm_lang(d.get("lang")) == "hi"],
                "en": [(d["device_token"], title, message)
                       for d in devices if norm_lang(d.get("lang")) != "hi"],
            }
            for _lang, entries in groups.items():
                for i in range(0, len(entries), 400):
                    chunk = entries[i:i + 400]
                    tokens = [c[0] for c in chunk]
                    g_title, g_body = chunk[0][1], chunk[0][2]
                    res = await _fcm_send_many(tokens, g_title, g_body, extra)
                    sent += res["sent"]
                    failed += res["failed"]
                    if res["dead"]:
                        await _deactivate_tokens(res["dead"])
                    await db.broadcasts.update_one(
                        {"broadcast_id": broadcast_id}, {"$set": {"sent": sent, "failed": failed}}
                    )
        elif EMERGENT_PUSH_CONFIGURED:
            user_ids = [u["user_id"] async for u in db.users.find({"is_banned": {"$ne": True}}, {"_id": 0, "user_id": 1})]
            for i in range(0, len(user_ids), 100):
                resp = await _push_client.post(
                    "/api/v1/push/trigger",
                    json={"recipients": user_ids[i:i + 100], "data": {"title": title, "message": message}},
                )
                resp.raise_for_status()
                sent += len(user_ids[i:i + 100])
        else:
            raise RuntimeError("no push provider configured")

        status = "sent" if failed == 0 else "partial"
    except Exception as e:
        logger.error(f"broadcast {broadcast_id} failed: {e}")
        status = "failed"
    finally:
        await db.broadcasts.update_one(
            {"broadcast_id": broadcast_id},
            {
                "$set": {
                    "status": status,
                    "sent": sent,
                    "failed": failed,
                    "finished_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )


@api.get("/admin/push-status")
async def admin_push_status(_=Depends(admin_only)):
    """What the dashboard needs to know before offering a broadcast."""
    devices = await db.push_tokens.count_documents({"active": True})
    devices_hi = await db.push_tokens.count_documents({"active": True, "lang": "hi"})
    devices_en = await db.push_tokens.count_documents({"active": True, "lang": {"$ne": "hi"}})
    users = await db.users.count_documents({"is_banned": {"$ne": True}})
    return {
        "configured": PUSH_CONFIGURED,
        "provider": PUSH_PROVIDER,
        "devices": devices,
        "devices_hi": devices_hi,
        "devices_en": devices_en,
        "users": users,
        "translate_configured": bool(GOOGLE_TRANSLATE_API_KEY) or True,
        "fcm_project": _fcm_creds["project_id"] if _fcm_creds else None,
    }


@api.post("/admin/translate")
async def admin_translate(body: TranslateIn, _=Depends(admin_only)):
    """Live English -> Hindi translation for the broadcast composer."""
    return await translate_text(body.text, body.to)


@api.post("/admin/broadcast/test")
async def admin_broadcast_test(body: BroadcastIn, admin=Depends(admin_only)):
    """Send only to the calling admin's own devices - safe way to verify setup."""
    if not PUSH_CONFIGURED:
        raise HTTPException(503, "Push is not configured on the server")
    tokens = await _tokens_for_users([admin["user_id"]])
    if not tokens:
        raise HTTPException(
            400,
            "No registered device for this admin account. Open the app, allow notifications, then try again.",
        )
    extra = {"deeplink": body.deeplink} if body.deeplink else None
    # Send the test in the language this admin reads.
    if norm_lang(admin.get("lang")) == "hi" and (body.message_hi or body.title_hi):
        t_title = body.title_hi or body.title
        t_body = body.message_hi or body.message
    else:
        t_title = body.title
        t_body = body.message
    if FCM_CONFIGURED:
        res = await _fcm_send_many(tokens, t_title, t_body, extra)
        if res["dead"]:
            await _deactivate_tokens(res["dead"])
        if res["sent"] == 0:
            raise HTTPException(502, f"FCM rejected the message for {res['failed']} device(s)")
        return {"status": "sent", "devices": res["sent"]}
    await send_push([admin["user_id"]], {"title": t_title, "message": t_body, **(extra or {})})
    return {"status": "sent", "devices": len(tokens)}


@api.post("/admin/broadcast", status_code=201)
async def admin_broadcast(body: BroadcastIn, background: BackgroundTasks, admin=Depends(admin_only)):
    """Queue a message to every non-banned user's devices."""
    if not PUSH_CONFIGURED:
        raise HTTPException(
            503,
            "Push is not configured. Set FCM_SERVICE_ACCOUNT_JSON on the server to enable notifications.",
        )
    devices = await _all_active_tokens()
    if not devices:
        raise HTTPException(400, "No devices registered yet - nobody would receive this.")

    now = datetime.now(timezone.utc).isoformat()
    doc = {
        "broadcast_id": str(uuid.uuid4()),
        "title": body.title.strip(),
        "message": body.message.strip(),
        "title_hi": (body.title_hi or "").strip() or None,
        "message_hi": (body.message_hi or "").strip() or None,
        "deeplink": body.deeplink,
        "also_in_app": body.also_in_app,
        "created_by": admin["user_id"],
        "created_by_email": admin.get("email"),
        "created_at": now,
        "status": "sending",
        "total_devices": len(devices),
        "sent": 0,
        "failed": 0,
    }
    await db.broadcasts.insert_one(doc)
    doc.pop("_id", None)
    background.add_task(_run_broadcast, doc["broadcast_id"])
    return doc


@api.get("/admin/broadcasts")
async def admin_broadcasts(_=Depends(admin_only)):
    return await db.broadcasts.find({}, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
