from flask import Blueprint, Flask

from app.routes.ai import ai_bp
from app.routes.auth import auth_bp
from app.routes.health import health_bp
from app.routes.incidents import incidents_bp
from app.routes.location import location_bp
from app.routes.media import media_bp
from app.routes.notifications import notifications_bp
from app.routes.radar import radar_bp
from app.routes.recognition import recognition_bp
from app.routes.resources import resources_bp
from app.routes.stories import stories_bp
from app.routes.volunteers import volunteers_bp

api_v1_bp = Blueprint("api_v1", __name__, url_prefix="/api/v1")
api_v1_bp.register_blueprint(health_bp)
api_v1_bp.register_blueprint(auth_bp)
api_v1_bp.register_blueprint(incidents_bp)
api_v1_bp.register_blueprint(media_bp)
api_v1_bp.register_blueprint(volunteers_bp)
api_v1_bp.register_blueprint(resources_bp)
api_v1_bp.register_blueprint(radar_bp)
api_v1_bp.register_blueprint(notifications_bp)
api_v1_bp.register_blueprint(stories_bp)
api_v1_bp.register_blueprint(location_bp)
api_v1_bp.register_blueprint(recognition_bp)
api_v1_bp.register_blueprint(ai_bp)


def register_blueprints(app: Flask) -> None:
    """Register versioned REST API blueprints on the Flask application."""
    app.register_blueprint(api_v1_bp)
