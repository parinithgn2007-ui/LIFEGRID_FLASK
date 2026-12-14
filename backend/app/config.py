
from datetime import timedelta
import os
import secrets
from urllib.parse import quote_plus

from dotenv import load_dotenv

BASE_DIR = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
ENV_FILE_PATH = os.path.join(BASE_DIR, ".env")


def load_backend_dotenv(override: bool | None = None) -> bool:
    """Load backend/.env reliably regardless of working directory.

    When running inside Werkzeug's debug reloader child process, override stale
    inherited variables from the parent process so .env edits take effect.
    """
    should_override = (
        override if override is not None else os.getenv("WERKZEUG_RUN_MAIN") == "true"
    )
    return load_dotenv(ENV_FILE_PATH, override=should_override)


load_backend_dotenv()


def _build_mysql_uri_from_env() -> str | None:
    """Build a PyMySQL SQLAlchemy URI from individual MYSQL_* environment variables."""
    explicit_url = os.getenv("DATABASE_URL")
    if explicit_url:
        return explicit_url

    mysql_user = os.getenv("MYSQL_USER")
    mysql_password = os.getenv("MYSQL_PASSWORD", "")
    mysql_host = os.getenv("MYSQL_HOST", "localhost")
    mysql_port = os.getenv("MYSQL_PORT", "3306")
    mysql_db = os.getenv("MYSQL_DATABASE", "lifegrid_flask_db")

    if not mysql_user:
        return None

    encoded_user = quote_plus(mysql_user)
    encoded_password = quote_plus(mysql_password)

    return (
        f"mysql+pymysql://{encoded_user}:{encoded_password}"
        f"@{mysql_host}:{mysql_port}/{mysql_db}?charset=utf8mb4"
    )


def _parse_cors_origins(raw: str | None) -> list[str]:
    if not raw:
        return [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
        ]

    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _parse_admin_emails(*raw_values: str | None) -> list[str]:
    """Parse comma-separated authorized administrator emails in normalized lowercase."""
    emails: list[str] = []
    seen: set[str] = set()
    for raw in raw_values:
        if not raw:
            continue
        for item in raw.split(","):
            normalized = item.strip().lower()
            if normalized and "@" in normalized and normalized not in seen:
                seen.add(normalized)
                emails.append(normalized)
    return emails


class BaseConfig:
    """Base configuration shared across all environments."""

    AUTHORIZED_ADMIN_EMAILS = _parse_admin_emails(
        os.getenv("AUTHORIZED_ADMIN_EMAILS"),
        os.getenv("ADMIN_EMAIL"),
    )

    SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_hex(32)
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or secrets.token_hex(32)

    JWT_ACCESS_TOKEN_EXPIRES = timedelta(
        minutes=int(os.getenv("JWT_ACCESS_TOKEN_EXPIRES_MINUTES", "120"))
    )

    SQLALCHEMY_TRACK_MODIFICATIONS = False

    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 280,
    }

    CORS_ORIGINS = _parse_cors_origins(os.getenv("CORS_ORIGINS"))

    MAX_CONTENT_LENGTH = (
        int(os.getenv("MAX_CONTENT_LENGTH_MB", "10")) * 1024 * 1024
    )

    UPLOAD_FOLDER = os.path.join(
        BASE_DIR,
        os.getenv("UPLOAD_FOLDER", "uploads"),
    )

    # AI configuration
    AI_PROVIDER = os.getenv("AI_PROVIDER", "heuristic")
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    # Cloudinary configuration
    CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "")
    CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "")
    CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "")
    CLOUDINARY_ROOT_FOLDER = os.getenv(
        "CLOUDINARY_ROOT_FOLDER",
        "lifegrid_flask",
    )

    # Email configuration
    EMAIL_PROVIDER = os.getenv("EMAIL_PROVIDER", "resend")
    RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
    EMAIL_FROM = (
        os.getenv("EMAIL_FROM")
        or os.getenv("RESEND_FROM_EMAIL")
        or "LIFEGRID Emergency Ops <notifications@lifegrid.local>"
    )
    EMAIL_REPLY_TO = os.getenv("EMAIL_REPLY_TO", "")
    EMAIL_RETRY_ATTEMPTS = int(os.getenv("EMAIL_RETRY_ATTEMPTS", "2"))


class DevelopmentConfig(BaseConfig):
    """Development configuration targeting local MySQL or SQLite."""

    DEBUG = True

    SQLALCHEMY_DATABASE_URI = _build_mysql_uri_from_env() or (
        f"sqlite:///{os.path.join(BASE_DIR, 'instance', 'lifegrid_dev.sqlite')}"
    )


class TestingConfig(BaseConfig):
    """Isolated test configuration using in-memory SQLite."""

    TESTING = True
    DEBUG = False

    SQLALCHEMY_DATABASE_URI = os.getenv(
        "TEST_DATABASE_URL",
        "sqlite:///:memory:",
    )

    SQLALCHEMY_ENGINE_OPTIONS = {}

    SECRET_KEY = secrets.token_hex(32)
    JWT_SECRET_KEY = secrets.token_hex(32)

    AUTHORIZED_ADMIN_EMAILS: list[str] = []

    AI_PROVIDER = "heuristic"
    GEMINI_API_KEY = ""

    CLOUDINARY_CLOUD_NAME = ""
    CLOUDINARY_API_KEY = ""
    CLOUDINARY_API_SECRET = ""

    EMAIL_PROVIDER = "disabled"
    RESEND_API_KEY = ""
    EMAIL_RETRY_ATTEMPTS = 2


class ProductionConfig(BaseConfig):
    """Production configuration using MySQL with verified TLS."""

    DEBUG = False
    TESTING = False

    SECRET_KEY = os.getenv("SECRET_KEY", "")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")

    SQLALCHEMY_DATABASE_URI = _build_mysql_uri_from_env() or ""

    SQLALCHEMY_ENGINE_OPTIONS = {
        **BaseConfig.SQLALCHEMY_ENGINE_OPTIONS,
        "connect_args": {
            "ssl": {
                "ca": os.getenv(
                    "MYSQL_SSL_CA",
                    "/etc/secrets/tidb-ca.pem",
                )
            }
        },
    }


CONFIG_MAP = {
    "development": DevelopmentConfig,
    "testing": TestingConfig,
    "production": ProductionConfig,
}
