import os
import pytest
import requests


def _load_base():
    url = os.environ.get('EXPO_PUBLIC_BACKEND_URL')
    if not url:
        for line in open('/app/mobile/.env'):
            if line.startswith('EXPO_PUBLIC_BACKEND_URL='):
                url = line.split('=', 1)[1].strip().strip('"')
    return url.rstrip('/')


BASE_URL = _load_base()


def login(identifier, password):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"identifier": identifier, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def client(identifier, password):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {login(identifier, password)}"})
    return s


@pytest.fixture(scope="session")
def base():
    return BASE_URL


@pytest.fixture(scope="session")
def student():
    return client("student@college.edu", "Student@123")


@pytest.fixture(scope="session")
def staff():
    return client("staff@college.edu", "Staff@123")


@pytest.fixture(scope="session")
def admin():
    return client("admin@college.edu", "Admin@123")


@pytest.fixture(scope="session")
def equipment(admin):
    items = admin.get(f"{BASE_URL}/api/equipment").json()["items"]
    return {e["name"]: e for e in items}
