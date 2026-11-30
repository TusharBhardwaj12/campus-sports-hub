"""Routes shared by all roles + student features: profile, equipment catalogue,
reservations, tokens, loans, facilities, bookings, fines, notifications, search."""
import re

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from core import (P, PUBLIC_USER, audit, db, err, event, get_current_user, iso, local_today, now_utc, student_only)
import services as svc

router = APIRouter(prefix="/api")
CATEGORIES = ["Cricket", "Football", "Basketball", "Badminton", "Tennis", "Volleyball", "Other"]


def rx(q: str) -> dict:
    return {"$regex": re.escape(q.strip()), "$options": "i"}


def page_args(page: int, limit: int) -> tuple[int, int]:
    return (page - 1) * limit, limit


async def user_stats(uid: str) -> dict:
    return {
        "total_borrowed": await db.loans.count_documents({"student_id": uid}),
        "currently_borrowed": await db.loans.count_documents({"student_id": uid, "status": {"$in": ["ACTIVE", "OVERDUE"]}}),
        "total_bookings": await db.facility_bookings.count_documents({"student_id": uid}),
        "outstanding_fine": await svc.outstanding_fines(uid),
    }


# ---------------------------------------------------------------- profile
class ProfileIn(BaseModel):
    phone: str | None = Field(default=None, max_length=20)
    language: str | None = Field(default=None, max_length=10)
    notifications_enabled: bool | None = None


@router.get("/users/me")
async def get_me(user: dict = Depends(get_current_user)):
    out = dict(user)
    if user["role"] == "STUDENT":
        out["stats"] = await user_stats(user["id"])
    return out


@router.patch("/users/me")
async def update_me(body: ProfileIn, user: dict = Depends(get_current_user)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if data:
        await db.users.update_one({"id": user["id"]}, {"$set": data})
    return await db.users.find_one({"id": user["id"]}, PUBLIC_USER)


# ---------------------------------------------------------------- home
@router.get("/home")
async def home(user: dict = Depends(student_only)):
    await svc.sweep()
    uid = user["id"]
    eq = await db.equipment.find({}, P).sort("name", 1).to_list(200)
    loans = await db.loans.find({"student_id": uid, "status": {"$in": ["ACTIVE", "OVERDUE"]}}, P).sort("due_at", 1).to_list(20)
    tokens = await db.digital_tokens.find({"student_id": uid, "status": "ACTIVE"}, P).sort("valid_from", 1).to_list(20)
    bookings = await db.facility_bookings.find({"student_id": uid, "status": {"$in": ["PENDING", "CONFIRMED"]}},
                                               P).sort("start", 1).to_list(5)
    unread = await db.notifications.count_documents({"user_id": uid, "read": False})
    return {
        "user": user, "unread_notifications": unread, "server_time": iso(now_utc()),
        "availability": [svc.present_equipment(e) for e in eq if e["status"] != "RETIRED"][:12],
        "active_loans": loans, "active_tokens": [svc.present_token(t, include_qr=False) for t in tokens],
        "upcoming_bookings": [svc.booking_view(b) for b in bookings],
        "outstanding_fine": await svc.outstanding_fines(uid),
    }


# ---------------------------------------------------------------- equipment
@router.get("/equipment")
async def list_equipment(q: str = "", category: str = "", availability: str = "", location: str = "",
                         sort: str = "name", page: int = Query(1, ge=1), limit: int = Query(50, ge=1, le=100),
                         user: dict = Depends(get_current_user)):
    f: dict = {"status": {"$ne": "RETIRED"}}
    if q:
        f["$or"] = [{"name": rx(q)}, {"category": rx(q)}, {"description": rx(q)}]
    if category:
        f["category"] = category
    if location:
        f["location"] = location
    items = [svc.present_equipment(e) for e in await db.equipment.find(f, P).to_list(500)]
    if availability:
        items = [e for e in items if e["availability_status"] == availability.upper()]
    if sort == "availability":
        items.sort(key=lambda e: (-e["available_quantity"], e["name"]))
    else:
        items.sort(key=lambda e: e["name"])
    skip, lim = page_args(page, limit)
    return {"items": items[skip:skip + lim], "total": len(items), "page": page}


@router.get("/equipment/meta")
async def equipment_meta(user: dict = Depends(get_current_user)):
    return {"categories": CATEGORIES, "locations": sorted(await db.equipment.distinct("location", {"status": {"$ne": "RETIRED"}})),
            "statuses": ["AVAILABLE", "LOW STOCK", "UNAVAILABLE", "MAINTENANCE"]}


@router.get("/equipment/availability")
async def availability(user: dict = Depends(get_current_user)):
    eq = await db.equipment.find({"status": {"$ne": "RETIRED"}}, P).to_list(500)
    return [{"id": e["id"], "name": e["name"], "category": e["category"], "available": e["available_quantity"],
             "total": e["quantity"], "status": svc.equipment_status(e)} for e in eq]


@router.get("/equipment/{eid}")
async def get_equipment(eid: str, user: dict = Depends(get_current_user)):
    e = await db.equipment.find_one({"id": eid}, P)
    if not e:
        err(404, "Equipment not found.")
    rules = await svc.get_rules()
    await event("equipment_viewed", user["id"], equipment_id=eid)
    e = svc.present_equipment(e)
    e["fine_rules"] = {"late_fine_per_hour": e.get("fine_rate") or rules["late_fine_per_hour"],
                       "grace_minutes": rules["grace_minutes"], "minor_damage_fine": rules["minor_damage_fine"],
                       "damage_fine": rules["damage_fine"], "lost_fine": rules["lost_fine"]}
    e["borrow_duration_hours"] = e.get("borrow_duration_hours") or rules["default_borrow_hours"]
    e["max_quantity"] = rules["max_quantity_per_reservation"]
    if user["role"] != "STUDENT":
        e["units"] = await db.equipment_units.find({"equipment_id": eid}, P).sort("unit_code", 1).to_list(200)
    return e


@router.get("/equipment/{eid}/slots")
async def equipment_slots(eid: str, date: str = "", user: dict = Depends(get_current_user)):
    e = await db.equipment.find_one({"id": eid}, P)
    if not e:
        err(404, "Equipment not found.")
    return {"date": date or local_today(), "slots": await svc.free_slots(e, date or local_today()),
            "available_quantity": e["available_quantity"]}


# ---------------------------------------------------------------- reservations & tokens
class ReservationIn(BaseModel):
    equipment_id: str
    quantity: int = Field(ge=1, le=10)
    date: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    slot: str | None = None
    borrow_now: bool = False


@router.post("/reservations")
async def create_reservation(body: ReservationIn, user: dict = Depends(student_only)):
    await svc.sweep()
    return await svc.create_reservation(user, body.equipment_id, body.quantity, body.date or local_today(),
                                        body.slot, body.borrow_now)


@router.get("/reservations")
async def list_reservations(status: str = "", user: dict = Depends(get_current_user)):
    await svc.sweep()
    f: dict = {} if user["role"] != "STUDENT" else {"student_id": user["id"]}
    if status:
        f["status"] = {"$in": status.split(",")}
    return await db.reservations.find(f, P).sort("created_at", -1).to_list(200)


async def own_reservation(rid: str, user: dict) -> dict:
    r = await db.reservations.find_one({"$or": [{"id": rid}, {"code": rid.upper()}]}, P)
    if not r or (user["role"] == "STUDENT" and r["student_id"] != user["id"]):
        err(404, "Reservation not found.")
    return r


@router.get("/reservations/{rid}")
async def get_reservation(rid: str, user: dict = Depends(get_current_user)):
    r = await own_reservation(rid, user)
    t = await db.digital_tokens.find_one({"reservation_id": r["id"]}, P, sort=[("created_at", -1)])
    return {"reservation": r, "token": svc.present_token(t, include_qr=user["role"] == "STUDENT") if t else None}


@router.post("/reservations/{rid}/cancel")
async def cancel_reservation(rid: str, user: dict = Depends(get_current_user)):
    r = await own_reservation(rid, user)
    if r["status"] != "CONFIRMED":
        err(409, "Only confirmed reservations can be cancelled.")
    await svc.release_reservation(r, "CANCELLED", user, "Cancelled by " + user["role"].lower() + ".")
    return {"ok": True}


class TokenIn(BaseModel):
    reservation_id: str


@router.post("/tokens")
async def get_or_create_token(body: TokenIn, user: dict = Depends(student_only)):
    await svc.sweep()
    r = await own_reservation(body.reservation_id, user)
    t = await db.digital_tokens.find_one({"reservation_id": r["id"]}, P, sort=[("created_at", -1)])
    if not t:
        err(404, "Token not found.")
    return svc.present_token(t)


@router.get("/tokens/{tid}")
async def get_token(tid: str, user: dict = Depends(student_only)):
    await svc.sweep()
    t = await db.digital_tokens.find_one({"id": tid, "student_id": user["id"]}, P)
    if not t:
        err(404, "Token not found.")
    out = svc.present_token(t)
    out["loan"] = await db.loans.find_one({"token_id": tid}, P)
    out["server_time"] = iso(now_utc())
    return out


@router.post("/tokens/{tid}/refresh")
async def refresh(tid: str, user: dict = Depends(student_only)):
    await svc.sweep()
    t = await db.digital_tokens.find_one({"id": tid, "student_id": user["id"]}, P)
    if not t:
        err(404, "Token not found.")
    out = svc.present_token(await svc.refresh_token(t))
    out["loan"] = await db.loans.find_one({"token_id": tid}, P)
    out["server_time"] = iso(now_utc())
    return out


# ---------------------------------------------------------------- loans
@router.get("/loans")
async def list_loans(scope: str = "all", status: str = "", equipment: str = "", date_from: str = "",
                     q: str = "", user: dict = Depends(get_current_user)):
    await svc.sweep()
    f: dict = {} if user["role"] != "STUDENT" else {"student_id": user["id"]}
    if scope == "active":
        f["status"] = {"$in": ["ACTIVE", "OVERDUE"]}
    elif scope == "history":
        f["status"] = "RETURNED"
    if status:
        f["status"] = {"$in": status.upper().split(",")}
    if equipment:
        f["equipment_name"] = rx(equipment)
    if date_from:
        f["issued_at"] = {"$gte": date_from}
    if q and user["role"] != "STUDENT":
        f["$or"] = [{"student_name": rx(q)}, {"student_code": rx(q)}, {"equipment_name": rx(q)}, {"code": rx(q)}]
    loans = await db.loans.find(f, P).sort("issued_at", -1).to_list(300)
    return {"items": loans, "server_time": iso(now_utc())}


@router.get("/loans/{lid}")
async def get_loan(lid: str, user: dict = Depends(get_current_user)):
    loan = await db.loans.find_one({"id": lid}, P)
    if not loan or (user["role"] == "STUDENT" and loan["student_id"] != user["id"]):
        err(404, "Loan not found.")
    loan["fines"] = await db.fines.find({"loan_id": lid}, P).to_list(10)
    loan["return"] = await db.returns.find_one({"loan_id": lid}, P)
    return loan


# ---------------------------------------------------------------- facilities
@router.get("/facilities")
async def list_facilities(user: dict = Depends(get_current_user)):
    return await db.facilities.find({}, P).sort("name", 1).to_list(50)


@router.get("/facilities/{fid}")
async def get_facility(fid: str, user: dict = Depends(get_current_user)):
    f = await db.facilities.find_one({"id": fid}, P)
    if not f:
        err(404, "Facility not found.")
    return f


@router.get("/facilities/{fid}/slots")
async def get_facility_slots(fid: str, date: str = "", user: dict = Depends(get_current_user)):
    await svc.sweep()
    f = await db.facilities.find_one({"id": fid}, P)
    if not f:
        err(404, "Facility not found.")
    return {"date": date or local_today(), "slots": await svc.facility_slots(f, date or local_today())}


class FacilityBookingIn(BaseModel):
    facility_id: str
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    slot: str = Field(pattern=r"^\d{2}:\d{2}-\d{2}:\d{2}$")


@router.post("/facility-bookings")
async def create_facility_booking(body: FacilityBookingIn, user: dict = Depends(student_only)):
    await svc.sweep()
    return await svc.book_facility(user, body.facility_id, body.date, body.slot)


@router.get("/facility-bookings")
async def my_facility_bookings(user: dict = Depends(get_current_user)):
    await svc.sweep()
    f = {"student_id": user["id"]} if user["role"] == "STUDENT" else {}
    return [svc.booking_view(b) for b in await db.facility_bookings.find(f, P).sort("start", -1).to_list(300)]


@router.post("/facility-bookings/{bid}/cancel")
async def cancel_facility_booking(bid: str, user: dict = Depends(get_current_user)):
    b = await db.facility_bookings.find_one({"id": bid}, P)
    if not b or (user["role"] == "STUDENT" and b["student_id"] != user["id"]):
        err(404, "Booking not found.")
    return await svc.cancel_booking(b, user)


@router.get("/bookings/me")
async def my_bookings(user: dict = Depends(student_only)):
    """Unified Upcoming / Active / Completed / Cancelled list across facility and equipment bookings."""
    await svc.sweep()
    now = now_utc()
    out = []
    for b in await db.facility_bookings.find({"student_id": user["id"]}, P).to_list(300):
        b = svc.booking_view(b)
        group = {"PENDING": "UPCOMING", "CONFIRMED": "UPCOMING", "ACTIVE": "ACTIVE", "COMPLETED": "COMPLETED"}.get(
            b["status"], "CANCELLED")
        out.append({"kind": "FACILITY", "id": b["id"], "code": b["code"], "title": b["facility_name"],
                    "subtitle": b["location"], "date": b["date"], "slot": b["slot"], "start": b["start"],
                    "end": b["end"], "status": b["status"], "group": group})
    for r in await db.reservations.find({"student_id": user["id"]}, P).to_list(300):
        start, end = svc.slot_bounds(r["date"], r["slot"])
        group = {"CONFIRMED": "ACTIVE" if start <= now else "UPCOMING", "ISSUED": "ACTIVE",
                 "COMPLETED": "COMPLETED"}.get(r["status"], "CANCELLED")
        out.append({"kind": "EQUIPMENT", "id": r["id"], "code": r["code"], "title": f"{r['equipment_name']} x{r['quantity']}",
                    "subtitle": r["category"], "date": r["date"], "slot": r["slot"], "start": iso(start), "end": iso(end),
                    "status": r["status"], "group": group})
    out.sort(key=lambda x: x["start"], reverse=True)
    return out


# ---------------------------------------------------------------- fines
@router.get("/fines")
async def list_fines(status: str = "", q: str = "", user: dict = Depends(get_current_user)):
    f: dict = {"student_id": user["id"]} if user["role"] == "STUDENT" else {}
    if status:
        f["status"] = {"$in": status.upper().split(",")}
    if q and user["role"] != "STUDENT":
        f["$or"] = [{"student_name": rx(q)}, {"student_code": rx(q)}, {"code": rx(q)}]
    return await db.fines.find(f, P).sort("created_at", -1).to_list(500)


@router.get("/fines/summary")
async def fines_summary(user: dict = Depends(student_only)):
    fines = await db.fines.find({"student_id": user["id"]}, P).sort("created_at", -1).to_list(500)
    def total(*st): return sum(x["amount"] for x in fines if x["status"] in st)
    outstanding = total("PENDING", "DISPUTED")
    return {"outstanding": outstanding, "pending": total("PENDING"), "disputed": total("DISPUTED"),
            "paid": total("PAID"), "waived": total("WAIVED"), "total": sum(x["amount"] for x in fines),
            "no_dues_status": "CLEARED" if outstanding == 0 else "DUES PENDING", "fines": fines}


class DisputeIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


@router.post("/fines/{fid}/dispute")
async def dispute(fid: str, body: DisputeIn, user: dict = Depends(student_only)):
    fine = await db.fines.find_one({"id": fid, "student_id": user["id"]}, P)
    if not fine:
        err(404, "Fine not found.")
    if fine["status"] != "PENDING":
        err(409, "Only pending fines can be disputed.")
    await db.fines.update_one({"id": fid}, {"$set": {"status": "DISPUTED", "dispute_reason": body.reason,
                                                     "updated_at": iso(now_utc())}})
    await audit(user, "FINE_DISPUTED", "fine", fid, body.reason)
    return {"ok": True}


# ---------------------------------------------------------------- notifications
@router.get("/notifications")
async def notifications(user: dict = Depends(get_current_user)):
    await svc.sweep()
    items = await db.notifications.find({"user_id": user["id"]}, P).sort("created_at", -1).to_list(100)
    return {"items": items, "unread": sum(1 for n in items if not n["read"])}


@router.post("/notifications/read-all")
async def read_all(user: dict = Depends(get_current_user)):
    await db.notifications.update_many({"user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


@router.post("/notifications/{nid}/read")
async def read_one(nid: str, user: dict = Depends(get_current_user)):
    await db.notifications.update_one({"id": nid, "user_id": user["id"]}, {"$set": {"read": True}})
    return {"ok": True}


# ---------------------------------------------------------------- search
@router.get("/search")
async def search(q: str = Query(min_length=1), user: dict = Depends(get_current_user)):
    r = rx(q)
    out = {
        "equipment": [svc.present_equipment(e) for e in await db.equipment.find(
            {"status": {"$ne": "RETIRED"}, "$or": [{"name": r}, {"category": r}]}, P).to_list(20)],
        "facilities": await db.facilities.find({"$or": [{"name": r}, {"type": r}]}, P).to_list(20),
    }
    bf = {"$or": [{"facility_name": r}, {"code": r}]}
    if user["role"] == "STUDENT":
        bf["student_id"] = user["id"]
    out["bookings"] = await db.facility_bookings.find(bf, P).to_list(20)
    return out

