"""LUVA Presupuestos - Backend API tests."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://quote-manager-74.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@luva.com.ar"
ADMIN_PASSWORD = "Admin1234!"


@pytest.fixture(scope="session")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    assert "access_token" in s.cookies
    return s


# ---- Auth ----
class TestAuth:
    def test_login_success(self):
        s = requests.Session()
        r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert r.status_code == 200
        data = r.json()
        assert data["email"] == ADMIN_EMAIL
        assert data["role"] == "admin"
        assert "access_token" in s.cookies

    def test_login_invalid(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_me_without_cookie(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_me_with_cookie(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL


# ---- Clients CRUD ----
class TestClients:
    def test_client_crud_full(self, admin_session):
        payload = {
            "empresa": "TEST_Empresa SA",
            "cuit": "30-12345678-9",
            "direccion": "Av. Siempre Viva 123",
            "telefono": "+54 11 1234-5678",
            "email": "test@empresa.com",
        }
        r = admin_session.post(f"{BASE_URL}/api/clients", json=payload)
        assert r.status_code == 200
        created = r.json()
        assert created["empresa"] == payload["empresa"]
        assert "id" in created
        cid = created["id"]

        r = admin_session.get(f"{BASE_URL}/api/clients")
        assert r.status_code == 200
        assert any(c["id"] == cid for c in r.json())

        upd = {**payload, "empresa": "TEST_Empresa Updated"}
        r = admin_session.put(f"{BASE_URL}/api/clients/{cid}", json=upd)
        assert r.status_code == 200
        assert r.json()["empresa"] == "TEST_Empresa Updated"

        r = admin_session.delete(f"{BASE_URL}/api/clients/{cid}")
        assert r.status_code == 200


# ---- Quotes ----
class TestQuotes:
    def test_create_quote_totals_and_number(self, admin_session):
        client_payload = {
            "empresa": "TEST_QuoteClient",
            "cuit": "30-99999999-9",
            "direccion": "X 1",
            "telefono": "1",
        }
        c = admin_session.post(f"{BASE_URL}/api/clients", json=client_payload).json()
        cid = c["id"]

        quote = {
            "client_id": cid,
            "items": [
                {"description": "Item A", "quantity": 2, "unit_price": 100.0},
                {"description": "Item B", "quantity": 1, "unit_price": 50.0},
            ],
            "discount": {"percentage": 10, "reason": "promo"},
            "notes": "test",
        }
        r = admin_session.post(f"{BASE_URL}/api/quotes", json=quote)
        assert r.status_code == 200, r.text
        q = r.json()
        assert q["number"].startswith("PRES-")
        assert q["subtotal"] == 250.0
        assert q["discount_amount"] == 25.0
        assert q["total"] == 225.0
        assert q["status"] == "pendiente"
        assert q["client"]["id"] == cid
        qid = q["id"]

        # list hydrated
        r = admin_session.get(f"{BASE_URL}/api/quotes")
        assert r.status_code == 200
        found = next((x for x in r.json() if x["id"] == qid), None)
        assert found and found["client"]["empresa"] == "TEST_QuoteClient"

        # update
        quote["items"][0]["quantity"] = 3
        r = admin_session.put(f"{BASE_URL}/api/quotes/{qid}", json=quote)
        assert r.status_code == 200
        assert r.json()["subtotal"] == 350.0

        # status
        r = admin_session.patch(f"{BASE_URL}/api/quotes/{qid}/status", json={"status": "aceptado"})
        assert r.status_code == 200
        assert r.json()["status"] == "aceptado"

        # cleanup
        admin_session.delete(f"{BASE_URL}/api/quotes/{qid}")
        admin_session.delete(f"{BASE_URL}/api/clients/{cid}")


# ---- Users admin ----
class TestUsers:
    def test_list_users_admin(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/users")
        assert r.status_code == 200
        assert any(u["email"] == ADMIN_EMAIL for u in r.json())

    def test_create_and_delete_user(self, admin_session):
        payload = {"email": "test_user_x@luva.com.ar", "password": "Secret123!", "name": "TEST User", "role": "user"}
        # cleanup if exists
        existing = [u for u in admin_session.get(f"{BASE_URL}/api/users").json() if u["email"] == payload["email"]]
        for u in existing:
            admin_session.delete(f"{BASE_URL}/api/users/{u['id']}")

        r = admin_session.post(f"{BASE_URL}/api/users", json=payload)
        assert r.status_code == 200
        uid = r.json()["id"]

        # non-admin forbidden
        ns = requests.Session()
        ns.post(f"{BASE_URL}/api/auth/login", json={"email": payload["email"], "password": payload["password"]})
        r = ns.get(f"{BASE_URL}/api/users")
        assert r.status_code == 403

        r = admin_session.delete(f"{BASE_URL}/api/users/{uid}")
        assert r.status_code == 200


# ---- Company ----
class TestCompany:
    def test_company(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/company")
        assert r.status_code == 200
        assert r.json()["name"] == "LUVA"
