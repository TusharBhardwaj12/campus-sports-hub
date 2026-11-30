"""Helper: create a borrow-now reservation for a seeded student and print qr_payload + reservation id."""
import sys
import requests
from conftest import BASE_URL as B, client

email = sys.argv[1] if len(sys.argv) > 1 else "diya.patel@college.edu"
name = sys.argv[2] if len(sys.argv) > 2 else "Volleyball"
s = client(email, "Student@123")
eq = {e["name"]: e for e in s.get(f"{B}/api/equipment").json()["items"]}[name]
r = s.post(f"{B}/api/reservations", json={"equipment_id": eq["id"], "quantity": 1, "borrow_now": True})
print(r.status_code)
d = r.json()
print(d["token"]["qr_payload"])
print(d["reservation"]["id"], d["reservation"]["code"])
