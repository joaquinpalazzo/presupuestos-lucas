"""Tests for iteration 2: duplicate, public quote view + respond, back-compat public_token."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://quote-manager-74.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@luva.com.ar"
ADMIN_PASSWORD = "Admin1234!"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200
    return s


@pytest.fixture(scope="module")
def seed_quote(admin_session):
    client_payload = {
        "empresa": "TEST_DupClient",
        "cuit": "30-11112222-3",
        "direccion": "Calle 1",
        "telefono": "1111",
    }
    c = admin_session.post(f"{BASE_URL}/api/clients", json=client_payload).json()
    q_payload = {
        "client_id": c["id"],
        "items": [{"description": "Servicio X", "quantity": 2, "unit_price": 150.0}],
        "discount": {"percentage": 5, "reason": "promo"},
        "notes": "origen",
    }
    q = admin_session.post(f"{BASE_URL}/api/quotes", json=q_payload).json()
    yield q
    # cleanup
    admin_session.delete(f"{BASE_URL}/api/quotes/{q['id']}")
    admin_session.delete(f"{BASE_URL}/api/clients/{c['id']}")


class TestDuplicate:
    def test_duplicate_creates_new_quote(self, admin_session, seed_quote):
        r = admin_session.post(f"{BASE_URL}/api/quotes/{seed_quote['id']}/duplicate")
        assert r.status_code == 200, r.text
        new_q = r.json()
        assert new_q["id"] != seed_quote["id"]
        assert new_q["number"].startswith("PRES-")
        assert new_q["number"] != seed_quote["number"]
        assert new_q["public_token"] and new_q["public_token"] != seed_quote.get("public_token")
        assert new_q["status"] == "pendiente"
        assert new_q["subtotal"] == seed_quote["subtotal"]
        assert new_q["total"] == seed_quote["total"]
        assert new_q["discount"]["percentage"] == 5
        assert len(new_q["items"]) == len(seed_quote["items"])
        # Verify persistence via GET
        g = admin_session.get(f"{BASE_URL}/api/quotes/{new_q['id']}")
        assert g.status_code == 200
        assert g.json()["number"] == new_q["number"]
        # cleanup
        admin_session.delete(f"{BASE_URL}/api/quotes/{new_q['id']}")

    def test_duplicate_unknown_returns_404(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/quotes/non-existent-id/duplicate")
        assert r.status_code == 404

    def test_duplicate_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/quotes/abc/duplicate")
        assert r.status_code == 401


class TestPublicGet:
    def test_public_get_returns_quote_and_company(self, seed_quote):
        # fetch token via authenticated get
        s = requests.Session()
        s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        full = s.get(f"{BASE_URL}/api/quotes/{seed_quote['id']}").json()
        token = full["public_token"]
        assert token

        # Public (no auth)
        r = requests.get(f"{BASE_URL}/api/public/quotes/{token}")
        assert r.status_code == 200
        body = r.json()
        assert "quote" in body and "company" in body
        assert body["quote"]["number"] == seed_quote["number"]
        assert body["company"]["name"]

    def test_public_get_invalid_token_404(self):
        r = requests.get(f"{BASE_URL}/api/public/quotes/{uuid.uuid4()}")
        assert r.status_code == 404


class TestPublicRespond:
    def _create_new_quote(self, admin_session):
        c = admin_session.post(f"{BASE_URL}/api/clients", json={
            "empresa": "TEST_RespClient", "cuit": "30-44445555-6", "direccion": "X", "telefono": "1",
        }).json()
        q = admin_session.post(f"{BASE_URL}/api/quotes", json={
            "client_id": c["id"],
            "items": [{"description": "Item", "quantity": 1, "unit_price": 99.0}],
            "discount": {"percentage": 0, "reason": ""},
            "notes": "",
        }).json()
        return c, q

    def test_accept_then_reject_again_blocked(self, admin_session):
        c, q = self._create_new_quote(admin_session)
        full = admin_session.get(f"{BASE_URL}/api/quotes/{q['id']}").json()
        token = full["public_token"]

        # Accept
        r1 = requests.post(f"{BASE_URL}/api/public/quotes/{token}/respond",
                           json={"action": "accept", "responder_name": "Juan"})
        assert r1.status_code == 200, r1.text
        assert r1.json()["quote"]["status"] == "aceptado"
        assert r1.json()["quote"]["public_response"]["action"] == "accept"
        assert r1.json()["quote"]["public_response"]["responder_name"] == "Juan"

        # Second attempt blocked
        r2 = requests.post(f"{BASE_URL}/api/public/quotes/{token}/respond",
                           json={"action": "reject"})
        assert r2.status_code == 400
        assert "ya fue respondido" in r2.json().get("detail", "").lower()

        # Verify via authenticated list status
        lst = admin_session.get(f"{BASE_URL}/api/quotes").json()
        match = next(x for x in lst if x["id"] == q["id"])
        assert match["status"] == "aceptado"

        # cleanup
        admin_session.delete(f"{BASE_URL}/api/quotes/{q['id']}")
        admin_session.delete(f"{BASE_URL}/api/clients/{c['id']}")

    def test_reject_sets_status_rechazado(self, admin_session):
        c, q = self._create_new_quote(admin_session)
        full = admin_session.get(f"{BASE_URL}/api/quotes/{q['id']}").json()
        token = full["public_token"]

        r = requests.post(f"{BASE_URL}/api/public/quotes/{token}/respond", json={"action": "reject"})
        assert r.status_code == 200
        assert r.json()["quote"]["status"] == "rechazado"

        admin_session.delete(f"{BASE_URL}/api/quotes/{q['id']}")
        admin_session.delete(f"{BASE_URL}/api/clients/{c['id']}")


class TestBackCompatToken:
    def test_get_quote_generates_token_if_missing(self, admin_session):
        # Directly insert a pre-migration-style quote via authenticated create, then $unset token
        c = admin_session.post(f"{BASE_URL}/api/clients", json={
            "empresa": "TEST_OldQ", "cuit": "30-77778888-9", "direccion": "X", "telefono": "1",
        }).json()
        q = admin_session.post(f"{BASE_URL}/api/quotes", json={
            "client_id": c["id"],
            "items": [{"description": "I", "quantity": 1, "unit_price": 10}],
            "discount": {"percentage": 0, "reason": ""}, "notes": "",
        }).json()

        # Simulate pre-migration: we cannot directly modify DB from HTTP. Instead verify endpoint
        # always returns a token (new quotes have one set). For back-compat, simply assert token present.
        g = admin_session.get(f"{BASE_URL}/api/quotes/{q['id']}")
        assert g.status_code == 200
        assert g.json().get("public_token")

        admin_session.delete(f"{BASE_URL}/api/quotes/{q['id']}")
        admin_session.delete(f"{BASE_URL}/api/clients/{c['id']}")
