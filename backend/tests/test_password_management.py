"""Tests for password management: self-service change + admin reset + seed_admin persistence."""
import os
import subprocess
import time

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://quote-manager-74.preview.emergentagent.com").rstrip("/")
ADMIN_EMAIL = "admin@luva.com.ar"
ADMIN_PASSWORD = "Admin1234!"


def _login(email, password):
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password})
    return s, r


@pytest.fixture(scope="module")
def admin_session():
    s, r = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
    assert r.status_code == 200, f"Admin login failed. Body: {r.text}"
    return s


# ---------- Self-service change-password ----------
class TestChangePassword:
    def test_unauthenticated_returns_401(self):
        r = requests.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": ADMIN_PASSWORD, "new_password": "NewPass123!"},
        )
        assert r.status_code == 401

    def test_new_password_too_short_returns_422(self, admin_session):
        r = admin_session.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": ADMIN_PASSWORD, "new_password": "abc"},
        )
        assert r.status_code == 422

    def test_wrong_current_returns_401(self, admin_session):
        r = admin_session.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": "WrongPass!", "new_password": "NewPass999!"},
        )
        assert r.status_code == 401
        assert "actual incorrecta" in r.json().get("detail", "").lower()

    def test_same_password_returns_400(self, admin_session):
        r = admin_session.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": ADMIN_PASSWORD, "new_password": ADMIN_PASSWORD},
        )
        assert r.status_code == 400
        assert "distinta" in r.json().get("detail", "").lower()

    def test_change_then_login_then_revert(self, admin_session):
        # Use a dedicated throwaway user to avoid risk to admin account, but problem statement
        # asks to test admin flow as well. We'll create a test user.
        new_user_email = "test_pw_user@luva.com.ar"
        old_pw = "OldPass123!"
        new_pw = "NewPass456!"

        # cleanup any prior run
        for u in admin_session.get(f"{BASE_URL}/api/users").json():
            if u["email"] == new_user_email:
                admin_session.delete(f"{BASE_URL}/api/users/{u['id']}")

        cr = admin_session.post(
            f"{BASE_URL}/api/users",
            json={"email": new_user_email, "password": old_pw, "name": "TEST PW User", "role": "user"},
        )
        assert cr.status_code == 200
        uid = cr.json()["id"]

        # login as that user, change its own pw
        us, lr = _login(new_user_email, old_pw)
        assert lr.status_code == 200

        ch = us.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": old_pw, "new_password": new_pw},
        )
        assert ch.status_code == 200, ch.text
        assert ch.json().get("ok") is True

        # old pw no longer works
        _, bad = _login(new_user_email, old_pw)
        assert bad.status_code == 401

        # new pw works
        _, ok = _login(new_user_email, new_pw)
        assert ok.status_code == 200

        # cleanup
        admin_session.delete(f"{BASE_URL}/api/users/{uid}")


# ---------- Admin reset-password ----------
class TestAdminResetPassword:
    @pytest.fixture
    def target_user(self, admin_session):
        email = "test_reset_target@luva.com.ar"
        pw = "InitPass123!"
        # cleanup prior
        for u in admin_session.get(f"{BASE_URL}/api/users").json():
            if u["email"] == email:
                admin_session.delete(f"{BASE_URL}/api/users/{u['id']}")
        r = admin_session.post(
            f"{BASE_URL}/api/users",
            json={"email": email, "password": pw, "name": "TEST Reset", "role": "user"},
        )
        assert r.status_code == 200
        uid = r.json()["id"]
        yield {"id": uid, "email": email, "password": pw}
        admin_session.delete(f"{BASE_URL}/api/users/{uid}")

    def test_admin_resets_other_user(self, admin_session, target_user):
        new_pw = "ResetPass789!"
        r = admin_session.post(
            f"{BASE_URL}/api/users/{target_user['id']}/reset-password",
            json={"new_password": new_pw},
        )
        assert r.status_code == 200
        assert r.json().get("ok") is True

        # old pw fails
        _, bad = _login(target_user["email"], target_user["password"])
        assert bad.status_code == 401
        # new pw works
        _, ok = _login(target_user["email"], new_pw)
        assert ok.status_code == 200

    def test_non_admin_reset_forbidden(self, admin_session, target_user):
        # login as target (non-admin)
        s, _ = _login(target_user["email"], target_user["password"])
        r = s.post(
            f"{BASE_URL}/api/users/{target_user['id']}/reset-password",
            json={"new_password": "Whatever123!"},
        )
        assert r.status_code == 403

    def test_reset_unknown_user_returns_404(self, admin_session):
        r = admin_session.post(
            f"{BASE_URL}/api/users/non-existent-uuid/reset-password",
            json={"new_password": "AnyPass123!"},
        )
        assert r.status_code == 404

    def test_reset_too_short_returns_422(self, admin_session, target_user):
        r = admin_session.post(
            f"{BASE_URL}/api/users/{target_user['id']}/reset-password",
            json={"new_password": "abc"},
        )
        assert r.status_code == 422


# ---------- Seed admin persistence (key feature) ----------
class TestSeedAdminPersistence:
    def test_seed_admin_does_not_overwrite_changed_password_on_restart(self, admin_session):
        """
        Change admin password → restart backend WITHOUT ADMIN_FORCE_PASSWORD_RESET →
        new password must still work, original must still fail.
        Then revert to Admin1234! (per task requirement).
        """
        temp_pw = "TempAdminPw777!"

        # 1) Change admin password (from default to temp)
        ch = admin_session.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": ADMIN_PASSWORD, "new_password": temp_pw},
        )
        assert ch.status_code == 200, ch.text

        # sanity: new pw works, old fails
        _, a = _login(ADMIN_EMAIL, temp_pw)
        assert a.status_code == 200
        _, b = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
        assert b.status_code == 401

        # 2) Restart backend (without ADMIN_FORCE_PASSWORD_RESET in env)
        subprocess.run(["sudo", "supervisorctl", "restart", "backend"], check=True, capture_output=True)
        # wait for backend to come up
        for _ in range(30):
            try:
                ping = requests.get(f"{BASE_URL}/api/", timeout=3)
                if ping.status_code == 200:
                    break
            except requests.RequestException:
                pass
            time.sleep(1)
        else:
            pytest.fail("Backend did not come back up after restart")

        # 3) After restart: temp pw must still work, original must still fail
        _, post_a = _login(ADMIN_EMAIL, temp_pw)
        assert post_a.status_code == 200, "Seed admin overwrote the changed password on restart!"
        _, post_b = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
        assert post_b.status_code == 401

        # 4) REVERT admin password back to Admin1234! as required by the task
        s, _ = _login(ADMIN_EMAIL, temp_pw)
        revert = s.post(
            f"{BASE_URL}/api/auth/change-password",
            json={"current_password": temp_pw, "new_password": ADMIN_PASSWORD},
        )
        assert revert.status_code == 200, revert.text

        # final sanity: default pw works again
        _, final = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
        assert final.status_code == 200
