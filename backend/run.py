import os
import socket
import sys
from app import create_app

app = create_app(os.getenv("FLASK_ENV", "development"))


def _is_port_in_use(port: int) -> bool:
    """Return True if another local server is already listening on the target port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0


if __name__ == "__main__":
    port = int(os.getenv("FLASK_RUN_PORT", "5000"))
    if os.getenv("WERKZEUG_RUN_MAIN") != "true" and _is_port_in_use(port):
        print(
            f"Error: Port {port} is already in use by an existing process. "
            "Stop all old Flask/Python processes listening on this port before restarting.",
            file=sys.stderr,
        )
        raise SystemExit(1)
    app.run(host="0.0.0.0", port=port, debug=app.config.get("DEBUG", False))
