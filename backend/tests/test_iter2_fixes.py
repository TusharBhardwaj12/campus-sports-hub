"""Iteration 2 retest: lockout, re-reserve after issue/return, RETIRED equipment, facility overlap, core flow."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
import requests

from conftest import BASE_URL as B, client
from test_campus_hub import mongo, _borrow

IST = ZoneInfo("Asia/Kolkata")
DAY3 = (datetime.now(IST) + timedelta(days=3)).date().isoformat()


# ---------------- brute-force lockout (per identifier)
class TestLockout:
    def test_lockout_after_5_and_cleanup(self):
        ident = "staff3@college.edu"
        db = mongo()
        db.login_attempts.delete_many({"identifier": ident})
        try:
            codes = [requests.post(f"{B}/api/auth/login", json={"identifier": ident, "password": "wrong"}).status_code
                     for _ in range(6)]
            assert codes[:5] == [401] * 5, codes
            assert codes[5] == 429, codes
            # correct password is still locked out
            ok = requests.post(f"{B}/api/auth/login", json={"identifier": ident, "password": "Staff@123"})
            assert ok.status_code == 429
            assert "Too many" in ok.json()["detail"]
            # other accounts unaffected
            assert requests.post(f"{B}/api/auth/login", json={"identifier": "staff2@college.edu",
                                                             "password": "Staff@123"}).status_code == 200
        finally:
            db.login_attempts.delete_many({"identifier": ident})
        assert requests.post(f"{B}/api/auth/login", json={"identifier": ident, "password": "Staff@123"}).status_code == 200

    def test_success_resets_counter(self):
        ident = "staff2@college.edu"
        db = mongo()
        db.login_attempts.delete_many({"identifier": ident})
        try:
            for _ in range(3):
                requests.post(f"{B}/api/auth/login", json={"identifier": ident, "password": "wrong"})
            assert requests.post(f"{B}/api/auth/login", json={"identifier": ident, "password": "Staff@123"}).status_code == 200
            assert db.login_attempts.find_one({"identifier": ident}) is None
        finally:
            db.login_attempts.delete_many({"identifier": ident})


# ---------------- re-reserve after issue / return (active_key unset)
class TestReReserve:
    def test_reborrow_after_issue_and_return(self, equipment, staff):
        s = client("isha.gupta@college.edu", "Student@123")
        eq = equipment["Football"]
        d = _borrow(s, eq["id"])
        loan = staff.post(f"{B}/api/loans/issue", json={"payload": d["token"]["qr_payload"]})
        assert loan.status_code == 200, loan.text
        loan = loan.json()
        res = mongo().reservations.find_one({"id": d["reservation"]["id"]})
        assert res["status"] == "ISSUED" and "active_key" not in res
        ret = staff.post(f"{B}/api/loans/{loan['id']}/return", json={"condition": "GOOD", "notes": "TEST_"})
        assert ret.status_code == 200 and ret.json()["fine_total"] == 0
        assert mongo().reservations.find_one({"id": d["reservation"]["id"]})["status"] == "COMPLETED"
        again = s.post(f"{B}/api/reservations", json={"equipment_id": eq["id"], "quantity": 1, "borrow_now": True})
        assert again.status_code == 200, again.text
        assert s.post(f"{B}/api/reservations/{again.json()['reservation']['id']}/cancel").status_code == 200

    def test_no_stale_active_keys(self):
        n = mongo().reservations.count_documents({"status": {"$in": ["ISSUED", "COMPLETED"]}, "active_key": {"$exists": True}})
        assert n == 0, f"{n} ISSUED/COMPLETED reservations still hold active_key"


# ---------------- RETIRED equipment
class TestRetired:
    def test_retired_not_reservable_and_meta(self, admin):
        r = admin.post(f"{B}/api/equipment", json={"name": "TEST_Retired Ball", "category": "Other", "quantity": 2,
                                                   "location": "TEST_Store Z"})
        assert r.status_code == 200, r.text
        e = r.json()
        s = client("isha.gupta@college.edu", "Student@123")
        assert "TEST_Store Z" in s.get(f"{B}/api/equipment/meta").json()["locations"]
        assert admin.delete(f"{B}/api/equipment/{e['id']}").status_code == 200
        assert "TEST_Store Z" not in s.get(f"{B}/api/equipment/meta").json()["locations"]
        rr = s.post(f"{B}/api/reservations", json={"equipment_id": e["id"], "quantity": 1, "date": DAY3, "slot": "10:00-11:00"})
        assert rr.status_code == 404, rr.text
        assert rr.json()["detail"] == "Equipment not found."


# ---------------- facility overlap per student
class TestFacilityOverlap:
    def test_two_facilities_same_slot_409(self):
        s = client("arjun.mehta@college.edu", "Student@123")
        fac = {f["name"]: f for f in s.get(f"{B}/api/facilities").json()}
        a = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 2"]["id"], "date": DAY3, "slot": "17:00-18:00"})
        assert a.status_code == 200, a.text
        try:
            b = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 1"]["id"], "date": DAY3, "slot": "17:00-18:00"})
            assert b.status_code == 409, b.text
            assert "another facility" in b.json()["detail"]
            # Court 1 slot remains free for others
            slots = s.get(f"{B}/api/facilities/{fac['Badminton Court 1']['id']}/slots", params={"date": DAY3}).json()["slots"]
            assert next(x for x in slots if x["slot"] == "17:00-18:00")["state"] == "AVAILABLE"
        finally:
            assert s.post(f"{B}/api/facility-bookings/{a.json()['id']}/cancel").status_code == 200
