"""UI test helper: create TEST data for aditya (facility booking + future reservation) and a pending booking for admin."""
import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from conftest import BASE_URL as B, client

IST = ZoneInfo("Asia/Kolkata")
D4 = (datetime.now(IST) + timedelta(days=4)).date().isoformat()
s = client("aditya.rao@college.edu", "Student@123")
fac = {f["name"]: f for f in s.get(f"{B}/api/facilities").json()}
eq = {e["name"]: e for e in s.get(f"{B}/api/equipment").json()["items"]}
b = s.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 2"]["id"], "date": D4, "slot": "15:00-16:00"}).json()
r = s.post(f"{B}/api/reservations", json={"equipment_id": eq["Volleyball"]["id"], "quantity": 1, "date": D4, "slot": "15:00-16:00"}).json()
k = client("karan.verma@college.edu", "Student@123")
p = k.post(f"{B}/api/facility-bookings", json={"facility_id": fac["Badminton Court 1"]["id"], "date": D4, "slot": "16:00-17:00"}).json()
print(json.dumps({"booking": [b.get("id"), b.get("code")], "res": [r["reservation"]["id"], r["reservation"]["code"], r["token"]["id"]],
                  "karan_booking": [p.get("id"), p.get("code"), p.get("status")]}))
