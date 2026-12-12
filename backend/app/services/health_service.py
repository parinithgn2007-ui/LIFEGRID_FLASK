from importlib.metadata import PackageNotFoundError, version
from sqlalchemy import text

from app.extensions import db


def _get_flask_version() -> str:
    try:
        return version("flask")
    except PackageNotFoundError:
        return "unknown"


def get_health_status() -> tuple[dict, int]:
    """Verify API and database readiness without leaking connection strings or secrets."""
    dialect = db.engine.dialect.name
    engine_label = "MySQL" if dialect == "mysql" else dialect.capitalize()
    flask_version = _get_flask_version()

    try:
        db.session.execute(text("SELECT 1"))
        return (
            {
                "status": "ok",
                "service": "lifegrid-flask-api",
                "database": engine_label,
                "database_connected": True,
                "flask_version": flask_version,
            },
            200,
        )
    except Exception:
        return (
            {
                "status": "degraded",
                "service": "lifegrid-flask-api",
                "database": engine_label,
                "database_connected": False,
                "flask_version": flask_version,
            },
            503,
        )
