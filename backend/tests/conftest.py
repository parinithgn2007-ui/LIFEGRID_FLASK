import pytest
from flask_jwt_extended import create_access_token

from app import create_app
from app.extensions import db
from app.models import User


@pytest.fixture()
def app():
    application = create_app("testing")
    with application.app_context():
        db.create_all()
        yield application
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def make_user(client):
    def _create(
        *,
        full_name: str,
        email: str,
        role: str,
        district: str = "Bengaluru Urban",
        phone: str = "+91 98450 11223",
        password: str = "TestPass123!",
        preferred_language: str = "bilingual",
        skills: list[str] | None = None,
        authorize_admin: bool = True,
    ) -> dict:
        if role == "admin":
            normalized_email = email.strip().lower()
            if authorize_admin:
                allowlist = list(client.application.config.get("AUTHORIZED_ADMIN_EMAILS") or [])
                if normalized_email not in allowlist:
                    allowlist.append(normalized_email)
                client.application.config["AUTHORIZED_ADMIN_EMAILS"] = allowlist

            admin_user = User(
                full_name=full_name,
                email=normalized_email,
                phone=phone,
                role="admin",
                district=district,
                state="Karnataka",
                preferred_language=preferred_language,
                is_active=True,
            )
            admin_user.set_password(password)
            db.session.add(admin_user)
            db.session.commit()

            if not authorize_admin:
                token = create_access_token(
                    identity=admin_user.id,
                    additional_claims={"role": admin_user.role},
                )
                return {
                    "token": token,
                    "user": admin_user.to_dict(),
                    "headers": {"Authorization": f"Bearer {token}"},
                }

            login_resp = client.post(
                "/api/v1/auth/login",
                json={"email": normalized_email, "password": password},
            )
            assert login_resp.status_code == 200, login_resp.get_json()
            data = login_resp.get_json()
            return {
                "token": data["access_token"],
                "user": data["user"],
                "headers": {"Authorization": f"Bearer {data['access_token']}"},
            }

        payload = {
            "fullName": full_name,
            "email": email,
            "phone": phone,
            "password": password,
            "role": role,
            "district": district,
            "preferredLanguage": preferred_language,
        }
        if skills is not None:
            payload["skills"] = skills
        resp = client.post("/api/v1/auth/register", json=payload)
        assert resp.status_code == 201, resp.get_json()
        data = resp.get_json()
        return {
            "token": data["access_token"],
            "user": data["user"],
            "headers": {"Authorization": f"Bearer {data['access_token']}"},
        }

    return _create
