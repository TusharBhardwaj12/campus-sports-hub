"""Idempotent seed: realistic demo data relative to 'now' so dashboards look alive.
Run automatically on startup when the DB is empty, or manually: `python seed.py --reset`."""
import asyncio
import random
import sys
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

from core import (CAMPUS_TZ, db, hash_password, iso, local_today, new_id, now_utc, short_code, slot_bounds)

IMG = "https://static.prod-images.emergentagent.com/jobs/6cf5faa7-a9ff-4328-a9ee-0e5c1cd261e9/images/"
CAT_IMG = {
    "Cricket": IMG + "f894349b25530cb4c831098a6770f6e767f3c23dcdac04bf5a64655449b0dea8.jpeg",
    "Football": IMG + "38fa0cf29f3e423585fc9f03ff51305050bc0a06534f6010f26388a2b070dedc.jpeg",
    "Basketball": IMG + "0ab6918c9091072aac7fdecedb9b73be9128d5958ff25c6309c7fb3f24047d6d.jpeg",
    "Badminton": IMG + "bcabeefd4de31b6a94c9f474218adf398c3d3028a4a888a01d4d2c0e7fdbe56b.jpeg",
    "Tennis": IMG + "272b7e67762822bc2b8b9396475ed724e7c9be55f46ff729f7f5c9b7b51c3397.jpeg",
    "Volleyball": IMG + "7f6edeb68f7b2d55f9186ee3a97a2655746256cc788a6d39a3fdb4ec818c43d3.jpeg",
    "Other": IMG + "3bc434a9ef49d7a694ccc21060558e0920fc1bd75122c5d8b9d35a7236f1e499.jpeg",
}
FAC_IMG = {
    "Badminton": IMG + "038dbdfb5dd2fe8a95e27d09f0dd98f479784a7976b8044eb7eebb65d155675d.jpeg",
    "Tennis": IMG + "e31eaa8ab148a1cd8ae2c8af5a919bedf1d3abe8b25a2965d129d87d53072cfe.jpeg",
    "Basketball": IMG + "5f9fef5b542a1f4525b0af351acb7a596ecf034795c7eb585d8a0cb51755d751.jpeg",
    "Volleyball": IMG + "1de52ec4133702300aa194ad99e24f7ccd9be496f7db78568ddce3c237b3a120.jpeg",
    "Gym": IMG + "0f54c7fbccaaba968f1aba060edf6da36be51f7a7bbf0a83bc058dd0ceddb457.jpeg",
    "Swimming": IMG + "49c43dcc9f0dfee0b5ae1805d54eb25ad578c2c61b0f257647fd2e5faca687fb.jpeg",
}

RULES = {"id": "default", "grace_minutes": 10, "late_fine_per_hour": 20, "minor_damage_fine": 50, "damage_fine": 100,
         "lost_fine": 500, "default_borrow_hours": 2, "cancel_cutoff_minutes": 30, "block_threshold": 200,
         "borrow_now_window_minutes": 30, "max_quantity_per_reservation": 4, "max_active_reservations": 3,
         "max_advance_days": 7, "max_facility_bookings_per_day": 2}

EQUIPMENT = [
    ("Football", "Football", 12, "Sports Room A", "Size 5 FIFA-grade match football for turf and ground play."),
    ("Futsal Ball", "Football", 4, "Sports Room A", "Low-bounce size 4 futsal ball for indoor courts."),
    ("Cricket Bat", "Cricket", 5, "Cricket Pavilion", "English willow full-size bat. Knock-in done."),
    ("Cricket Ball (Leather)", "Cricket", 10, "Cricket Pavilion", "Red leather season ball for nets practice."),
    ("Cricket Kit (Pads & Gloves)", "Cricket", 4, "Cricket Pavilion", "Batting pads, gloves and helmet set."),
    ("Basketball", "Basketball", 6, "Indoor Stadium", "Size 7 composite leather indoor/outdoor ball."),
    ("Badminton Racket", "Badminton", 10, "Indoor Stadium", "Lightweight graphite racket, 85g, pre-strung."),
    ("Shuttlecock Tube", "Badminton", 8, "Indoor Stadium", "Tube of 6 feather shuttlecocks (speed 77)."),
    ("Tennis Racket", "Tennis", 8, "Tennis Complex", "Mid-plus head size racket, grip size 3."),
    ("Tennis Balls (Can)", "Tennis", 6, "Tennis Complex", "Pressurised can of 3 tournament balls."),
    ("Volleyball", "Volleyball", 6, "Sports Room B", "Soft-touch indoor volleyball, official size."),
    ("Table Tennis Paddle", "Other", 8, "Sports Room B", "Pair of 5-ply paddles with 40+ balls."),
    ("Skipping Rope", "Other", 6, "Gym Store", "Adjustable speed rope with ball bearings."),
    ("Agility Cones Set", "Other", 3, "Sports Room A", "Set of 20 training cones with carry bag."),
]
FACILITIES = [
    ("Badminton Court 1", "Badminton", "Indoor Stadium, Ground Floor", 4, 6, 22, False),
    ("Badminton Court 2", "Badminton", "Indoor Stadium, Ground Floor", 4, 6, 22, False),
    ("Tennis Court 1", "Tennis", "Tennis Complex", 4, 6, 20, False),
    ("Basketball Court", "Basketball", "Outdoor Courts, North Campus", 12, 6, 21, False),
    ("Volleyball Court", "Volleyball", "Outdoor Courts, North Campus", 12, 6, 20, False),
    ("Gym", "Gym", "Sports Complex, First Floor", 25, 6, 22, False),
    ("Swimming Pool", "Swimming", "Aquatics Centre", 20, 7, 19, True),
]
FIRST = ["Aarav", "Diya", "Rohan", "Ananya", "Kabir", "Isha", "Vihaan", "Meera", "Arjun", "Sara", "Aditya", "Riya",
         "Karan", "Neha", "Siddharth", "Pooja", "Yash", "Tanvi", "Nikhil", "Kavya"]
LAST = ["Sharma", "Patel", "Iyer", "Reddy", "Singh", "Gupta", "Nair", "Joshi", "Mehta", "Kapoor", "Rao", "Das",
        "Verma", "Kulkarni", "Menon", "Bose", "Chopra", "Pillai", "Mishra", "Bhat"]
DEPTS = ["Computer Science", "AI & ML", "Electronics", "Mechanical", "Civil", "Biotech", "Electrical"]


def avatar(name: str) -> str:
    return f"https://api.dicebear.com/9.x/initials/png?seed={name.replace(' ', '%20')}&backgroundColor=047857"


async def seed(reset: bool = False):
    if reset:
        for c in await db.list_collection_names():
            await db[c].drop()
    if await db.users.find_one({"email": "student@college.edu"}):
        return False
    rnd = random.Random(42)
    now = now_utc()
    ts = iso(now)
    await db.fine_rules.insert_one(dict(RULES, updated_at=ts))
    await db.category_images.insert_many([{"category": k, "url": v} for k, v in CAT_IMG.items()])
    await db.equipment_categories.insert_many([{"id": new_id(), "name": k, "image": v} for k, v in CAT_IMG.items()])

    # users ---------------------------------------------------------------
    def user(email, pw, name, role, **extra):
        return {"id": new_id(), "email": email, "password_hash": hash_password(pw), "name": name, "role": role,
                "status": "ACTIVE", "avatar": avatar(name), "auth_provider": "password", "language": "en",
                "notifications_enabled": True, "created_at": ts, **extra}

    admin = user("admin@college.edu", "Admin@123", "Dr. Priya Menon", "ADMIN", phone="+91 98450 10001",
                 department="Department of Physical Education", admin_id="ADM001")
    staff = [user("staff@college.edu", "Staff@123", "Ramesh Kumar", "STAFF", phone="+91 98450 20001",
                  staff_id="STF001", department="Sports Office", permissions=["issue", "return", "inventory_status",
                                                                              "manual_override", "fines_collect", "reports"])]
    for i, n in enumerate(["Sunita Rao", "Vikram Desai"], start=2):
        staff.append(user(f"staff{i}@college.edu", "Staff@123", n, "STAFF", phone=f"+91 98450 2000{i}",
                          staff_id=f"STF00{i}", department="Sports Office", permissions=["issue", "return", "inventory_status"]))
    students = []
    for i in range(20):
        name = f"{FIRST[i]} {LAST[i]}"
        email = "student@college.edu" if i == 0 else f"{FIRST[i].lower()}.{LAST[i].lower()}@college.edu"
        students.append(user(email, "Student@123", name, "STUDENT", student_id=f"CS21B{i + 1:03d}" if i < 7 else f"{['AI', 'EC', 'ME', 'CE'][i % 4]}22B{i + 1:03d}",
                             department=DEPTS[i % len(DEPTS)] if i else "AI & ML", year=2 + i % 3,
                             phone=f"+91 9{rnd.randint(100000000, 999999999)}"))
    students[0]["student_id"] = "CS21B001"
    await db.users.insert_many([admin, *staff, *students])
    await db.admins.insert_one({"id": new_id(), "user_id": admin["id"], "created_at": ts})
    await db.staff.insert_many([{"id": new_id(), "user_id": s["id"], "staff_id": s["staff_id"], "created_at": ts} for s in staff])
    await db.students.insert_many([{"id": new_id(), "user_id": s["id"], "student_id": s["student_id"],
                                    "department": s["department"], "created_at": ts} for s in students])

    # equipment + units ---------------------------------------------------
    eqs = []
    for name, cat, qty, loc, desc in EQUIPMENT:
        e = {"id": new_id(), "name": name, "category": cat, "description": desc, "quantity": qty, "available_quantity": qty,
             "damaged_quantity": 0, "location": loc, "condition": "Good", "status": "ACTIVE", "fine_rate": None,
             "borrow_duration_hours": 2, "image": CAT_IMG[cat],
             "usage_instructions": "Inspect the item at the counter. Use only on designated courts/grounds. "
                                   "Return clean and dry. Report any damage immediately.",
             "created_at": ts, "updated_at": ts}
        eqs.append(e)
    by_name = {e["name"]: e for e in eqs}
    by_name["Agility Cones Set"]["status"] = "MAINTENANCE"
    units = []
    for e in eqs:
        for i in range(e["quantity"]):
            units.append({"id": new_id(), "equipment_id": e["id"], "unit_code": f"{e['name'][:3].upper()}-{i + 1:03d}",
                          "status": "AVAILABLE", "created_at": ts})
    # facilities ----------------------------------------------------------
    facs = []
    for name, ftype, loc, cap, o, c, appr in FACILITIES:
        facs.append({"id": new_id(), "name": name, "type": ftype, "location": loc, "capacity": cap, "open_hour": o,
                     "close_hour": c, "requires_approval": appr, "status": "ACTIVE", "image": FAC_IMG[ftype],
                     "description": f"{name} at {loc}. Max {cap} players. Proper sports shoes required.", "created_at": ts})
    await db.facilities.insert_many(facs)
    fac_by = {f["name"]: f for f in facs}

    loans, fines, reservations, tokens, notes, returns = [], [], [], [], [], []

    def mk_loan(stu, e, qty, issued, due, status, returned=None, cond=None):
        rid, tid = new_id(), new_id()
        local = issued.astimezone(CAMPUS_TZ)
        hh = min(local.hour, 22)
        slot = f"{hh:02d}:00-{hh + 1:02d}:00"
        r = {"id": rid, "code": short_code("RES"), "student_id": stu["id"], "student_name": stu["name"],
             "student_code": stu["student_id"], "equipment_id": e["id"], "equipment_name": e["name"], "category": e["category"],
             "quantity": qty, "date": local.date().isoformat(), "slot": slot,
             "status": "COMPLETED" if returned else "ISSUED", "borrow_now": True, "created_at": iso(issued - timedelta(minutes=20)),
             "updated_at": iso(issued)}
        t = {"id": tid, "secret": new_id()[:16], "reservation_id": rid, "reservation_code": r["code"], "student_id": stu["id"],
             "student_name": stu["name"], "equipment_id": e["id"], "equipment_name": e["name"], "quantity": qty,
             "date": r["date"], "slot": slot, "valid_from": iso(issued - timedelta(minutes=20)), "valid_until": iso(issued + timedelta(minutes=10)),
             "status": "RETURNED" if returned else "ISSUED", "created_at": r["created_at"], "updated_at": iso(issued)}
        late = max(0, int((returned - due).total_seconds() / 60)) if returned else 0
        l = {"id": new_id(), "code": short_code("LN"), "token_id": tid, "reservation_id": rid, "reservation_code": r["code"],
             "student_id": stu["id"], "student_name": stu["name"], "student_code": stu["student_id"], "equipment_id": e["id"],
             "equipment_name": e["name"], "category": e["category"], "quantity": qty, "issued_at": iso(issued), "due_at": iso(due),
             "status": status, "issued_by": staff[0]["id"], "issued_by_name": staff[0]["name"], "manual_override": False,
             "due_soon_notified": status != "ACTIVE", "overdue_notified": status == "OVERDUE",
             "created_at": iso(issued), "updated_at": iso(returned or issued)}
        if returned:
            l.update({"returned_at": iso(returned), "return_condition": cond, "late_minutes": late, "fine_total": 0})
            returns.append({"id": new_id(), "loan_id": l["id"], "student_id": stu["id"], "equipment_id": e["id"],
                            "condition": cond, "notes": "", "photo_path": None, "late_minutes": late, "fine_total": 0,
                            "received_by": staff[0]["id"], "received_by_name": staff[0]["name"], "manual_override": False,
                            "created_at": iso(returned)})
        else:
            e["available_quantity"] -= qty
            n = 0
            for u in units:
                if u["equipment_id"] == e["id"] and u["status"] == "AVAILABLE" and n < qty:
                    u.update({"status": "ISSUED", "loan_id": l["id"], "reservation_id": rid})
                    n += 1
        reservations.append(r); tokens.append(t); loans.append(l)
        return l

    def mk_fine(stu, loan, ftype, amount, reason, status, created):
        f = {"id": new_id(), "code": short_code("FN"), "student_id": stu["id"], "student_name": stu["name"],
             "student_code": stu["student_id"], "loan_id": loan["id"], "equipment_name": loan["equipment_name"], "type": ftype,
             "amount": amount, "reason": reason, "status": status, "created_at": iso(created), "updated_at": iso(created)}
        if status == "PAID":
            f.update({"resolved_by": staff[0]["name"], "resolved_at": iso(created + timedelta(hours=rnd.randint(2, 30)))})
        loan["fine_total"] = loan.get("fine_total", 0) + amount
        fines.append(f)

    demo = students[0]
    # demo student: active football loan (issued 1h ago, due in 1h) -> live countdown
    fb = mk_loan(demo, by_name["Football"], 1, now - timedelta(hours=1), now + timedelta(hours=1), "ACTIVE")
    # demo history: late return with pending ₹50... (1 late hour ₹20 + minor damage ₹30 not used) -> use minor damage ₹50
    h1 = mk_loan(demo, by_name["Badminton Racket"], 2, now - timedelta(days=2, hours=5), now - timedelta(days=2, hours=3),
                 "RETURNED", now - timedelta(days=2, hours=3, minutes=-5), "MINOR_DAMAGE")
    mk_fine(demo, h1, "DAMAGE", 50, "Minor damage", "PENDING", now - timedelta(days=2, hours=3))
    h2 = mk_loan(demo, by_name["Cricket Bat"], 1, now - timedelta(days=5, hours=6), now - timedelta(days=5, hours=4),
                 "RETURNED", now - timedelta(days=5, hours=2, minutes=30), "GOOD")
    mk_fine(demo, h2, "LATE", 40, "Returned 1.5h late (2h x ₹20)", "PAID", now - timedelta(days=5, hours=2, minutes=30))
    h2["late_minutes"] = 90
    mk_loan(demo, by_name["Tennis Racket"], 1, now - timedelta(days=4, hours=4), now - timedelta(days=4, hours=2),
            "RETURNED", now - timedelta(days=4, hours=2, minutes=20), "GOOD")

    pool = [e for e in eqs if e["status"] == "ACTIVE"]
    # other students' active, overdue, completed loans
    for i, stu in enumerate(students[1:9]):
        e = pool[(i * 3) % len(pool)]
        if e["available_quantity"] < 1:
            continue
        issued = now - timedelta(minutes=rnd.randint(20, 100))
        mk_loan(stu, e, 1, issued, issued + timedelta(hours=2), "ACTIVE")
    for i, stu in enumerate(students[9:12]):
        e = pool[(i * 5 + 2) % len(pool)]
        issued = now - timedelta(hours=rnd.randint(4, 7))
        mk_loan(stu, e, 1, issued, issued + timedelta(hours=2), "OVERDUE")
    for d in range(1, 8):
        for _ in range(rnd.randint(3, 6)):
            stu = rnd.choice(students[1:])
            e = rnd.choice(pool)
            issued = (now - timedelta(days=d)).replace(hour=rnd.randint(9, 13), minute=rnd.choice([0, 15, 30, 45]))
            due = issued + timedelta(hours=2)
            late = rnd.choice([0, 0, 0, 0, 45, 95, 150])
            cond = rnd.choice(["GOOD"] * 8 + ["MINOR_DAMAGE", "DAMAGED"])
            l = mk_loan(stu, e, 1, issued, due, "RETURNED", due + timedelta(minutes=late - 20 if late == 0 else late), cond)
            if late > RULES["grace_minutes"]:
                hrs = -(-late // 60)
                mk_fine(stu, l, "LATE", hrs * 20, f"Returned {late / 60:.1f}h late ({hrs}h x ₹20)",
                        rnd.choice(["PENDING", "PAID", "PAID", "WAIVED"]), due + timedelta(minutes=late))
            if cond == "MINOR_DAMAGE":
                mk_fine(stu, l, "DAMAGE", 50, "Minor damage", rnd.choice(["PENDING", "PAID"]), due)
            if cond == "DAMAGED":
                mk_fine(stu, l, "DAMAGE", 100, "Equipment damaged", rnd.choice(["PENDING", "DISPUTED", "PAID"]), due)
                e["damaged_quantity"] += 1
                e["available_quantity"] -= 1
                for u in units:
                    if u["equipment_id"] == e["id"] and u["status"] == "AVAILABLE":
                        u["status"] = "DAMAGED"
                        break

    # demo upcoming equipment reservation with live token (next free slot today or tomorrow 16:00)
    today = local_today()
    local_now = now.astimezone(CAMPUS_TZ)
    rdate, rhour = (today, local_now.hour + 2) if local_now.hour + 2 < 20 else ((local_now + timedelta(days=1)).date().isoformat(), 16)
    slot = f"{rhour:02d}:00-{rhour + 1:02d}:00"
    s, en = slot_bounds(rdate, slot)
    bb = by_name["Basketball"]
    rid = new_id()
    r = {"id": rid, "code": short_code("RES"), "student_id": demo["id"], "student_name": demo["name"], "student_code": demo["student_id"],
         "equipment_id": bb["id"], "equipment_name": bb["name"], "category": bb["category"], "quantity": 1, "date": rdate,
         "slot": slot, "status": "CONFIRMED", "borrow_now": False, "active_key": f"{demo['id']}|{bb['id']}|{rdate}|{slot}",
         "created_at": ts, "updated_at": ts}
    bb["available_quantity"] -= 1
    for u in units:
        if u["equipment_id"] == bb["id"] and u["status"] == "AVAILABLE":
            u.update({"status": "RESERVED", "reservation_id": rid})
            break
    reservations.append(r)
    tokens.append({"id": new_id(), "secret": new_id()[:16], "reservation_id": rid, "reservation_code": r["code"],
                   "student_id": demo["id"], "student_name": demo["name"], "equipment_id": bb["id"], "equipment_name": bb["name"],
                   "quantity": 1, "date": rdate, "slot": slot, "valid_from": iso(s - timedelta(minutes=15)), "valid_until": iso(en),
                   "status": "ACTIVE", "created_at": ts, "updated_at": ts})

    await db.equipment.insert_many(eqs)
    await db.equipment_units.insert_many(units)
    await db.reservations.insert_many(reservations)
    await db.digital_tokens.insert_many(tokens)
    await db.loans.insert_many(loans)
    if fines:
        await db.fines.insert_many(fines)
    if returns:
        await db.returns.insert_many(returns)
    await db.maintenance_records.insert_one({"id": new_id(), "equipment_id": by_name["Agility Cones Set"]["id"],
                                             "equipment_name": "Agility Cones Set", "type": "MAINTENANCE", "quantity": 3,
                                             "notes": "Replacing worn cones", "status": "OPEN", "created_at": ts})

    # facility bookings ---------------------------------------------------
    bookings = []

    def mk_booking(stu, fac, date, slot, status):
        st, e2 = slot_bounds(date, slot)
        b = {"id": new_id(), "code": short_code("BK"), "facility_id": fac["id"], "facility_name": fac["name"],
             "facility_type": fac["type"], "location": fac["location"], "student_id": stu["id"], "student_name": stu["name"],
             "student_code": stu["student_id"], "date": date, "slot": slot, "start": iso(st), "end": iso(e2),
             "status": status, "created_at": ts, "updated_at": ts}
        if status in ("PENDING", "CONFIRMED"):
            b["active_key"] = f"{fac['id']}|{date}|{slot}"
        bookings.append(b)
        return b

    bdate = today if local_now.hour < 18 else (local_now + timedelta(days=1)).date().isoformat()
    mk_booking(demo, fac_by["Badminton Court 2"], bdate, "18:00-19:00", "CONFIRMED")
    tomorrow = (local_now + timedelta(days=1)).date().isoformat()
    mk_booking(demo, fac_by["Tennis Court 1"], tomorrow, "07:00-08:00", "CONFIRMED")
    mk_booking(demo, fac_by["Basketball Court"], (local_now - timedelta(days=3)).date().isoformat(), "17:00-18:00", "COMPLETED")
    mk_booking(demo, fac_by["Gym"], (local_now - timedelta(days=1)).date().isoformat(), "07:00-08:00", "CANCELLED")
    used = {(fac_by["Badminton Court 2"]["id"], bdate, "18:00-19:00"), (fac_by["Tennis Court 1"]["id"], tomorrow, "07:00-08:00")}
    for d in range(-6, 3):
        date = (local_now + timedelta(days=d)).date().isoformat()
        for _ in range(rnd.randint(4, 8)):
            fac = rnd.choice(facs)
            h = rnd.randint(fac["open_hour"], fac["close_hour"] - 1)
            sl = f"{h:02d}:00-{h + 1:02d}:00"
            if (fac["id"], date, sl) in used:
                continue
            used.add((fac["id"], date, sl))
            end = slot_bounds(date, sl)[1]
            status = "COMPLETED" if end <= now else ("PENDING" if fac["requires_approval"] else "CONFIRMED")
            if rnd.random() < 0.1:
                status = "CANCELLED"
            mk_booking(rnd.choice(students[1:]), fac, date, sl, status)
    await db.facility_bookings.insert_many(bookings)

    # notifications -------------------------------------------------------
    def note(uid, t, title, msg, ago):
        notes.append({"id": new_id(), "user_id": uid, "type": t, "title": title, "message": msg, "ref": None,
                      "read": ago > 60, "channels": ["in_app"], "created_at": iso(now - timedelta(minutes=ago))})
    note(demo["id"], "EQUIPMENT_ISSUED", "Equipment issued", "Football x1 issued. Please return within 2 hour(s).", 60)
    note(demo["id"], "RESERVATION_CONFIRMED", "Reservation confirmed", f"Basketball x1 reserved for {rdate} {slot}. Reservation {r['code']}.", 5)
    note(demo["id"], "FACILITY_BOOKING_CONFIRMED", "Facility booking confirmed", f"Badminton Court 2 on {bdate}, 18:00-19:00.", 300)
    note(demo["id"], "FINE_GENERATED", "Fine generated", "₹50 fine for Badminton Racket: Minor damage.", 60 * 51)
    note(demo["id"], "FINE_PAID", "Fine paid", "Your ₹40 fine (late return) was marked paid.", 60 * 24 * 4)
    for l in loans:
        if l["status"] == "OVERDUE":
            note(l["student_id"], "OVERDUE", "Equipment overdue", f"Your {l['equipment_name'].lower()} is overdue.", 30)
    await db.notifications.insert_many(notes)

    # analytics + audit seed so ML-ready stream exists --------------------
    await db.analytics_events.insert_many([{"id": new_id(), "event": "equipment_issued", "user_id": l["student_id"],
                                            "data": {"loan_id": l["id"], "equipment_id": l["equipment_id"]},
                                            "created_at": l["issued_at"]} for l in loans] +
                                          [{"id": new_id(), "event": "equipment_returned", "user_id": l["student_id"],
                                            "data": {"loan_id": l["id"], "condition": l.get("return_condition"),
                                                     "late_minutes": l.get("late_minutes", 0)},
                                            "created_at": l["returned_at"]} for l in loans if l.get("returned_at")])
    await db.audit_logs.insert_one({"id": new_id(), "user_id": None, "user_name": "system", "role": "SYSTEM",
                                    "action": "SEED", "object_type": "system", "object_id": None,
                                    "description": "Demo data seeded", "created_at": ts})
    return True


if __name__ == "__main__":
    print("seeded" if asyncio.run(seed(reset="--reset" in sys.argv)) else "already seeded")
