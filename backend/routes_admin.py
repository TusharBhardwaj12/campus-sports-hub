"""Admin routes: dashboard, analytics, inventory CRUD, users, bookings, fines, rules,
reports, audit logs, global search. Every mutating action is audit-logged."""
from datetime import timedelta

from fastapi import APIRouter, Depends, File, Query, UploadFile
from pydantic import BaseModel, Field

from core import (CAMPUS_TZ, P, admin_only, audit, db, err, hash_password, iso, local_today, new_id, now_utc, parse,
                  slot_bounds, staff_or_admin)
import services as svc
from routes_staff import _fine_transition, FineActionIn, csv_response, store_image
from routes_student import CATEGORIES, rx

router = APIRouter(prefix="/api")
STAFF_PERMISSIONS = ["issue", "return", "inventory_status", "manual_override", "fines_collect", "reports"]


# ---------------------------------------------------------------- dashboard & analytics
@router.get("/admin/dashboard")
async def dashboard(user: dict = Depends(admin_only)):
    await svc.sweep()
    eq = await db.equipment.find({"status": {"$ne": "RETIRED"}}, P).to_list(500)
    today = local_today()
    start = iso(slot_bounds(today, "00:00-23:59")[0])
    fines = await db.fines.find({"status": {"$in": ["PENDING", "DISPUTED"]}}, P).to_list(5000)
    issued_units = sum(l["quantity"] for l in await db.loans.find({"status": {"$in": ["ACTIVE", "OVERDUE"]}}, P).to_list(2000))
    week_ago = iso(now_utc() - timedelta(days=7))
    return {
        "total_equipment": sum(e["quantity"] for e in eq),
        "available": sum(e["available_quantity"] for e in eq),
        "issued": issued_units,
        "overdue": await db.loans.count_documents({"status": "OVERDUE"}),
        "damaged": sum(e.get("damaged_quantity", 0) for e in eq),
        "todays_bookings": await db.facility_bookings.count_documents({"date": today, "status": {"$nin": ["CANCELLED"]}}),
        "active_students": len(await db.loans.distinct("student_id", {"issued_at": {"$gte": week_ago}})),
        "outstanding_fines": sum(f["amount"] for f in fines),
        "pending_approvals": await db.facility_bookings.count_documents({"status": "PENDING"}),
        "issued_today": await db.loans.count_documents({"issued_at": {"$gte": start}}),
    }


@router.get("/admin/analytics")
async def analytics(days: int = Query(7, ge=3, le=30), user: dict = Depends(admin_only)):
    now = now_utc()
    eq = await db.equipment.find({"status": {"$ne": "RETIRED"}}, P).to_list(500)
    utilization = []
    for e in eq:
        out = e["quantity"] - e["available_quantity"] - e.get("damaged_quantity", 0)
        utilization.append({"label": e["name"], "value": round(100 * max(0, out) / e["quantity"]) if e["quantity"] else 0})
    utilization.sort(key=lambda x: -x["value"])
    most = await db.loans.aggregate([{"$group": {"_id": "$equipment_name", "n": {"$sum": "$quantity"}}},
                                     {"$sort": {"n": -1}}, {"$limit": 6}]).to_list(6)
    trend, overdue_trend, fine_trend = [], [], []
    for i in range(days - 1, -1, -1):
        d = (now - timedelta(days=i)).astimezone(CAMPUS_TZ).date().isoformat()
        s, _ = slot_bounds(d, "00:00-23:59")
        a, b = iso(s), iso(s + timedelta(days=1))
        label = d[5:]
        trend.append({"label": label,
                      "issued": await db.loans.count_documents({"issued_at": {"$gte": a, "$lt": b}}),
                      "returned": await db.loans.count_documents({"returned_at": {"$gte": a, "$lt": b}})})
        overdue_trend.append({"label": label, "value": await db.loans.count_documents(
            {"due_at": {"$gte": a, "$lt": b}, "$or": [{"status": "OVERDUE"}, {"late_minutes": {"$gt": 0}}]})})
        paid = await db.fines.find({"status": "PAID", "resolved_at": {"$gte": a, "$lt": b}}, P).to_list(1000)
        fine_trend.append({"label": label, "value": sum(f["amount"] for f in paid)})
    facs = await db.facilities.find({}, P).to_list(50)
    fac_util = []
    since = (now - timedelta(days=days)).astimezone(CAMPUS_TZ).date().isoformat()
    for f in facs:
        booked = await db.facility_bookings.count_documents({"facility_id": f["id"], "date": {"$gte": since},
                                                            "status": {"$in": ["CONFIRMED", "COMPLETED", "ACTIVE"]}})
        cap = (f["close_hour"] - f["open_hour"]) * days
        fac_util.append({"label": f["name"], "value": round(100 * booked / cap) if cap else 0})
    return {"equipment_utilization": utilization[:8], "most_borrowed": [{"label": m["_id"], "value": m["n"]} for m in most],
            "daily_trend": trend, "overdue_trend": overdue_trend, "fine_collection": fine_trend,
            "facility_utilization": fac_util}


# ---------------------------------------------------------------- inventory
class EquipmentIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    category: str
    description: str = Field(default="", max_length=600)
    quantity: int = Field(ge=1, le=500)
    location: str = Field(min_length=2, max_length=80)
    condition: str = Field(default="Good", max_length=30)
    fine_rate: int | None = Field(default=None, ge=0, le=1000)
    borrow_duration_hours: int | None = Field(default=None, ge=1, le=24)
    usage_instructions: str = Field(default="", max_length=600)
    image: str | None = None


class EquipmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    category: str | None = None
    description: str | None = Field(default=None, max_length=600)
    location: str | None = Field(default=None, min_length=2, max_length=80)
    condition: str | None = Field(default=None, max_length=30)
    fine_rate: int | None = Field(default=None, ge=0, le=1000)
    borrow_duration_hours: int | None = Field(default=None, ge=1, le=24)
    usage_instructions: str | None = Field(default=None, max_length=600)
    image: str | None = None


async def add_units(eid: str, prefix: str, start: int, n: int):
    if n > 0:
        await db.equipment_units.insert_many([{"id": new_id(), "equipment_id": eid, "unit_code": f"{prefix}-{start + i:03d}",
                                               "status": "AVAILABLE", "created_at": iso(now_utc())} for i in range(n)])


@router.post("/equipment")
async def create_equipment(body: EquipmentIn, user: dict = Depends(admin_only)):
    if body.category not in CATEGORIES:
        err(400, "Please choose a valid category.")
    now = iso(now_utc())
    e = {**body.model_dump(), "id": new_id(), "available_quantity": body.quantity, "damaged_quantity": 0,
         "status": "ACTIVE", "created_at": now, "updated_at": now}
    e["image"] = e["image"] or (await db.category_images.find_one({"category": body.category}, P) or {}).get("url")
    await db.equipment.insert_one(e)
    await add_units(e["id"], body.name[:3].upper(), 1, body.quantity)
    await audit(user, "EQUIPMENT_CREATED", "equipment", e["id"], f"{body.name} x{body.quantity}")
    e.pop("_id", None)
    return svc.present_equipment(e)


@router.put("/equipment/{eid}")
async def update_equipment(eid: str, body: EquipmentUpdate, user: dict = Depends(admin_only)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if "category" in data and data["category"] not in CATEGORIES:
        err(400, "Please choose a valid category.")
    data["updated_at"] = iso(now_utc())
    r = await db.equipment.update_one({"id": eid}, {"$set": data})
    if not r.matched_count:
        err(404, "Equipment not found.")
    await audit(user, "EQUIPMENT_UPDATED", "equipment", eid, ", ".join(k for k in data if k != "updated_at"))
    return svc.present_equipment(await db.equipment.find_one({"id": eid}, P))


@router.delete("/equipment/{eid}")
async def delete_equipment(eid: str, user: dict = Depends(admin_only)):
    e = await db.equipment.find_one({"id": eid}, P)
    if not e:
        err(404, "Equipment not found.")
    if await db.loans.count_documents({"equipment_id": eid, "status": {"$in": ["ACTIVE", "OVERDUE"]}}) or \
            await db.reservations.count_documents({"equipment_id": eid, "status": "CONFIRMED"}):
        err(409, "Equipment has active loans or reservations and cannot be deleted.")
    await db.equipment.update_one({"id": eid}, {"$set": {"status": "RETIRED", "updated_at": iso(now_utc())}})
    await audit(user, "EQUIPMENT_DELETED", "equipment", eid, e["name"])
    return {"ok": True}


class AdjustIn(BaseModel):
    delta: int = Field(ge=-500, le=500)


@router.post("/equipment/{eid}/adjust")
async def adjust_quantity(eid: str, body: AdjustIn, user: dict = Depends(admin_only)):
    e = await db.equipment.find_one({"id": eid}, P)
    if not e:
        err(404, "Equipment not found.")
    if body.delta == 0:
        err(400, "Quantity change cannot be zero.")
    if body.delta < 0:
        n = -body.delta
        upd = await db.equipment.find_one_and_update({"id": eid, "available_quantity": {"$gte": n}},
                                                     {"$inc": {"available_quantity": -n, "quantity": -n}})
        if not upd:
            err(409, "Only available (not issued/reserved) units can be removed.")
        for _ in range(n):
            await db.equipment_units.find_one_and_update({"equipment_id": eid, "status": "AVAILABLE"}, {"$set": {"status": "RETIRED"}})
    else:
        count = await db.equipment_units.count_documents({"equipment_id": eid})
        await db.equipment.update_one({"id": eid}, {"$inc": {"available_quantity": body.delta, "quantity": body.delta}})
        await add_units(eid, e["name"][:3].upper(), count + 1, body.delta)
    await db.equipment.update_one({"id": eid}, {"$set": {"updated_at": iso(now_utc())}})
    await audit(user, "EQUIPMENT_QUANTITY_CHANGED", "equipment", eid, f"{e['name']} {body.delta:+d}")
    return svc.present_equipment(await db.equipment.find_one({"id": eid}, P))


@router.post("/equipment/{eid}/image")
async def upload_equipment_image(eid: str, file: UploadFile = File(...), user: dict = Depends(admin_only)):
    if not await db.equipment.find_one({"id": eid}, {"_id": 0, "id": 1}):
        err(404, "Equipment not found.")
    path = await store_image(file, user, "equipment")
    await db.equipment.update_one({"id": eid}, {"$set": {"image": f"/api/files/{path}", "updated_at": iso(now_utc())}})
    await audit(user, "EQUIPMENT_UPDATED", "equipment", eid, "image uploaded")
    return svc.present_equipment(await db.equipment.find_one({"id": eid}, P))


# ---------------------------------------------------------------- users
@router.get("/admin/students")
async def students(q: str = "", page: int = Query(1, ge=1), limit: int = Query(30, ge=1, le=100),
                   user: dict = Depends(admin_only)):
    f: dict = {"role": "STUDENT"}
    if q:
        f["$or"] = [{"name": rx(q)}, {"student_id": rx(q)}, {"email": rx(q)}, {"department": rx(q)}]
    total = await db.users.count_documents(f)
    items = await db.users.find(f, {"_id": 0, "password_hash": 0}).sort("student_id", 1).skip((page - 1) * limit).limit(limit).to_list(limit)
    for s in items:
        s["outstanding_fine"] = await svc.outstanding_fines(s["id"])
        s["active_loans"] = await db.loans.count_documents({"student_id": s["id"], "status": {"$in": ["ACTIVE", "OVERDUE"]}})
    return {"items": items, "total": total, "page": page}


@router.get("/admin/students/{uid}")
async def student_detail(uid: str, user: dict = Depends(admin_only)):
    s = await db.users.find_one({"id": uid, "role": "STUDENT"}, {"_id": 0, "password_hash": 0})
    if not s:
        err(404, "Student not found.")
    return {"student": s, "loans": await db.loans.find({"student_id": uid}, P).sort("issued_at", -1).to_list(100),
            "fines": await db.fines.find({"student_id": uid}, P).sort("created_at", -1).to_list(100),
            "bookings": await db.facility_bookings.find({"student_id": uid}, P).sort("start", -1).to_list(50),
            "outstanding_fine": await svc.outstanding_fines(uid)}


class BlockIn(BaseModel):
    blocked: bool


@router.post("/admin/users/{uid}/status")
async def set_user_status(uid: str, body: BlockIn, user: dict = Depends(admin_only)):
    if uid == user["id"]:
        err(400, "You cannot block your own account.")
    st = "BLOCKED" if body.blocked else "ACTIVE"
    r = await db.users.update_one({"id": uid, "role": {"$ne": "ADMIN"}}, {"$set": {"status": st}})
    if not r.matched_count:
        err(404, "User not found.")
    await audit(user, "USER_" + st, "user", uid, st.lower())
    return {"ok": True, "status": st}


@router.get("/admin/staff")
async def list_staff(user: dict = Depends(admin_only)):
    return await db.users.find({"role": "STAFF"}, {"_id": 0, "password_hash": 0}).sort("name", 1).to_list(200)


class StaffIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8, max_length=128)
    phone: str = Field(default="", max_length=20)
    permissions: list[str] = Field(default_factory=lambda: list(STAFF_PERMISSIONS))


@router.post("/admin/staff")
async def add_staff(body: StaffIn, user: dict = Depends(admin_only)):
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        err(409, "An account with this email already exists.")
    doc = {"id": new_id(), "email": email, "password_hash": hash_password(body.password), "name": body.name,
           "role": "STAFF", "status": "ACTIVE", "phone": body.phone, "staff_id": f"STF{new_id()[:4].upper()}",
           "department": "Sports Office", "permissions": [p for p in body.permissions if p in STAFF_PERMISSIONS],
           "auth_provider": "password", "created_at": iso(now_utc())}
    await db.users.insert_one(doc)
    await audit(user, "STAFF_ADDED", "user", doc["id"], email)
    return await db.users.find_one({"id": doc["id"]}, {"_id": 0, "password_hash": 0})


class StaffUpdate(BaseModel):
    active: bool | None = None
    permissions: list[str] | None = None


@router.patch("/admin/staff/{uid}")
async def update_staff(uid: str, body: StaffUpdate, user: dict = Depends(admin_only)):
    data = {}
    if body.active is not None:
        data["status"] = "ACTIVE" if body.active else "BLOCKED"
    if body.permissions is not None:
        data["permissions"] = [p for p in body.permissions if p in STAFF_PERMISSIONS]
    r = await db.users.update_one({"id": uid, "role": "STAFF"}, {"$set": data})
    if not r.matched_count:
        err(404, "Staff not found.")
    await audit(user, "STAFF_UPDATED", "user", uid, str(data))
    return await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})


@router.delete("/admin/staff/{uid}")
async def remove_staff(uid: str, user: dict = Depends(admin_only)):
    r = await db.users.delete_one({"id": uid, "role": "STAFF"})
    if not r.deleted_count:
        err(404, "Staff not found.")
    await audit(user, "STAFF_REMOVED", "user", uid, "removed")
    return {"ok": True}


# ---------------------------------------------------------------- bookings & facilities
@router.get("/admin/bookings")
async def all_bookings(status: str = "", q: str = "", date: str = "", user: dict = Depends(admin_only)):
    await svc.sweep()
    f: dict = {}
    if status:
        f["status"] = {"$in": status.upper().split(",")}
    if date:
        f["date"] = date
    if q:
        f["$or"] = [{"facility_name": rx(q)}, {"student_name": rx(q)}, {"student_code": rx(q)}, {"code": rx(q)}]
    return [svc.booking_view(b) for b in await db.facility_bookings.find(f, P).sort("start", -1).to_list(300)]


class ReasonIn(BaseModel):
    reason: str = Field(default="", max_length=300)


@router.post("/admin/bookings/{bid}/{action}")
async def booking_action(bid: str, action: str, body: ReasonIn, user: dict = Depends(admin_only)):
    b = await db.facility_bookings.find_one({"id": bid}, P)
    if not b:
        err(404, "Booking not found.")
    if action == "cancel" or action == "reject":
        if action == "reject" and b["status"] != "PENDING":
            err(409, "Only pending bookings can be rejected.")
        return await svc.cancel_booking(b, user, body.reason or ("Rejected by admin" if action == "reject" else "Cancelled by admin"))
    if action == "approve":
        r = await db.facility_bookings.find_one_and_update({"id": bid, "status": "PENDING"},
                                                           {"$set": {"status": "CONFIRMED", "updated_at": iso(now_utc())}})
        if not r:
            err(409, "Only pending bookings can be approved.")
        await svc.notify(b["student_id"], "FACILITY_BOOKING_CONFIRMED", "Facility booking confirmed",
                         f"{b['facility_name']} on {b['date']}, {b['slot']} was approved.", bid)
        await audit(user, "FACILITY_BOOKING_APPROVED", "facility_booking", bid, "approved")
        return await db.facility_bookings.find_one({"id": bid}, P)
    err(400, "Unknown action.")


class BlockSlotIn(BaseModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    slot: str = Field(pattern=r"^\d{2}:\d{2}-\d{2}:\d{2}$")
    reason: str = Field(default="Blocked by admin", max_length=120)


@router.post("/admin/facilities/{fid}/block")
async def block_slot(fid: str, body: BlockSlotIn, user: dict = Depends(admin_only)):
    if await db.facility_bookings.find_one({"active_key": f"{fid}|{body.date}|{body.slot}"}):
        err(409, "This slot already has a booking. Cancel it first.")
    await db.facility_slots.update_one({"facility_id": fid, "date": body.date, "slot": body.slot},
                                       {"$set": {"id": new_id(), "reason": body.reason, "created_by": user["id"]}}, upsert=True)
    await audit(user, "FACILITY_SLOT_BLOCKED", "facility", fid, f"{body.date} {body.slot} {body.reason}")
    return {"ok": True}


@router.delete("/admin/facilities/{fid}/block")
async def unblock_slot(fid: str, date: str, slot: str, user: dict = Depends(admin_only)):
    await db.facility_slots.delete_one({"facility_id": fid, "date": date, "slot": slot})
    await audit(user, "FACILITY_SLOT_UNBLOCKED", "facility", fid, f"{date} {slot}")
    return {"ok": True}


class FacilityUpdate(BaseModel):
    open_hour: int | None = Field(default=None, ge=0, le=23)
    close_hour: int | None = Field(default=None, ge=1, le=24)
    status: str | None = Field(default=None, pattern="^(ACTIVE|MAINTENANCE)$")
    requires_approval: bool | None = None


@router.patch("/admin/facilities/{fid}")
async def update_facility(fid: str, body: FacilityUpdate, user: dict = Depends(admin_only)):
    f = await db.facilities.find_one({"id": fid}, P)
    if not f:
        err(404, "Facility not found.")
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if data.get("open_hour", f["open_hour"]) >= data.get("close_hour", f["close_hour"]):
        err(400, "Opening hour must be before closing hour.")
    await db.facilities.update_one({"id": fid}, {"$set": data})
    await audit(user, "FACILITY_UPDATED", "facility", fid, str(data))
    return await db.facilities.find_one({"id": fid}, P)


# ---------------------------------------------------------------- fines & rules
@router.post("/fines/{fid}/waive")
async def waive_fine(fid: str, body: FineActionIn, user: dict = Depends(admin_only)):
    return await _fine_transition(fid, "WAIVED", user, body.note)


class RulesIn(BaseModel):
    grace_minutes: int = Field(ge=0, le=240)
    late_fine_per_hour: int = Field(ge=0, le=1000)
    minor_damage_fine: int = Field(ge=0, le=5000)
    damage_fine: int = Field(ge=0, le=10000)
    lost_fine: int = Field(ge=0, le=50000)
    default_borrow_hours: int = Field(ge=1, le=24)
    cancel_cutoff_minutes: int = Field(ge=0, le=1440)
    block_threshold: int = Field(ge=0, le=100000)
    borrow_now_window_minutes: int = Field(ge=5, le=240)


@router.get("/admin/fine-rules")
async def get_fine_rules(user: dict = Depends(staff_or_admin)):
    return await svc.get_rules()


@router.put("/admin/fine-rules")
async def put_fine_rules(body: RulesIn, user: dict = Depends(admin_only)):
    await db.fine_rules.update_one({"id": "default"}, {"$set": {**body.model_dump(), "updated_at": iso(now_utc()),
                                                                "updated_by": user["name"]}})
    await audit(user, "FINE_RULES_UPDATED", "fine_rules", "default", str(body.model_dump()))
    return await svc.get_rules()


# ---------------------------------------------------------------- audit, reports, search
@router.get("/admin/audit-logs")
async def audit_logs(q: str = "", page: int = Query(1, ge=1), limit: int = Query(50, ge=1, le=200),
                     user: dict = Depends(admin_only)):
    f = {"$or": [{"action": rx(q)}, {"user_name": rx(q)}, {"description": rx(q)}]} if q else {}
    return await db.audit_logs.find(f, P).sort("created_at", -1).skip((page - 1) * limit).limit(limit).to_list(limit)


def fmt(s: str | None) -> str:
    return parse(s).astimezone(CAMPUS_TZ).strftime("%Y-%m-%d %H:%M") if s else ""


@router.get("/admin/reports/{kind}.csv")
async def report(kind: str, user: dict = Depends(admin_only)):
    if kind == "equipment":
        rows = [[e["name"], e["category"], e["location"], e["quantity"], e["available_quantity"], e.get("damaged_quantity", 0),
                 svc.equipment_status(e), e.get("condition")] for e in await db.equipment.find({"status": {"$ne": "RETIRED"}}, P).to_list(1000)]
        header = ["Name", "Category", "Location", "Total", "Available", "Damaged", "Status", "Condition"]
    elif kind == "issue-return":
        rows = [[l["code"], l.get("student_code"), l["student_name"], l["equipment_name"], l["quantity"], fmt(l["issued_at"]),
                 fmt(l["due_at"]), fmt(l.get("returned_at")), l["status"], l.get("return_condition", ""), l.get("fine_total", 0),
                 "YES" if l.get("manual_override") else "NO"]
                for l in await db.loans.find({}, P).sort("issued_at", -1).to_list(5000)]
        header = ["Loan", "Student ID", "Student", "Equipment", "Qty", "Issued", "Due", "Returned", "Status", "Condition", "Fine", "Manual"]
    elif kind == "fines":
        rows = [[f["code"], f.get("student_code"), f["student_name"], f["equipment_name"], f["type"], f["amount"], f["status"],
                 f["reason"], fmt(f["created_at"])] for f in await db.fines.find({}, P).sort("created_at", -1).to_list(5000)]
        header = ["Fine", "Student ID", "Student", "Equipment", "Type", "Amount", "Status", "Reason", "Created"]
    elif kind == "student-history":
        rows = []
        for s in await db.users.find({"role": "STUDENT"}, {"_id": 0, "password_hash": 0}).sort("student_id", 1).to_list(5000):
            loans = await db.loans.find({"student_id": s["id"]}, P).to_list(1000)
            rows.append([s.get("student_id"), s["name"], s.get("department"), len(loans),
                         sum(1 for l in loans if l["status"] in ("ACTIVE", "OVERDUE")),
                         sum(1 for l in loans if l.get("late_minutes", 0) > 0), await svc.outstanding_fines(s["id"])])
        header = ["Student ID", "Name", "Department", "Total Loans", "Active", "Late Returns", "Outstanding Fine"]
    elif kind == "facility-bookings":
        rows = [[b["code"], b["facility_name"], b.get("student_code"), b["student_name"], b["date"], b["slot"], b["status"]]
                for b in await db.facility_bookings.find({}, P).sort("start", -1).to_list(5000)]
        header = ["Booking", "Facility", "Student ID", "Student", "Date", "Slot", "Status"]
    else:
        err(404, "Unknown report.")
    await audit(user, "REPORT_EXPORTED", "report", None, kind)
    return csv_response(kind, header, rows)


@router.get("/admin/search")
async def admin_search(q: str = Query(min_length=1), user: dict = Depends(admin_only)):
    r = rx(q)
    return {
        "students": await db.users.find({"role": "STUDENT", "$or": [{"name": r}, {"student_id": r}, {"email": r}]},
                                        {"_id": 0, "password_hash": 0}).to_list(10),
        "equipment": await db.equipment.find({"name": r, "status": {"$ne": "RETIRED"}}, P).to_list(10),
        "transactions": await db.loans.find({"$or": [{"code": r}, {"student_name": r}, {"equipment_name": r}]}, P).to_list(10),
        "fines": await db.fines.find({"$or": [{"code": r}, {"student_name": r}]}, P).to_list(10),
        "bookings": await db.facility_bookings.find({"$or": [{"code": r}, {"facility_name": r}, {"student_name": r}]}, P).to_list(10),
    }
