import os
from flask import Flask, jsonify

from app.config import (
    CONFIG_MAP,
    _build_mysql_uri_from_env,
    _parse_admin_emails,
    load_backend_dotenv,
)
from app.extensions import cors, db, jwt, migrate
from app.utils.errors import register_error_handlers


def create_app(config_name: str | None = None) -> Flask:
    """Flask application factory for the LIFEGRID_FLASK REST API."""
    env_name = (config_name or os.getenv("FLASK_ENV", "development")).lower()
    config_cls = CONFIG_MAP.get(env_name, CONFIG_MAP["development"])

    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_cls)

    if env_name != "testing":
        if os.getenv("WERKZEUG_RUN_MAIN") == "true":
            load_backend_dotenv(override=True)
        app.config["CLOUDINARY_CLOUD_NAME"] = os.getenv("CLOUDINARY_CLOUD_NAME", "")
        app.config["CLOUDINARY_API_KEY"] = os.getenv("CLOUDINARY_API_KEY", "")
        app.config["CLOUDINARY_API_SECRET"] = os.getenv("CLOUDINARY_API_SECRET", "")
        app.config["CLOUDINARY_ROOT_FOLDER"] = os.getenv(
            "CLOUDINARY_ROOT_FOLDER", "lifegrid_flask"
        )
        app.config["EMAIL_PROVIDER"] = os.getenv("EMAIL_PROVIDER", "resend")
        app.config["RESEND_API_KEY"] = os.getenv("RESEND_API_KEY", "")
        app.config["EMAIL_FROM"] = (
            os.getenv("EMAIL_FROM")
            or os.getenv("RESEND_FROM_EMAIL")
            or "LIFEGRID Emergency Ops <notifications@lifegrid.local>"
        )
        app.config["EMAIL_REPLY_TO"] = os.getenv("EMAIL_REPLY_TO", "")
        app.config["AUTHORIZED_ADMIN_EMAILS"] = _parse_admin_emails(
            os.getenv("AUTHORIZED_ADMIN_EMAILS"),
            os.getenv("ADMIN_EMAIL"),
        )

    if env_name == "production":
        app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "")
        app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY", "")
        app.config["SQLALCHEMY_DATABASE_URI"] = _build_mysql_uri_from_env() or ""
        missing = [
            key
            for key in ("SECRET_KEY", "JWT_SECRET_KEY", "SQLALCHEMY_DATABASE_URI")
            if not app.config.get(key)
        ]
        if missing:
            raise RuntimeError(
                f"Missing required production configuration keys: {', '.join(missing)}"
            )

    os.makedirs(app.instance_path, exist_ok=True)
    os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

    # Initialize Flask extensions
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={
            r"/api/*": {
                "origins": app.config["CORS_ORIGINS"],
                "allow_headers": ["Content-Type", "Authorization"],
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            }
        },
    )

    # Register JWT error handlers with consistent JSON shape
    @jwt.unauthorized_loader
    def handle_missing_jwt(reason: str):
        return jsonify({"error": "unauthorized", "message": reason}), 401

    @jwt.invalid_token_loader
    def handle_invalid_jwt(reason: str):
        return jsonify({"error": "invalid_token", "message": reason}), 401

    @jwt.expired_token_loader
    def handle_expired_jwt(_jwt_header, _jwt_payload):
        return (
            jsonify(
                {"error": "token_expired", "message": "Authentication token has expired."}
            ),
            401,
        )

    # Import models so SQLAlchemy metadata & Flask-Migrate detect all tables
    from app import models  # noqa: F401
    from app.cli import register_cli_commands
    from app.routes import register_blueprints

    register_blueprints(app)
    register_cli_commands(app)
    register_error_handlers(app)

    return app
