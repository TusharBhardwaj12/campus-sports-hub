"""AI/ML-ready module (separate from core flows; core works fully without it).
Exposes feature datasets built from the analytics event stream + transactional
collections so future models (demand prediction, inventory recommendation,
overdue risk, maintenance prediction) can be trained/served here.
Overdue-risk features use only behavioural history — no sensitive attributes."""
from collections import Counter, defaultdict

from fastapi import APIRouter, Depends

from core import P, admin_only, db

router = APIRouter(prefix="/api/admin/ml")


@router.get("/features/demand")
async def demand_features(user: dict = Depends(admin_only)):
    """Per equipment x weekday x hour borrow counts (demand forecasting input)."""
    counts: Counter = Counter()
    for l in await db.loans.find({}, {"_id": 0, "equipment_name": 1, "issued_at": 1}).to_list(20000):
        from core import CAMPUS_TZ, parse
        t = parse(l["issued_at"]).astimezone(CAMPUS_TZ)
        counts[(l["equipment_name"], t.weekday(), t.hour)] += 1
    return [{"equipment": k[0], "weekday": k[1], "hour": k[2], "borrows": v} for k, v in counts.items()]


@router.get("/features/overdue-risk")
async def overdue_features(user: dict = Depends(admin_only)):
    """Internal admin-only behavioural features per student (no demographic/sensitive fields)."""
    agg: dict = defaultdict(lambda: {"loans": 0, "late": 0, "late_minutes": 0})
    for l in await db.loans.find({}, {"_id": 0, "student_id": 1, "late_minutes": 1, "status": 1}).to_list(20000):
        a = agg[l["student_id"]]
        a["loans"] += 1
        if l.get("late_minutes", 0) > 0 or l["status"] == "OVERDUE":
            a["late"] += 1
            a["late_minutes"] += l.get("late_minutes", 0)
    return [{"student_ref": k, **v, "late_rate": round(v["late"] / v["loans"], 2) if v["loans"] else 0} for k, v in agg.items()]


@router.get("/features/maintenance")
async def maintenance_features(user: dict = Depends(admin_only)):
    """Per equipment usage + damage history (maintenance prediction input)."""
    eq = await db.equipment.find({}, P).to_list(1000)
    out = []
    for e in eq:
        uses = await db.loans.count_documents({"equipment_id": e["id"]})
        dmg = await db.returns.count_documents({"equipment_id": e["id"], "condition": {"$in": ["MINOR_DAMAGE", "DAMAGED"]}})
        out.append({"equipment": e["name"], "uses": uses, "damage_events": dmg, "units": e["quantity"]})
    return out


@router.get("/events")
async def events(limit: int = 200, user: dict = Depends(admin_only)):
    return await db.analytics_events.find({}, P).sort("created_at", -1).to_list(min(limit, 1000))
