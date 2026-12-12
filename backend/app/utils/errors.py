from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    """Structured API error raised by service and route layers."""

    def __init__(self, message: str, status_code: int = 400, code: str = "bad_request"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def register_error_handlers(app: Flask) -> None:
    """Register consistent JSON error responses matching frontend FlaskApiError parsing."""

    @app.errorhandler(ApiError)
    def handle_api_error(err: ApiError):
        return (
            jsonify({"error": err.code, "message": err.message}),
            err.status_code,
        )

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        return (
            jsonify(
                {
                    "error": err.name.lower().replace(" ", "_"),
                    "message": err.description or err.name,
                }
            ),
            err.code or 500,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_exception(err: Exception):
        app.logger.exception("Unhandled server exception: %s", err)
        return (
            jsonify(
                {
                    "error": "internal_server_error",
                    "message": "An unexpected internal error occurred.",
                }
            ),
            500,
        )
