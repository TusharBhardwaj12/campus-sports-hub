"""Core infrastructure: DB, security (hashing/JWT/role deps), shared utilities,
notification/audit/analytics writers. Repositories are the Mongo collections
accessed through `db` with `{"_id": 0}` projections (ids are UUID strings)."""
import hashlib
import hmac
import os
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request
from motor.motor_asyncio import AsyncIOMotorClient

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]

JWT_ALGORITHM = "HS256"
CAMPUS_TZ = ZoneInfo(os.environ["CAMPUS_TZ"])
P = {"_id": 0}  # default projection: never return Mongo _id
PUBLIC_USER = {"_id": 0, "password_hash": 0}


# ---------------------------------------------------------------- utilities
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def parse(s: str) -> datetime:
    return datetime.fromisoformat(s)


def new_id() -> str:
    return str(uuid.uuid4())


def short_code(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:6].upper()}"


def local_today() -> str:
    return now_utc().astimezone(CAMPUS_TZ).date().isoformat()


def slot_bounds(date: str, slot: str) -> tuple[datetime, datetime]:
    """slot format 'HH:MM-HH:MM' on campus-local date -> UTC datetimes."""
    start_s, end_s = slot.split("-")
    start = datetime.fromisoformat(f"{date}T{start_s}:00").replace(tzinfo=CAMPUS_TZ)
    end = datetime.fromisoformat(f"{date}T{end_s}:00").replace(tzinfo=CAMPUS_TZ)
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


def hour_slots(open_hour: int, close_hour: int) -> list[str]:
    return [f"{h:02d}:00-{h + 1:02d}:00" for h in range(open_hour, close_hour)]


def err(status: int, message: str):
    raise HTTPException(status_code=status, detail=message)


# ---------------------------------------------------------------- security
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def create_access_token(user_id: str, role: str, remember: bool) -> str:
    exp = now_utc() + (timedelta(days=30) if remember else timedelta(hours=12))
    return jwt.encode({"sub": user_id, "role": role, "exp": exp, "type": "access"},
                      os.environ["JWT_SECRET"], algorithm=JWT_ALGORITHM)


def sign_token(token_id: str, secret: str) -> str:
    """QR payload: opaque id + rotating secret + HMAC; contains no student info."""
    mac = hmac.new(os.environ["JWT_SECRET"].encode(), f"{token_id}.{secret}".encode(), hashlib.sha256).hexdigest()[:20]
    return f"CSH1.{token_id}.{secret}.{mac}"


def verify_qr(payload: str) -> tuple[str, str] | None:
    parts = payload.strip().split(".")
    if len(parts) != 4 or parts[0] != "CSH1":
        return None
    _, token_id, secret, mac = parts
    if not hmac.compare_digest(sign_token(token_id, secret), payload.strip()):
        return None
    return token_id, secret


async def user_from_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        err(401, "Your session has expired. Please log in again.")
    except jwt.InvalidTokenError:
        err(401, "Please log in to continue.")
    if payload.get("type") != "access":
        err(401, "Please log in to continue.")
    user = await db.users.find_one({"id": payload["sub"]}, PUBLIC_USER)
    if not user:
        err(401, "Account not found.")
    if user.get("status") != "ACTIVE":
        err(403, "Your account is blocked. Contact the sports office.")
    if await db.revoked_tokens.find_one({"token": token}):
        err(401, "You have been logged out.")
    return user


async def get_current_user(request: Request) -> dict:
    auth = request.headers.get("Authorization", "")
    token = auth[7:] if auth.startswith("Bearer ") else request.query_params.get("token")
    if not token:
        err(401, "Please log in to continue.")
    user = await user_from_token(token)
    request.state.user = user
    return user


def require_roles(*roles: str):
    async def dep(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in roles:
            err(403, "You don't have permission to do that.")
        return user
    return dep


student_only = require_roles("STUDENT")
staff_or_admin = require_roles("STAFF", "ADMIN")
admin_only = require_roles("ADMIN")


# ---------------------------------------------------------------- writers
async def notify(user_id: str, ntype: str, title: str, message: str, ref: str | None = None):
    """In-app channel now; `channels` lets push/email/SMS dispatchers pick it up later."""
    await db.notifications.insert_one({
        "id": new_id(), "user_id": user_id, "type": ntype, "title": title, "message": message,
        "ref": ref, "read": False, "channels": ["in_app"], "created_at": iso(now_utc()),
    })


async def audit(user: dict | None, action: str, obj_type: str, obj_id: str | None, description: str):
    await db.audit_logs.insert_one({
        "id": new_id(), "user_id": user["id"] if user else None,
        "user_name": user["name"] if user else "system", "role": user["role"] if user else "SYSTEM",
        "action": action, "object_type": obj_type, "object_id": obj_id,
        "description": description, "created_at": iso(now_utc()),
    })


async def event(name: str, user_id: str | None = None, **data):
    """Analytics event stream for the future AI/ML module."""
    await db.analytics_events.insert_one({
        "id": new_id(), "event": name, "user_id": user_id, "data": data, "created_at": iso(now_utc()),
    })


async def get_rules() -> dict:
    return await db.fine_rules.find_one({"id": "default"}, P)
