"""Campus Sports Hub regression: auth, RBAC, reservations, tokens, issue/return, fines, facilities, admin."""
import os
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
import requests
from pymongo import MongoClient

from conftest import BASE_URL as B, client

IST = ZoneInfo("Asia/Kolkata")
TOMORROW = (datetime.now(IST) + timedelta(days=1)).date().isoformat()
DAY2 = (datetime.now(IST) + timedelta(days=2)).date().isoformat()


def mongo():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


# ---------------- auth
class TestAuth:
    def test_login_email_and_me(self):
        r = requests.post(f"{B}/api/auth/login", json={"identifier": "student@college.edu", "password": "Student@123"})
        assert r.status_code == 200
        d = r.json()
        assert d["user"]["role"] == "STUDENT" and "password_hash" not in d["user"] and "_id" not in d["user"]
        me = requests.get(f"{B}/api/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"})
        assert me.status_code == 200 and me.json()["email"] == "student@college.edu"

    def test_login_student_id(self):
        r = requests.post(f"{B}/api/auth/login", json={"identifier": "cs21b001", "password": "Student@123"})
        assert r.status_code == 200 and r.json()["user"]["student_id"] == "CS21B001"

    def test_wrong_password(self):
        r = requests.post(f"{B}/api/auth/login", json={"identifier": "staff3@college.edu", "password": "bad"})
        assert r.status_code == 401

    def test_logout_revokes(self):
        s = client("staff2@college.edu", "Staff@123")
        assert s.post(f"{B}/api/auth/logout").status_code == 200
        assert s.get(f"{B}/api/auth/me").status_code == 401

    def test_no_token(self):
        assert requests.get(f"{B}/api/auth/me").status_code == 401

    def test_bcrypt_hash(self):
        u = mongo().users.find_one({"email": "admin@college.edu"})
        assert u["password_hash"].startswith("$2b$")


# ---------------- RBAC
class TestRBAC:
    @pytest.mark.parametrize("method,path", [("post", "/api/tokens/validate"), ("post", "/api/loans/issue"),
                                             ("get", "/api/admin/dashboard"), ("get", "/api/admin/students"),
                                             ("get", "/api/staff/dashboard")])
    def test_student_forbidden(self, student, method, path):
        r = getattr(student, method)(f"{B}{path}", json={"payload": "x"})
        assert r.status_code == 403, f"{path} -> {r.status_code}"

    @pytest.mark.parametrize("path", ["/api/admin/dashboard", "/api/admin/students", "/api/admin/reports/fines.csv"])
    def test_staff_forbidden(self, staff, path):
        assert staff.get(f"{B}{path}").status_code == 403


# ---------------- reservation + token
class TestReservation:
    def test_slot_reservation_dup_refresh_cancel(self, equipment, staff):
        s = client("aditya.rao@college.edu", "Student@123")
        eq = equipment["Volleyball"]
        before = s.get(f"{B}/api/equipment/{eq['id']}").json()["available_quantity"]
        body = {"equipment_id": eq["id"], "quantity": 1, "date": TOMORROW, "slot": "16:00-17:00"}
        r = s.post(f"{B}/api/reservations", json=body)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["reservation"]["code"].startswith("RES-")
        qr = d["token"]["qr_payload"]
        assert re.match(r"^CSH1\.[\w-]+\.[\w-]+\.[0-9a-f]{20}$", qr)
        assert d["token"]["status"] == "CREATED"
        assert s.get(f"{B}/api/equipment/{eq['id']}").json()["available_quantity"] == before - 1
        dup = s.post(f"{B}/api/reservations", json=body)
        assert dup.status_code == 409
        assert s.get(f"{B}/api/equipment/{eq['id']}").json()["available_quantity"] == before - 1
        # staff validation of future token: not active yet
        v = staff.post(f"{B}/api/tokens/validate", json={"payload": qr}).json()
        assert v["valid"] is False and "not active yet" in v["message"]
        # refresh rotates
        tid = d["token"]["id"]
        new = s.post(f"{B}/api/tokens/{tid}/refresh").json()["qr_payload"]
        assert new != qr
        old = staff.post(f"{B}/api/tokens/validate", json={"payload": qr})
        assert old.status_code == 400 and "refreshed" in old.json()["detail"]
        # cancel
        rid = d["reservation"]["id"]
        assert s.post(f"{B}/api/reservations/{rid}/cancel").status_code == 200
        assert s.get(f"{B}/api/equipment/{eq['id']}").json()["available_quantity"] == before
        g = s.get(f"{B}/api/reservations/{rid}").json()
        assert g["reservation"]["status"] == "CANCELLED" and g["token"]["status"] == "CANCELLED"
        v2 = staff.post(f"{B}/api/tokens/{tid}/validate").json()
        assert v2["valid"] is False and "cancelled" in v2["message"].lower()
        # rebook same slot after cancel works
        r2 = s.post(f"{B}/api/reservations", json=body)
        assert r2.status_code == 200, r2.text
        s.post(f"{B}/api/reservations/{r2.json()['reservation']['id']}/cancel")

    def test_over_quantity(self, equipment):
        s = client("isha.gupta@college.edu", "Student@123")
        eq = equipment["Futsal Ball"]
        avail = s.get(f"{B}/api/equipment/{eq['id']}").json()["available_quantity"]
        # max per reservation is 4: reserve qty > available if possible
        r = s.post(f"{B}/api/reservations", json={"equipment_id": equipment["Cricket Bat"]["id"], "quantity": 4,
                                                   "date": TOMORROW, "slot": "10:00-11:00"})
        bat = s.get(f"{B}/api/equipment/{equipment['Cricket Bat']['id']}").json()
        if r.status_code == 200:
            s.post(f"{B}/api/reservations/{r.json()['reservation']['id']}/cancel")
            pytest.skip("Cricket Bat had >=4 available")
        assert r.status_code == 409 and r.json()["detail"] == "Equipment is no longer available."
        assert avail >= 0 and bat["available_quantity"] >= 0

    def test_maintenance_blocked(self, equipment):
        s = client("isha.gupta@college.edu", "Student@123")
        r = s.post(f"{B}/api/reservations", json={"equipment_id": equipment["Agility Cones Set"]["id"], "quantity": 1,
                                                   "date": TOMORROW, "slot": "10:00-11:00"})
        assert r.status_code == 409 and "maintenance" in r.json()["detail"].lower()

    def test_past_slot_rejected(self, equipment):
        s = client("isha.gupta@college.edu", "Student@123")
        y = (datetime.now(IST) - timedelta(days=1)).date().isoformat()
        r = s.post(f"{B}/api/reservations", json={"equipment_id": equipment["Football"]["id"], "quantity": 1,
                                                   "date": y, "slot": "10:00-11:00"})
        assert r.status_code == 409


# ---------------- staff issue / return / fines
def _borrow(s, eq_id, qty=1):
    r = s.post(f"{B}/api/reservations", json={"equipment_id": eq_id, "quantity": qty, "borrow_now": True})
    if r.status_code == 400 and "8 AM" in r.text:
        pytest.skip("outside IST borrow hours")
    assert r.status_code == 200, r.text
    return r.json()


class TestIssueReturn:
    def test_issue_return_damaged(self, equipment, staff, admin):
        s = client("ananya.reddy@college.edu", "Student@123")
        eq = equipment["Badminton Racket"]
        e0 = admin.get(f"{B}/api/equipment/{eq['id']}").json()
        d = _borrow(s, eq["id"])
        qr = d["token"]["qr_payload"]
        v = staff.post(f"{B}/api/tokens/validate", json={"payload": qr}).json()
        assert v["valid"] and v["mode"] == "ISSUE" and v["student"]["student_id"] == "CS21B004"
        loan = staff.post(f"{B}/api/loans/issue", json={"payload": qr})
        assert loan.status_code == 200, loan.text
        loan = loan.json()
        assert loan["status"] == "ACTIVE"
        again = staff.post(f"{B}/api/loans/issue", json={"payload": qr})
        assert again.status_code == 409 and again.json()["detail"] == "This token has already been used."
        v2 = staff.post(f"{B}/api/tokens/validate", json={"payload": qr}).json()
        assert v2["mode"] == "RETURN" and v2["loan"]["id"] == loan["id"]
        ret = staff.post(f"{B}/api/loans/{loan['id']}/return", json={"condition": "DAMAGED", "notes": "TEST_ cracked"})
        assert ret.status_code == 200, ret.text
        assert ret.json()["fine_total"] == 100
        e1 = admin.get(f"{B}/api/equipment/{eq['id']}").json()
        assert e1["damaged_quantity"] == e0["damaged_quantity"] + 1
        assert e1["available_quantity"] == e0["available_quantity"] - 1
        assert staff.post(f"{B}/api/loans/{loan['id']}/return", json={"condition": "GOOD"}).status_code == 409
        notes = s.get(f"{B}/api/notifications").json()["items"]
        assert any(n["type"] == "EQUIPMENT_RETURNED" for n in notes)
        fines = s.get(f"{B}/api/fines/summary").json()
        fine = next(f for f in fines["fines"] if f["loan_id"] == loan["id"])
        assert fine["amount"] == 100 and fine["status"] == "PENDING"
        # pay by staff; then waive should 409
        p = staff.post(f"{B}/api/fines/{fine['id']}/pay", json={"note": "TEST_ cash"})
        assert p.status_code == 200 and p.json()["status"] == "PAID"
        assert admin.post(f"{B}/api/fines/{fine['id']}/waive", json={}).status_code == 409
        # repair it back so inventory isn't permanently reduced
        admin.post(f"{B}/api/equipment/{eq['id']}/status", json={"action": "REPAIRED", "quantity": 1})

    def test_reborrow_same_slot_after_return(self, equipment, staff):
        """After a returned loan, borrowing same equipment again in same hour should work."""
        s = client("ananya.reddy@college.edu", "Student@123")
        eq = equipment["Badminton Racket"]
        r = s.post(f"{B}/api/reservations", json={"equipment_id": eq["id"], "quantity": 1, "borrow_now": True})
        if r.status_code == 200:
            s.post(f"{B}/api/reservations/{r.json()['reservation']['id']}/cancel")
        assert r.status_code == 200, f"re-borrow after return blocked: {r.status_code} {r.text}"

    def test_late_minor_and_lost_fines(self, equipment, staff, admin):
        s = client("kabir.singh@college.edu", "Student@123")
        eq = equipment["Skipping Rope"]
        d = _borrow(s, eq["id"])
        loan = staff.post(f"{B}/api/loans/issue", json={"payload": d["token"]["qr_payload"]}).json()
        # make loan 2h05m overdue (test-created data)
        mongo().loans.update_one({"id": loan["id"]}, {"$set": {"due_at": (datetime.now(timezone.utc) - timedelta(minutes=125)).isoformat()}})
        ret = staff.post(f"{B}/api/loans/{loan['id']}/return", json={"condition": "MINOR_DAMAGE"}).json()
        types = {f["type"]: f["amount"] for f in ret["fines"]}
        assert types == {"LATE": 60, "DAMAGE": 50}, types
        # within grace -> no late fine; LOST -> 500
        d2 = _borrow(s, equipment["Table Tennis Paddle"]["id"])
        loan2 = staff.post(f"{B}/api/loans/issue", json={"payload": d2["token"]["qr_payload"]}).json()
        mongo().loans.update_one({"id": loan2["id"]}, {"$set": {"due_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()}})
        ret2 = staff.post(f"{B}/api/loans/{loan2['id']}/return", json={"condition": "LOST"}).json()
        assert ret2["fine_total"] == 500 and [f["type"] for f in ret2["fines"]] == ["LOST"]
        # cleanup: waive fines created
        for f in admin.get(f"{B}/api/fines", params={"q": "CS21B005"}).json():
            if f["loan_id"] in (loan["id"], loan2["id"]) and f["status"] == "PENDING":
                assert admin.post(f"{B}/api/fines/{f['id']}/waive", json={"note": "TEST_"}).json()["status"] == "WAIVED"
        admin.post(f"{B}/api/equipment/{equipment['Table Tennis Paddle']['id']}/adjust", json={"delta": 1})

    def test_invalid_qr(self, staff):
        r = staff.post(f"{B}/api/tokens/validate", json={"payload": "CSH1.abc.def.0123456789abcdef0123"})
        assert r.status_code == 400


# ---------------- facilities
class TestFacility:
    def test_book_dup_cancel_and_approval(self, admin):
        s = client("arjun.mehta@college.edu", "Student@123")
        s2 = client("karan.verma@college.edu", "Student@123")
        fac = {f["name"]: f for f in s.get(f"{B}/api/facilities").json()}
        b = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 2"]["id"], "date": DAY2, "slot": "18:00-19:00"})
        assert b.status_code == 200, b.text
        b = b.json()
        assert b["status"] == "CONFIRMED"
        dup = s2.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 2"]["id"], "date": DAY2, "slot": "18:00-19:00"})
        assert dup.status_code == 409
        mine = s.get(f"{B}/api/bookings/me").json()
        assert any(x["id"] == b["id"] and x["group"] == "UPCOMING" for x in mine)
        assert s.post(f"{B}/api/facility-bookings/{b['id']}/cancel").status_code == 200
        assert any(x["id"] == b["id"] and x["group"] == "CANCELLED" for x in s.get(f"{B}/api/bookings/me").json())
        # pool requires approval
        p = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Swimming Pool"]["id"], "date": DAY2, "slot": "08:00-09:00"}).json()
        assert p["status"] == "PENDING"
        a = admin.post(f"{B}/api/admin/bookings/{p['id']}/approve", json={})
        assert a.status_code == 200 and a.json()["status"] == "CONFIRMED"
        assert admin.post(f"{B}/api/admin/bookings/{p['id']}/reject", json={}).status_code == 409
        assert admin.post(f"{B}/api/admin/bookings/{p['id']}/cancel", json={}).json()["status"] == "CANCELLED"
        p2 = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Swimming Pool"]["id"], "date": DAY2, "slot": "09:00-10:00"}).json()
        assert admin.post(f"{B}/api/admin/bookings/{p2['id']}/reject", json={"reason": "TEST_"}).json()["status"] == "CANCELLED"


# ---------------- fines summary / rules
class TestFinesRules:
    def test_student_summary(self, student):
        d = student.get(f"{B}/api/fines/summary").json()
        assert d["outstanding"] == 50 and d["no_dues_status"] == "DUES PENDING"

    def test_rules_persist(self, admin):
        orig = admin.get(f"{B}/api/admin/fine-rules").json()
        keys = ["grace_minutes", "late_fine_per_hour", "minor_damage_fine", "damage_fine", "lost_fine",
                "default_borrow_hours", "cancel_cutoff_minutes", "block_threshold", "borrow_now_window_minutes"]
        body = {k: orig[k] for k in keys}
        try:
            r = admin.put(f"{B}/api/admin/fine-rules", json={**body, "late_fine_per_hour": 25})
            assert r.status_code == 200
            assert admin.get(f"{B}/api/admin/fine-rules").json()["late_fine_per_hour"] == 25
        finally:
            admin.put(f"{B}/api/admin/fine-rules", json=body)


# ---------------- admin
class TestAdmin:
    def test_dashboard_analytics(self, admin):
        assert admin.get(f"{B}/api/admin/dashboard").status_code == 200
        assert admin.get(f"{B}/api/admin/analytics").status_code == 200
        st = admin.get(f"{B}/api/admin/students").json()
        assert st

    def test_equipment_crud(self, admin):
        r = admin.post(f"{B}/api/equipment", json={"name": "TEST_Frisbee", "category": "Other", "quantity": 3, "location": "Store A"})
        assert r.status_code == 200, r.text
        e = r.json()
        assert e["available_quantity"] == 3
        u = admin.put(f"{B}/api/equipment/{e['id']}", json={"description": "TEST_ desc"}).json()
        assert u["description"] == "TEST_ desc"
        a = admin.post(f"{B}/api/equipment/{e['id']}/adjust", json={"delta": 2}).json()
        assert a["quantity"] == 5 and a["available_quantity"] == 5
        assert admin.post(f"{B}/api/equipment", json={"name": "TEST_x", "category": "Bogus", "quantity": 1, "location": "Store"}).status_code == 400
        assert admin.delete(f"{B}/api/equipment/{e['id']}").status_code == 200
        names = [x["name"] for x in admin.get(f"{B}/api/equipment").json()["items"]]
        assert "TEST_Frisbee" not in names

    def test_staff_crud(self, admin):
        r = admin.post(f"{B}/api/admin/staff", json={"name": "TEST_Staff", "email": "test_staff_t1@college.edu", "password": "Passw0rd!x"})
        assert r.status_code == 200, r.text
        uid = r.json()["id"]
        assert admin.patch(f"{B}/api/admin/staff/{uid}", json={"active": False}).json()["status"] == "BLOCKED"
        assert requests.post(f"{B}/api/auth/login", json={"identifier": "test_staff_t1@college.edu", "password": "Passw0rd!x"}).status_code == 403
        assert admin.delete(f"{B}/api/admin/staff/{uid}").status_code == 200

    @pytest.mark.parametrize("kind", ["equipment", "issue-return", "fines", "student-history", "facility-bookings"])
    def test_reports_csv(self, admin, kind):
        r = admin.get(f"{B}/api/admin/reports/{kind}.csv")
        assert r.status_code == 200 and "text/csv" in r.headers["content-type"] and "," in r.text.splitlines()[0]

    def test_no_dues_query_token(self, admin, staff):
        tok = admin.headers["Authorization"][7:]
        r = requests.get(f"{B}/api/reports/no-dues.csv", params={"token": tok})
        assert r.status_code == 200 and "CS21B001" in r.text
        assert staff.get(f"{B}/api/reports/no-dues.csv").status_code == 200

    def test_staff_lookup(self, staff):
        d = staff.get(f"{B}/api/staff/lookup", params={"q": "CS21B001"}).json()
        assert d and d[0]["student"]["student_id"] == "CS21B001" and "password_hash" not in d[0]["student"]
