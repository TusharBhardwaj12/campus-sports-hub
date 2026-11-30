"""Auth routes: login (email or student ID), logout, forgot/reset password.
Designed with an `auth_provider` field on users so college SSO can be added later."""
import logging
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from core import (PUBLIC_USER, audit, create_access_token, db, err, get_current_user, hash_password, iso,
                  now_utc, parse, verify_password)

router = APIRouter(prefix="/api/auth")
log = logging.getLogger("auth")


class LoginIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = True


class ForgotIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=120)


class ResetIn(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


def _query(identifier: str) -> dict:
    ident = identifier.strip()
    return {"$or": [{"email": ident.lower()}, {"student_id": ident.upper()}]}


@router.post("/login")
async def login(body: LoginIn, request: Request):
    key = body.identifier.strip().lower()  # per-account lockout (ingress IPs rotate)
    att = await db.login_attempts.find_one({"identifier": key})
    if att and att.get("count", 0) >= 5 and parse(att["last"]) > now_utc() - timedelta(minutes=15):
        err(429, "Too many failed attempts. Try again in 15 minutes.")
    user = await db.users.find_one(_query(body.identifier))
    if not user or not verify_password(body.password, user["password_hash"]):
        await db.login_attempts.update_one({"identifier": key}, {"$inc": {"count": 1}, "$set": {"last": iso(now_utc())}},
                                           upsert=True)
        err(401, "Incorrect email/Student ID or password.")
    if user.get("status") != "ACTIVE":
        err(403, "Your account is blocked. Contact the sports office.")
    await db.login_attempts.delete_one({"identifier": key})
    await db.users.update_one({"id": user["id"]}, {"$set": {"last_login_at": iso(now_utc())}})
    token = create_access_token(user["id"], user["role"], body.remember)
    public = await db.users.find_one({"id": user["id"]}, PUBLIC_USER)
    await audit(public, "LOGIN", "user", user["id"], f"{user['role']} login")
    return {"access_token": token, "user": public}


@router.post("/logout")
async def logout(request: Request, user: dict = Depends(get_current_user)):
    token = request.headers.get("Authorization", "")[7:]
    await db.revoked_tokens.insert_one({"token": token, "expires_at": now_utc() + timedelta(days=31)})
    await audit(user, "LOGOUT", "user", user["id"], "logout")
    return {"ok": True}


@router.get("/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@router.post("/forgot-password")
async def forgot(body: ForgotIn):
    user = await db.users.find_one(_query(body.identifier), {"_id": 0, "id": 1, "email": 1})
    if user:
        token = secrets.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({"token": token, "user_id": user["id"], "used": False,
                                                   "expires_at": now_utc() + timedelta(hours=1)})
        # Email delivery to be added later; dev: logged to console.
        log.info("Password reset token for %s: %s", user["email"], token)
    return {"message": "If an account exists, password reset instructions have been sent to the college email."}


@router.post("/reset-password")
async def reset(body: ResetIn):
    rec = await db.password_reset_tokens.find_one({"token": body.token, "used": False})
    if not rec or rec["expires_at"].replace(tzinfo=now_utc().tzinfo) < now_utc():
        err(400, "This reset link is invalid or has expired.")
    await db.users.update_one({"id": rec["user_id"]}, {"$set": {"password_hash": hash_password(body.new_password)}})
    await db.password_reset_tokens.update_one({"token": body.token}, {"$set": {"used": True}})
    return {"message": "Password updated. You can log in now."}
