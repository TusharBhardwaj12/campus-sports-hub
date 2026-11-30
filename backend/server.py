"""Campus Sports Hub API.
Layers: routes_* (HTTP + validation) -> services (business rules) -> core (data access, security, writers) -> MongoDB.
ml_ready.py exposes the analytics feature pipeline for a future AI/ML module."""
import asyncio
import logging
from contextlib import suppress
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from pymongo import ASCENDING, DESCENDING, IndexModel  # noqa: E402
from starlette.middleware.cors import CORSMiddleware  # noqa: E402
import os  # noqa: E402

from core import client, db  # noqa: E402
import ml_ready  # noqa: E402
import routes_admin  # noqa: E402
import routes_auth  # noqa: E402
import routes_staff  # noqa: E402
import routes_student  # noqa: E402
from seed import seed  # noqa: E402
from services import sweep  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


def ix(*fields, unique=False, sparse=False, name=None, **kw):
    keys = [(f[1:], DESCENDING) if f.startswith("-") else (f, ASCENDING) for f in fields]
    return IndexModel(keys, unique=unique, sparse=sparse, name=name or "_".join(fields), **kw)


INDEXES: dict[str, list[IndexModel]] = {
    "users": [ix("id", unique=True), ix("email", unique=True), ix("student_id", sparse=True), ix("role", "name")],
    "equipment": [ix("id", unique=True), ix("category"), ix("name"), ix("location")],
    "equipment_units": [ix("id", unique=True), ix("equipment_id", "status"), ix("reservation_id"), ix("loan_id")],
    "reservations": [ix("id", unique=True), ix("code", unique=True), ix("student_id", "status"),
                     ix("active_key", unique=True, sparse=True)],
    "digital_tokens": [ix("id", unique=True), ix("reservation_id"), ix("status", "valid_until"), ix("student_id")],
    "loans": [ix("id", unique=True), ix("token_id", unique=True), ix("student_id", "status"), ix("status", "due_at"),
              ix("-issued_at"), ix("returned_at")],
    "returns": [ix("loan_id"), ix("created_at")],
    "fines": [ix("id", unique=True), ix("student_id", "status"), ix("status"), ix("-created_at")],
    "facilities": [ix("id", unique=True)],
    "facility_bookings": [ix("id", unique=True), ix("active_key", unique=True, sparse=True), ix("facility_id", "date"),
                          ix("student_id", "status"), ix("status", "end")],
    "facility_slots": [ix("facility_id", "date", "slot", unique=True)],
    "notifications": [ix("user_id", "-created_at"), ix("user_id", "read")],
    "audit_logs": [ix("-created_at"), ix("action")],
    "analytics_events": [ix("event", "created_at")],
    "login_attempts": [ix("identifier")],
    "revoked_tokens": [ix("token"), IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl")],
    "password_reset_tokens": [IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl")],
    "files": [ix("storage_path")],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI(title="Campus Sports Hub API")
for r in (routes_auth.router, routes_student.router, routes_staff.router, routes_admin.router, ml_ready.router):
    app.include_router(r)


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(x) for x in first.get("loc", [])[1:]) or "input"
    return JSONResponse(status_code=422, content={"detail": f"Please check {field}: {first.get('msg', 'invalid value')}."})


app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])


async def sweeper():
    while True:
        try:
            await sweep()
        except Exception as exc:  # keep the loop alive
            logger.error("sweep failed: %s", exc)
        await asyncio.sleep(30)


@app.on_event("startup")
async def startup():
    await ensure_indexes()
    try:
        if await seed():
            logger.info("Demo data seeded")
    except Exception as exc:  # concurrent seed (e.g. manual run) must not block boot
        logger.error("seed skipped: %s", exc)
    with suppress(Exception):
        routes_staff.init_storage()
    app.state.sweeper = asyncio.create_task(sweeper())


@app.on_event("shutdown")
async def shutdown():
    app.state.sweeper.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.sweeper
    client.close()
