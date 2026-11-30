"""Service layer: business rules (availability, reservations, tokens, issue/return,
fine engine, facility bookings, state transitions). Routes only call these."""
import math
from datetime import timedelta

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from core import (P, audit, db, err, event, get_rules, hour_slots, iso, local_today, new_id, notify,
                  now_utc, parse, short_code, sign_token, slot_bounds)
import secrets

EQUIPMENT_SLOTS = hour_slots(8, 20)

# Allowed state transitions (state machines from the spec)
TOKEN_TRANSITIONS = {"CREATED": {"ACTIVE", "CANCELLED", "EXPIRED"},
                     "ACTIVE": {"ISSUED", "CANCELLED", "EXPIRED"},
                     "ISSUED": {"RETURNED"}}
FINE_TRANSITIONS = {"PENDING": {"PAID", "WAIVED", "DISPUTED"}, "DISPUTED": {"PAID", "WAIVED", "PENDING"}}


# ---------------------------------------------------------------- equipment
def equipment_status(e: dict) -> str:
    if e.get("status") == "MAINTENANCE":
        return "MAINTENANCE"
    if e["available_quantity"] <= 0:
        return "UNAVAILABLE"
    if e["available_quantity"] <= max(1, math.floor(e["quantity"] * 0.3)):
        return "LOW STOCK"
    return "AVAILABLE"


def present_equipment(e: dict) -> dict:
    e["availability_status"] = equipment_status(e)
    return e


async def free_slots(equipment: dict, date: str) -> list[dict]:
    """Slots in the future for the date. A slot is unavailable when equipment cannot be borrowed."""
    now = now_utc()
    out = []
    can_borrow = equipment_status(equipment) not in ("UNAVAILABLE", "MAINTENANCE")
    for s in EQUIPMENT_SLOTS:
        start, end = slot_bounds(date, s)
        if end <= now:
            continue
        out.append({"slot": s, "available": can_borrow, "start": iso(start), "end": iso(end)})
    return out


async def outstanding_fines(student_id: str) -> int:
    agg = await db.fines.aggregate([
        {"$match": {"student_id": student_id, "status": {"$in": ["PENDING", "DISPUTED"]}}},
        {"$group": {"_id": None, "t": {"$sum": "$amount"}}}]).to_list(1)
    return int(agg[0]["t"]) if agg else 0


# ---------------------------------------------------------------- reservations + tokens
async def create_reservation(student: dict, equipment_id: str, quantity: int, date: str, slot: str | None,
                             borrow_now: bool) -> dict:
    rules = await get_rules()
    if quantity < 1 or quantity > rules["max_quantity_per_reservation"]:
        err(400, f"You can reserve between 1 and {rules['max_quantity_per_reservation']} items.")
    if await outstanding_fines(student["id"]) > rules["block_threshold"]:
        err(403, "Student has an unresolved fine. Please clear dues to borrow.")
    active = await db.reservations.count_documents({"student_id": student["id"], "status": {"$in": ["CONFIRMED", "ISSUED"]}})
    if active >= rules["max_active_reservations"]:
        err(400, f"You can only hold {rules['max_active_reservations']} active reservations/loans at a time.")
    eq = await db.equipment.find_one({"id": equipment_id}, P)
    if not eq or eq.get("status") == "RETIRED":
        err(404, "Equipment not found.")
    if eq.get("status") == "MAINTENANCE":
        err(409, "Equipment is under maintenance and cannot be borrowed.")

    now = now_utc()
    if borrow_now:
        date = local_today()
        current = [s for s in EQUIPMENT_SLOTS if slot_bounds(date, s)[0] <= now < slot_bounds(date, s)[1]]
        if not current:
            err(400, "Borrowing is only available between 8 AM and 8 PM.")
        slot = current[0]
        valid_from, valid_until = now, now + timedelta(minutes=rules["borrow_now_window_minutes"])
    else:
        if slot not in EQUIPMENT_SLOTS:
            err(400, "Please choose a valid time slot.")
        start, end = slot_bounds(date, slot)
        if end <= now:
            err(409, "Reservation slot is no longer available.")
        if start - now > timedelta(days=rules["max_advance_days"]):
            err(400, f"You can reserve up to {rules['max_advance_days']} days in advance.")
        valid_from, valid_until = start - timedelta(minutes=15), end

    # Atomic inventory hold: never oversell.
    held = await db.equipment.find_one_and_update(
        {"id": equipment_id, "status": "ACTIVE", "available_quantity": {"$gte": quantity}},
        {"$inc": {"available_quantity": -quantity}, "$set": {"updated_at": iso(now)}},
        return_document=ReturnDocument.AFTER)
    if not held:
        err(409, "Equipment is no longer available.")

    res_id = new_id()
    reservation = {
        "id": res_id, "code": short_code("RES"), "student_id": student["id"], "student_name": student["name"],
        "student_code": student.get("student_id"), "equipment_id": equipment_id, "equipment_name": eq["name"],
        "category": eq["category"], "quantity": quantity, "date": date, "slot": slot, "status": "CONFIRMED",
        "borrow_now": borrow_now, "active_key": f"{student['id']}|{equipment_id}|{date}|{slot}",
        "created_at": iso(now), "updated_at": iso(now),
    }
    try:
        await db.reservations.insert_one(reservation)
    except DuplicateKeyError:
        await db.equipment.update_one({"id": equipment_id}, {"$inc": {"available_quantity": quantity}})
        err(409, "You already have a reservation for this equipment in this slot.")

    # Hold individual units
    for _ in range(quantity):
        await db.equipment_units.find_one_and_update(
            {"equipment_id": equipment_id, "status": "AVAILABLE"},
            {"$set": {"status": "RESERVED", "reservation_id": res_id}})

    token = await issue_token(reservation, valid_from, valid_until)
    reservation.pop("_id", None)
    await notify(student["id"], "RESERVATION_CONFIRMED", "Reservation confirmed",
                 f"{eq['name']} x{quantity} reserved for {date} {slot}. Reservation {reservation['code']}.", res_id)
    await audit(student, "RESERVATION_CREATED", "reservation", res_id, f"{eq['name']} x{quantity} {date} {slot}")
    await event("reservation_created", student["id"], equipment_id=equipment_id, quantity=quantity, date=date, slot=slot)
    return {"reservation": reservation, "token": present_token(token)}


async def issue_token(reservation: dict, valid_from, valid_until) -> dict:
    secret = secrets.token_urlsafe(12).replace(".", "_")
    tid = new_id()
    token = {
        "id": tid, "secret": secret, "reservation_id": reservation["id"], "reservation_code": reservation["code"],
        "student_id": reservation["student_id"], "student_name": reservation["student_name"],
        "equipment_id": reservation["equipment_id"], "equipment_name": reservation["equipment_name"],
        "quantity": reservation["quantity"], "date": reservation["date"], "slot": reservation["slot"],
        "valid_from": iso(valid_from), "valid_until": iso(valid_until), "status": "ACTIVE",
        "created_at": iso(now_utc()), "updated_at": iso(now_utc()),
    }
    await db.digital_tokens.insert_one(token)
    token.pop("_id", None)
    await audit({"id": reservation["student_id"], "name": reservation["student_name"], "role": "STUDENT"},
                "TOKEN_GENERATED", "token", tid, f"Token for {reservation['code']}")
    await event("token_generated", reservation["student_id"], token_id=tid)
    return token


def present_token(t: dict, include_qr: bool = True) -> dict:
    out = {k: v for k, v in t.items() if k != "secret"}
    if t["status"] == "ACTIVE" and parse(t["valid_from"]) > now_utc():
        out["status"] = "CREATED"
    if include_qr and t["status"] in ("ACTIVE", "ISSUED"):
        out["qr_payload"] = sign_token(t["id"], t["secret"])
    return out


async def refresh_token(token: dict) -> dict:
    if token["status"] not in ("ACTIVE", "ISSUED"):
        err(409, token_error(token["status"]))
    secret = secrets.token_urlsafe(12).replace(".", "_")
    return await db.digital_tokens.find_one_and_update(
        {"id": token["id"]}, {"$set": {"secret": secret, "updated_at": iso(now_utc())}},
        projection=P, return_document=ReturnDocument.AFTER)


def token_error(status: str) -> str:
    return {"EXPIRED": "This token has expired.", "CANCELLED": "This token was cancelled.",
            "ISSUED": "This token has already been used.", "RETURNED": "This token has already been used."}.get(
        status, "This token is not valid.")


async def release_reservation(res: dict, new_status: str, actor: dict | None, reason: str):
    """Cancel/expire: atomic transition, return held stock and units."""
    updated = await db.reservations.find_one_and_update(
        {"id": res["id"], "status": "CONFIRMED"},
        {"$set": {"status": new_status, "updated_at": iso(now_utc())}, "$unset": {"active_key": ""}})
    if not updated:
        return False
    await db.equipment.update_one({"id": res["equipment_id"]}, {"$inc": {"available_quantity": res["quantity"]}})
    await db.equipment_units.update_many({"reservation_id": res["id"], "status": "RESERVED"},
                                         {"$set": {"status": "AVAILABLE"}, "$unset": {"reservation_id": ""}})
    await db.digital_tokens.update_many({"reservation_id": res["id"], "status": "ACTIVE"},
                                        {"$set": {"status": new_status, "updated_at": iso(now_utc())}})
    word = "cancelled" if new_status == "CANCELLED" else "expired"
    await notify(res["student_id"], f"RESERVATION_{new_status}", f"Reservation {word}",
                 f"Your reservation {res['code']} for {res['equipment_name']} was {word}. {reason}".strip(), res["id"])
    await audit(actor, f"RESERVATION_{new_status}", "reservation", res["id"], reason or word)
    await event("reservation_cancelled", res["student_id"], reservation_id=res["id"], status=new_status)
    return True


# ---------------------------------------------------------------- validation, issue, return
async def resolve_token(payload: str | None = None, token_id: str | None = None) -> dict:
    from core import verify_qr
    if payload is not None:
        parsed = verify_qr(payload)
        if not parsed:
            err(400, "Invalid QR code. This is not a Campus Sports Hub token.")
        token_id, secret = parsed
        token = await db.digital_tokens.find_one({"id": token_id}, P)
        if not token:
            err(404, "Token not found.")
        if token["secret"] != secret:
            err(400, "This QR code was refreshed. Ask the student to show the latest code.")
        return token
    token = await db.digital_tokens.find_one({"id": token_id}, P)
    if not token:
        err(404, "Token not found.")
    return token


async def validation_view(token: dict) -> dict:
    await sweep()
    token = await db.digital_tokens.find_one({"id": token["id"]}, P)
    res = await db.reservations.find_one({"id": token["reservation_id"]}, P)
    student = await db.users.find_one({"id": token["student_id"]}, {"_id": 0, "password_hash": 0})
    mode, problem = None, None
    now = now_utc()
    if not res or res["student_id"] != token["student_id"] or res["equipment_id"] != token["equipment_id"]:
        problem = "Token does not match the reservation."
    elif token["status"] == "ACTIVE":
        if parse(token["valid_from"]) > now:
            problem = "This token is not active yet. Reservation starts at " + res["slot"].split("-")[0] + "."
        elif res["status"] != "CONFIRMED":
            problem = "Reservation is no longer valid."
        elif student.get("status") != "ACTIVE":
            problem = "Student account is blocked."
        else:
            mode = "ISSUE"
    elif token["status"] == "ISSUED":
        mode = "RETURN"
    else:
        problem = token_error(token["status"])
    loan = await db.loans.find_one({"token_id": token["id"]}, P) if token["status"] in ("ISSUED", "RETURNED") else None
    await event("token_scanned", token["student_id"], token_id=token["id"], valid=problem is None)
    return {
        "valid": problem is None, "mode": mode, "message": problem,
        "token": present_token(token, include_qr=False), "reservation": res, "loan": loan,
        "student": {"name": student["name"], "student_id": student.get("student_id"),
                    "department": student.get("department"), "avatar": student.get("avatar")},
        "outstanding_fine": await outstanding_fines(token["student_id"]), "server_time": iso(now),
    }


async def issue_loan(token: dict, staff: dict, manual: bool = False) -> dict:
    view = await validation_view(token)
    if view["mode"] != "ISSUE":
        err(409, view["message"] or "This token has already been used.")
    now = now_utc()
    # Atomic token transition ACTIVE -> ISSUED prevents double issue
    t = await db.digital_tokens.find_one_and_update(
        {"id": token["id"], "status": "ACTIVE"}, {"$set": {"status": "ISSUED", "updated_at": iso(now)}})
    if not t:
        err(409, "This token has already been used.")
    res = view["reservation"]
    eq = await db.equipment.find_one({"id": res["equipment_id"]}, P)
    rules = await get_rules()
    hours = eq.get("borrow_duration_hours") or rules["default_borrow_hours"]
    loan = {
        "id": new_id(), "code": short_code("LN"), "token_id": token["id"], "reservation_id": res["id"],
        "reservation_code": res["code"], "student_id": res["student_id"], "student_name": res["student_name"],
        "student_code": res.get("student_code"), "equipment_id": res["equipment_id"],
        "equipment_name": res["equipment_name"], "category": res["category"], "quantity": res["quantity"],
        "issued_at": iso(now), "due_at": iso(now + timedelta(hours=hours)), "status": "ACTIVE",
        "issued_by": staff["id"], "issued_by_name": staff["name"], "manual_override": manual,
        "due_soon_notified": False, "overdue_notified": False, "created_at": iso(now), "updated_at": iso(now),
    }
    await db.loans.insert_one(loan)
    loan.pop("_id", None)
    await db.reservations.update_one({"id": res["id"]}, {"$set": {"status": "ISSUED", "updated_at": iso(now)},
                                                          "$unset": {"active_key": ""}})
    await db.equipment_units.update_many({"reservation_id": res["id"], "status": "RESERVED"},
                                         {"$set": {"status": "ISSUED", "loan_id": loan["id"]}})
    due_local = parse(loan["due_at"])
    await notify(res["student_id"], "EQUIPMENT_ISSUED", "Equipment issued",
                 f"{res['equipment_name']} x{res['quantity']} issued. Please return within {hours} hour(s).", loan["id"])
    await audit(staff, "MANUAL_OVERRIDE_ISSUE" if manual else "EQUIPMENT_ISSUED", "loan", loan["id"],
                f"Issued {res['equipment_name']} x{res['quantity']} to {res['student_name']}, due {iso(due_local)}")
    await event("equipment_issued", res["student_id"], loan_id=loan["id"], equipment_id=res["equipment_id"])
    return loan


def calculate_fine(rules: dict, eq: dict, due_at, returned_at, condition: str, quantity: int) -> list[dict]:
    fines = []
    late_min = (returned_at - due_at).total_seconds() / 60
    if late_min > rules["grace_minutes"]:
        hours = math.ceil(late_min / 60 - 1e-9)
        rate = eq.get("fine_rate") or rules["late_fine_per_hour"]
        fines.append({"type": "LATE", "amount": hours * rate,
                      "reason": f"Returned {late_min / 60:.1f}h late ({hours}h x ₹{rate})"})
    if condition == "MINOR_DAMAGE":
        fines.append({"type": "DAMAGE", "amount": rules["minor_damage_fine"] * quantity, "reason": "Minor damage"})
    elif condition == "DAMAGED":
        fines.append({"type": "DAMAGE", "amount": rules["damage_fine"] * quantity, "reason": "Equipment damaged"})
    elif condition == "LOST":
        fines.append({"type": "LOST", "amount": rules["lost_fine"] * quantity, "reason": "Equipment lost"})
    return fines


async def return_loan(loan: dict, staff: dict, condition: str, notes: str, photo_path: str | None,
                      manual: bool = False) -> dict:
    if condition not in ("GOOD", "MINOR_DAMAGE", "DAMAGED", "LOST"):
        err(400, "Please choose a return condition.")
    now = now_utc()
    updated = await db.loans.find_one_and_update(
        {"id": loan["id"], "status": {"$in": ["ACTIVE", "OVERDUE"]}},
        {"$set": {"status": "RETURNED", "returned_at": iso(now), "return_condition": condition,
                  "updated_at": iso(now)}}, projection=P, return_document=ReturnDocument.AFTER)
    if not updated:
        err(409, "This loan has already been returned.")
    rules = await get_rules()
    eq = await db.equipment.find_one({"id": loan["equipment_id"]}, P)
    fines = calculate_fine(rules, eq, parse(loan["due_at"]), now, condition, loan["quantity"])
    total = 0
    for f in fines:
        doc = {"id": new_id(), "code": short_code("FN"), "student_id": loan["student_id"],
               "student_name": loan["student_name"], "student_code": loan.get("student_code"),
               "loan_id": loan["id"], "equipment_name": loan["equipment_name"], "type": f["type"],
               "amount": f["amount"], "reason": f["reason"], "status": "PENDING",
               "created_at": iso(now), "updated_at": iso(now)}
        await db.fines.insert_one(doc)
        total += f["amount"]
        await notify(loan["student_id"], "FINE_GENERATED", "Fine generated",
                     f"₹{f['amount']} fine for {loan['equipment_name']}: {f['reason']}.", doc["id"])
        await audit(staff, "FINE_GENERATED", "fine", doc["id"], f"₹{f['amount']} {f['reason']}")
        await event("fine_generated", loan["student_id"], fine_id=doc["id"], amount=f["amount"], type=f["type"])
    late_minutes = max(0, int((now - parse(loan["due_at"])).total_seconds() / 60))
    ret = {"id": new_id(), "loan_id": loan["id"], "student_id": loan["student_id"], "equipment_id": loan["equipment_id"],
           "condition": condition, "notes": notes, "photo_path": photo_path, "late_minutes": late_minutes,
           "fine_total": total, "received_by": staff["id"], "received_by_name": staff["name"],
           "manual_override": manual, "created_at": iso(now)}
    await db.returns.insert_one(ret)
    await db.loans.update_one({"id": loan["id"]}, {"$set": {"fine_total": total, "late_minutes": late_minutes,
                                                             "return_notes": notes, "return_photo": photo_path}})
    q = loan["quantity"]
    unit_status = {"GOOD": "AVAILABLE", "MINOR_DAMAGE": "AVAILABLE", "DAMAGED": "DAMAGED", "LOST": "LOST"}[condition]
    await db.equipment_units.update_many({"loan_id": loan["id"]}, {"$set": {"status": unit_status},
                                                                   "$unset": {"loan_id": "", "reservation_id": ""}})
    if condition in ("GOOD", "MINOR_DAMAGE"):
        inc = {"available_quantity": q}
    elif condition == "DAMAGED":
        inc = {"damaged_quantity": q}
        await db.maintenance_records.insert_one({"id": new_id(), "equipment_id": loan["equipment_id"],
                                                 "equipment_name": loan["equipment_name"], "quantity": q,
                                                 "type": "DAMAGE", "notes": notes, "status": "OPEN",
                                                 "created_at": iso(now)})
        await event("equipment_damaged", loan["student_id"], equipment_id=loan["equipment_id"], quantity=q)
    else:
        inc = {"quantity": -q}
    await db.equipment.update_one({"id": loan["equipment_id"]}, {"$inc": inc, "$set": {"updated_at": iso(now)}})
    await db.digital_tokens.update_one({"id": loan["token_id"]}, {"$set": {"status": "RETURNED", "updated_at": iso(now)}})
    await db.reservations.update_one({"id": loan["reservation_id"]}, {"$set": {"status": "COMPLETED"}})
    msg = f"{loan['equipment_name']} returned ({condition.replace('_', ' ').title()})."
    msg += f" Fine: ₹{total}." if total else " No fine. Thank you!"
    await notify(loan["student_id"], "EQUIPMENT_RETURNED", "Equipment returned", msg, loan["id"])
    await audit(staff, "MANUAL_OVERRIDE_RETURN" if manual else "EQUIPMENT_RETURNED", "loan", loan["id"],
                f"{msg} Late {late_minutes} min.")
    await event("equipment_returned", loan["student_id"], loan_id=loan["id"], condition=condition,
                late_minutes=late_minutes)
    updated.update({"fine_total": total, "late_minutes": late_minutes})
    return {"loan": updated, "fines": fines, "fine_total": total}


# ---------------------------------------------------------------- facilities
async def facility_slots(fac: dict, date: str) -> list[dict]:
    now = now_utc()
    taken = {b["slot"]: b for b in await db.facility_bookings.find(
        {"facility_id": fac["id"], "date": date, "status": {"$in": ["PENDING", "CONFIRMED", "ACTIVE"]}}, P).to_list(100)}
    blocked = {b["slot"]: b for b in await db.facility_slots.find({"facility_id": fac["id"], "date": date}, P).to_list(100)}
    out = []
    for s in hour_slots(fac["open_hour"], fac["close_hour"]):
        start, end = slot_bounds(date, s)
        state = "AVAILABLE"
        if fac.get("status") == "MAINTENANCE":
            state = "MAINTENANCE"
        elif s in blocked:
            state = "BLOCKED"
        elif s in taken:
            state = "BOOKED"
        elif end <= now:
            state = "PAST"
        out.append({"slot": s, "state": state, "start": iso(start), "end": iso(end),
                    "reason": blocked.get(s, {}).get("reason")})
    return out


async def book_facility(student: dict, facility_id: str, date: str, slot: str) -> dict:
    rules = await get_rules()
    fac = await db.facilities.find_one({"id": facility_id}, P)
    if not fac:
        err(404, "Facility not found.")
    slots = {s["slot"]: s for s in await facility_slots(fac, date)}
    if slot not in slots or slots[slot]["state"] != "AVAILABLE":
        err(409, "Reservation slot is no longer available.")
    if await db.facility_bookings.find_one({"student_id": student["id"], "date": date, "slot": slot,
                                            "status": {"$in": ["PENDING", "CONFIRMED"]}}):
        err(409, "You already have another facility booked in this time slot.")
    mine = await db.facility_bookings.count_documents({"student_id": student["id"], "date": date,
                                                      "status": {"$in": ["PENDING", "CONFIRMED"]}})
    if mine >= rules["max_facility_bookings_per_day"]:
        err(400, f"You can book at most {rules['max_facility_bookings_per_day']} facility slots per day.")
    start, end = slot_bounds(date, slot)
    now = now_utc()
    status = "PENDING" if fac.get("requires_approval") else "CONFIRMED"
    b = {"id": new_id(), "code": short_code("BK"), "facility_id": facility_id, "facility_name": fac["name"],
         "facility_type": fac["type"], "location": fac["location"], "student_id": student["id"],
         "student_name": student["name"], "student_code": student.get("student_id"), "date": date, "slot": slot,
         "start": iso(start), "end": iso(end), "status": status, "active_key": f"{facility_id}|{date}|{slot}",
         "created_at": iso(now), "updated_at": iso(now)}
    try:
        await db.facility_bookings.insert_one(b)  # unique active_key => atomic double-booking guard
    except DuplicateKeyError:
        err(409, "Reservation slot is no longer available.")
    b.pop("_id", None)
    title = "Facility booking confirmed" if status == "CONFIRMED" else "Facility booking requested"
    await notify(student["id"], "FACILITY_BOOKING_" + status, title,
                 f"{fac['name']} on {date}, {slot}. Booking {b['code']}.", b["id"])
    await audit(student, "FACILITY_BOOKED", "facility_booking", b["id"], f"{fac['name']} {date} {slot}")
    await event("facility_booked", student["id"], facility_id=facility_id, date=date, slot=slot)
    return b


async def cancel_booking(b: dict, actor: dict, reason: str = "") -> dict:
    rules = await get_rules()
    if actor["role"] == "STUDENT":
        if parse(b["start"]) - now_utc() < timedelta(minutes=rules["cancel_cutoff_minutes"]):
            err(400, f"Bookings can only be cancelled {rules['cancel_cutoff_minutes']} minutes before start.")
    updated = await db.facility_bookings.find_one_and_update(
        {"id": b["id"], "status": {"$in": ["PENDING", "CONFIRMED"]}},
        {"$set": {"status": "CANCELLED", "cancel_reason": reason, "updated_at": iso(now_utc())},
         "$unset": {"active_key": ""}}, projection=P, return_document=ReturnDocument.AFTER)
    if not updated:
        err(409, "This booking can no longer be cancelled.")
    await notify(b["student_id"], "FACILITY_BOOKING_CANCELLED", "Facility booking cancelled",
                 f"{b['facility_name']} on {b['date']}, {b['slot']} was cancelled. {reason}".strip(), b["id"])
    await audit(actor, "FACILITY_BOOKING_CANCELLED", "facility_booking", b["id"], reason or "cancelled")
    return updated


# ---------------------------------------------------------------- periodic sweep
async def sweep():
    """Expire tokens/reservations, flag overdue loans, send due reminders, roll booking states."""
    now = now_utc()
    n = iso(now)
    async for t in db.digital_tokens.find({"status": "ACTIVE", "valid_until": {"$lt": n}}, P):
        res = await db.reservations.find_one({"id": t["reservation_id"]}, P)
        if res and res["status"] == "CONFIRMED":
            await release_reservation(res, "EXPIRED", None, "Token expired before pickup.")
        else:
            await db.digital_tokens.update_one({"id": t["id"], "status": "ACTIVE"}, {"$set": {"status": "EXPIRED"}})
    soon = iso(now + timedelta(minutes=30))
    async for loan in db.loans.find({"status": "ACTIVE", "due_at": {"$lte": soon, "$gt": n}, "due_soon_notified": False}, P):
        mins = max(1, int((parse(loan["due_at"]) - now).total_seconds() / 60))
        await notify(loan["student_id"], "DUE_SOON", "Return due soon",
                     f"Your {loan['equipment_name'].lower()} is due in {mins} minutes.", loan["id"])
        await db.loans.update_one({"id": loan["id"]}, {"$set": {"due_soon_notified": True}})
    async for loan in db.loans.find({"status": "ACTIVE", "due_at": {"$lte": n}}, P):
        await db.loans.update_one({"id": loan["id"]}, {"$set": {"status": "OVERDUE", "updated_at": n}})
        if not loan.get("overdue_notified"):
            await notify(loan["student_id"], "OVERDUE", "Equipment overdue",
                         f"Your {loan['equipment_name'].lower()} is overdue. Please return it to avoid more fines.", loan["id"])
            await db.loans.update_one({"id": loan["id"]}, {"$set": {"overdue_notified": True}})
    await db.facility_bookings.update_many({"status": "CONFIRMED", "end": {"$lte": n}},
                                           {"$set": {"status": "COMPLETED"}, "$unset": {"active_key": ""}})
    await db.facility_bookings.update_many({"status": "PENDING", "end": {"$lte": n}},
                                           {"$set": {"status": "EXPIRED"}, "$unset": {"active_key": ""}})


def booking_view(b: dict) -> dict:
    now = now_utc()
    if b["status"] == "CONFIRMED" and parse(b["start"]) <= now < parse(b["end"]):
        b["status"] = "ACTIVE"
    return b
