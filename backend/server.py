"""Krishi Yanter - Agricultural Marketplace Backend."""
import os
import hmac
import hashlib
import mimetypes
import secrets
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
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query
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

# ---- Email Config (Google HTTPS Webhook / Brevo fallback) ----
GMAIL_WEBHOOK_URL = os.environ.get('GMAIL_WEBHOOK_URL', '').strip()
BREVO_API_KEY = os.environ.get('BREVO_API_KEY', '').strip()
EMAIL_CONFIGURED = bool(GMAIL_WEBHOOK_URL or BREVO_API_KEY)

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

# ---- Push Notifications (Emergent managed relay) ----
PUSH_BASE_URL = "https://integrations.emergentagent.com"
PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
_push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL,
    headers={"X-Push-Key": PUSH_KEY},
    timeout=10.0,
)


async def send_push(recipients: List[str], data: Dict[str, Any], idempotency_key: Optional[str] = None) -> None:
    """Relay a push notification to the Emergent managed push service."""
    recipients = [r for r in (recipients or []) if r][:100]
    if not recipients:
        return
    if "title" not in data or "message" not in data:
        raise ValueError("push data must include title and message")
    payload: Dict[str, Any] = {"recipients": recipients, "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    resp = await _push_client.post("/api/v1/push/trigger", json=payload)
    resp.raise_for_status()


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

    for c in DEFAULT_CATEGORIES:
        # schema_type is always synced so existing categories pick up their dedicated forms
        on_insert = {k: v for k, v in c.items() if k != "schema_type"}
        await db.categories.update_one(
            {"key": c["key"]},
            {"$setOnInsert": on_insert, "$set": {"schema_type": c["schema_type"]}},
            upsert=True,
        )

    existing = await db.users.find_one({"email": ADMIN_EMAIL})
    if not existing:
        await db.users.insert_one({
            "user_id": str(uuid.uuid4()),
            "name": ADMIN_NAME,
            "mobile": ADMIN_MOBILE,
            "email": ADMIN_EMAIL,
            "password_hash": hash_password(ADMIN_PASSWORD),
            "email_verified": True,
            "role": "admin",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        logger.info(f"Seeded admin: {ADMIN_EMAIL}")
    elif existing.get("role") != "admin" and existing.get("email_verified"):
        # The account already exists (e.g. you signed up normally before setting
        # ADMIN_EMAIL) but never received the role. Promote it, so pointing
        # ADMIN_EMAIL at an address just works instead of silently leaving you
        # without the Admin Dashboard. Only VERIFIED accounts qualify, so an
        # unverified signup can never claim admin access this way.
        await db.users.update_one({"email": ADMIN_EMAIL}, {"$set": {"role": "admin"}})
        logger.info(f"Promoted existing account to admin via ADMIN_EMAIL: {ADMIN_EMAIL}")
    elif existing.get("role") == "admin":
        logger.info(f"Admin account already active: {ADMIN_EMAIL}")
    else:
        logger.warning(
            f"ADMIN_EMAIL {ADMIN_EMAIL} exists but is not email-verified yet — "
            "verify that address in the app to activate admin access."
        )

    # Warn about privileged accounts left behind when the admin email is moved,
    # so an old seeded admin doesn't linger unnoticed.
    stale_admins = await db.users.find(
        {"role": "admin", "email": {"$ne": ADMIN_EMAIL}}, {"_id": 0, "email": 1}
    ).to_list(20)
    if stale_admins:
        logger.warning(
            "Other admin accounts still exist (not the configured ADMIN_EMAIL): "
            + ", ".join(a["email"] for a in stale_admins)
        )

    logger.info(f"Krishi Yanter API started | email_configured={EMAIL_CONFIGURED}")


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
    }


# ---- Push Notification Registration ----
class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str


@api.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, user=Depends(current_user)):
    try:
        resp = await _push_client.post(
            "/api/v1/push/users/register",
            json={"user_id": user["user_id"], "platform": body.platform, "device_token": body.device_token},
        )
        resp.raise_for_status()
    except Exception as e:
        logger.warning(f"register-push failed (non-blocking): {e}")
        return {"status": "skipped"}
    return {"status": "registered"}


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


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
