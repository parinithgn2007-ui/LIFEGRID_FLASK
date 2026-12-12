import pytest

from app import create_app
from app.extensions import db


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
    ) -> dict:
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
