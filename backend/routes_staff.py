"""Staff (and admin) operational routes: token validation, issue, return, photo upload,
active loans, manual lookup, dashboard, fine payment, inventory status, no-dues CSV."""
import csv
import io
import os
import uuid

import requests
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from core import (P, audit, db, err, event, get_current_user, iso, local_today, notify, now_utc, staff_or_admin)
import services as svc
from routes_student import rx

router = APIRouter(prefix="/api")

# ---------------------------------------------------------------- object storage
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "campus-sports-hub"
_storage_key = None


def init_storage(force: bool = False):
    global _storage_key
    if _storage_key and not force:
        return _storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ["EMERGENT_LLM_KEY"]}, timeout=30)
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                        headers={"X-Storage-Key": init_storage(), "Content-Type": content_type}, data=data, timeout=120)
    if resp.status_code == 404:
        resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                            headers={"X-Storage-Key": init_storage(True), "Content-Type": content_type}, data=data, timeout=120)
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage()}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


ALLOWED_IMG = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic"}


async def store_image(file: UploadFile, user: dict, folder: str) -> str:
    ctype = file.content_type or "image/jpeg"
    if ctype not in ALLOWED_IMG:
        err(400, "Please upload a JPG, PNG or WEBP image.")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        err(400, "Image is too large (max 8 MB).")
    path = f"{APP_NAME}/{folder}/{user['id']}/{uuid.uuid4()}.{ALLOWED_IMG[ctype]}"
    try:
        result = put_object(path, data, ctype)
    except requests.RequestException:
        err(502, "Unable to upload photo right now. You can continue without it.")
    await db.files.insert_one({"id": str(uuid.uuid4()), "storage_path": result["path"], "original_filename": file.filename,
                               "content_type": ctype, "size": result.get("size"), "uploaded_by": user["id"],
                               "is_deleted": False, "created_at": iso(now_utc())})
    return result["path"]


@router.post("/uploads/return-photo")
async def upload_return_photo(file: UploadFile = File(...), user: dict = Depends(staff_or_admin)):
    return {"path": await store_image(file, user, "returns")}


@router.get("/files/{path:path}")
async def download(path: str, user: dict = Depends(get_current_user)):
    rec = await db.files.find_one({"storage_path": path, "is_deleted": False}, P)
    if not rec:
        err(404, "File not found.")
    try:
        data, ctype = get_object(path)
    except requests.RequestException:
        raise HTTPException(502, "Unable to load image.")
    return Response(content=data, media_type=rec.get("content_type") or ctype)


# ---------------------------------------------------------------- validate / issue / return
class ScanIn(BaseModel):
    payload: str | None = Field(default=None, max_length=300)
    token_id: str | None = None
    manual: bool = False


async def _token_from(body: ScanIn) -> dict:
    if body.payload:
        return await svc.resolve_token(payload=body.payload)
    if body.token_id and body.manual:
        return await svc.resolve_token(token_id=body.token_id)
    err(400, "Unable to scan QR. Try manual lookup.")


@router.post("/tokens/validate")
async def validate(body: ScanIn, user: dict = Depends(staff_or_admin)):
    return await svc.validation_view(await _token_from(body))


@router.post("/tokens/{tid}/validate")
async def validate_by_id(tid: str, user: dict = Depends(staff_or_admin)):
    return await svc.validation_view(await svc.resolve_token(token_id=tid))


@router.post("/loans/issue")
async def issue(body: ScanIn, user: dict = Depends(staff_or_admin)):
    return await svc.issue_loan(await _token_from(body), user, manual=body.manual)


class ReturnIn(BaseModel):
    condition: str
    notes: str = Field(default="", max_length=500)
    photo_path: str | None = None
    manual: bool = False


@router.post("/loans/{lid}/return")
async def return_loan(lid: str, body: ReturnIn, user: dict = Depends(staff_or_admin)):
    loan = await db.loans.find_one({"id": lid}, P)
    if not loan:
        err(404, "Loan not found.")
    return await svc.return_loan(loan, user, body.condition, body.notes, body.photo_path, body.manual)


# ---------------------------------------------------------------- staff dashboard & lookup
@router.get("/staff/dashboard")
async def staff_dashboard(user: dict = Depends(staff_or_admin)):
    await svc.sweep()
    today = local_today()
    start = svc.slot_bounds(today, "00:00-23:59")[0]
    s = iso(start)
    recent = await db.loans.find({}, P).sort("updated_at", -1).to_list(8)
    return {
        "issued_today": await db.loans.count_documents({"issued_at": {"$gte": s}}),
        "returned_today": await db.loans.count_documents({"returned_at": {"$gte": s}}),
        "overdue": await db.loans.count_documents({"status": "OVERDUE"}),
        "damaged": await db.returns.count_documents({"condition": {"$in": ["DAMAGED", "LOST"]}, "created_at": {"$gte": s}}),
        "damaged_units": sum(e.get("damaged_quantity", 0) for e in await db.equipment.find({}, P).to_list(500)),
        "pending_reservations": await db.reservations.count_documents({"status": "CONFIRMED"}),
        "active_loans": await db.loans.count_documents({"status": {"$in": ["ACTIVE", "OVERDUE"]}}),
        "recent": recent, "server_time": iso(now_utc()),
    }


@router.get("/staff/lookup")
async def manual_lookup(q: str = Query(min_length=2), user: dict = Depends(staff_or_admin)):
    """Offline fallback: find a student by Student ID, name or Reservation ID."""
    r = rx(q)
    res_match = await db.reservations.find({"code": r}, P).to_list(10)
    sids = {x["student_id"] for x in res_match}
    students = await db.users.find({"role": "STUDENT", "$or": [{"student_id": r}, {"name": r}, {"id": {"$in": list(sids)}}]},
                                   {"_id": 0, "password_hash": 0}).to_list(10)
    out = []
    for s in students:
        reservations = await db.reservations.find({"student_id": s["id"], "status": "CONFIRMED"}, P).to_list(20)
        for x in reservations:
            t = await db.digital_tokens.find_one({"reservation_id": x["id"]}, {"_id": 0, "secret": 0}, sort=[("created_at", -1)])
            x["token_id"] = t["id"] if t else None
            x["token_status"] = svc.present_token(t, include_qr=False)["status"] if t else None
        out.append({"student": s, "reservations": reservations,
                    "loans": await db.loans.find({"student_id": s["id"], "status": {"$in": ["ACTIVE", "OVERDUE"]}}, P).to_list(20),
                    "outstanding_fine": await svc.outstanding_fines(s["id"])})
    return out


# ---------------------------------------------------------------- inventory status (staff operational)
class StatusIn(BaseModel):
    action: str  # MAINTENANCE | RESTORE | DAMAGED | REPAIRED
    quantity: int = Field(default=1, ge=1, le=500)
    notes: str = Field(default="", max_length=300)


@router.post("/equipment/{eid}/status")
async def equipment_status_action(eid: str, body: StatusIn, user: dict = Depends(staff_or_admin)):
    e = await db.equipment.find_one({"id": eid}, P)
    if not e:
        err(404, "Equipment not found.")
    now = iso(now_utc())
    a = body.action.upper()
    if a == "MAINTENANCE":
        await db.equipment.update_one({"id": eid}, {"$set": {"status": "MAINTENANCE", "updated_at": now}})
        await db.maintenance_records.insert_one({"id": svc.new_id(), "equipment_id": eid, "equipment_name": e["name"],
                                                 "type": "MAINTENANCE", "notes": body.notes, "status": "OPEN",
                                                 "created_at": now, "quantity": e["quantity"]})
    elif a == "RESTORE":
        await db.equipment.update_one({"id": eid}, {"$set": {"status": "ACTIVE", "updated_at": now}})
        await db.maintenance_records.update_many({"equipment_id": eid, "type": "MAINTENANCE", "status": "OPEN"},
                                                 {"$set": {"status": "CLOSED", "closed_at": now}})
    elif a == "DAMAGED":
        upd = await db.equipment.find_one_and_update(
            {"id": eid, "available_quantity": {"$gte": body.quantity}},
            {"$inc": {"available_quantity": -body.quantity, "damaged_quantity": body.quantity}, "$set": {"updated_at": now}})
        if not upd:
            err(409, "Not enough available units to mark as damaged.")
        for _ in range(body.quantity):
            await db.equipment_units.find_one_and_update({"equipment_id": eid, "status": "AVAILABLE"}, {"$set": {"status": "DAMAGED"}})
        await db.maintenance_records.insert_one({"id": svc.new_id(), "equipment_id": eid, "equipment_name": e["name"],
                                                 "type": "DAMAGE", "notes": body.notes, "status": "OPEN",
                                                 "created_at": now, "quantity": body.quantity})
    elif a == "REPAIRED":
        upd = await db.equipment.find_one_and_update(
            {"id": eid, "damaged_quantity": {"$gte": body.quantity}},
            {"$inc": {"available_quantity": body.quantity, "damaged_quantity": -body.quantity}, "$set": {"updated_at": now}})
        if not upd:
            err(409, "Not that many damaged units.")
        for _ in range(body.quantity):
            await db.equipment_units.find_one_and_update({"equipment_id": eid, "status": "DAMAGED"}, {"$set": {"status": "AVAILABLE"}})
    else:
        err(400, "Unknown action.")
    await audit(user, f"EQUIPMENT_{a}", "equipment", eid, f"{e['name']}: {a} x{body.quantity} {body.notes}".strip())
    return svc.present_equipment(await db.equipment.find_one({"id": eid}, P))


# ---------------------------------------------------------------- fines (staff/admin)
class FineActionIn(BaseModel):
    note: str = Field(default="", max_length=300)


@router.post("/fines/{fid}/pay")
async def pay_fine(fid: str, body: FineActionIn, user: dict = Depends(staff_or_admin)):
    return await _fine_transition(fid, "PAID", user, body.note)


async def _fine_transition(fid: str, to: str, user: dict, note: str):
    fine = await db.fines.find_one({"id": fid}, P)
    if not fine:
        err(404, "Fine not found.")
    if to not in svc.FINE_TRANSITIONS.get(fine["status"], set()):
        err(409, f"A {fine['status'].lower()} fine cannot be marked {to.lower()}.")
    now = iso(now_utc())
    await db.fines.update_one({"id": fid, "status": fine["status"]},
                              {"$set": {"status": to, "resolved_by": user["name"], "resolution_note": note,
                                        "resolved_at": now, "updated_at": now}})
    verb = {"PAID": "paid", "WAIVED": "waived"}[to]
    await notify(fine["student_id"], f"FINE_{to}", f"Fine {verb}", f"Your ₹{fine['amount']} fine ({fine['reason']}) was marked {verb}.", fid)
    await audit(user, f"FINE_{to}", "fine", fid, f"₹{fine['amount']} {note}".strip())
    if to == "PAID":
        await event("fine_paid", fine["student_id"], fine_id=fid, amount=fine["amount"])
    return await db.fines.find_one({"id": fid}, P)


def csv_response(name: str, header: list[str], rows: list[list]) -> Response:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return Response(content=buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}-{local_today()}.csv"'})


@router.get("/reports/no-dues.csv")
async def no_dues(user: dict = Depends(staff_or_admin)):
    rows = []
    for s in await db.users.find({"role": "STUDENT"}, {"_id": 0, "password_hash": 0}).sort("student_id", 1).to_list(5000):
        o = await svc.outstanding_fines(s["id"])
        active = await db.loans.count_documents({"student_id": s["id"], "status": {"$in": ["ACTIVE", "OVERDUE"]}})
        rows.append([s.get("student_id"), s["name"], s.get("department"), o, active,
                     "CLEARED" if o == 0 and active == 0 else "DUES PENDING"])
    await audit(user, "REPORT_EXPORTED", "report", None, "no-dues")
    return csv_response("no-dues", ["Student ID", "Name", "Department", "Outstanding Fine", "Active Loans", "Status"], rows)
