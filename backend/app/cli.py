
import getpass
import os
import re

import click
from flask import Flask, current_app

from app.extensions import db
from app.models import User
from app.utils.authz import is_authorized_admin_email

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def register_cli_commands(app: Flask) -> None:
    """Register secure operational CLI commands for LIFEGRID_FLASK."""

    @app.cli.command("provision-admin")
    @click.option(
        "--email",
        required=True,
        help="Allowlisted administrator email address.",
    )
    @click.option(
        "--name",
        "full_name",
        default="LIFEGRID Coordinator",
        show_default=True,
    )
    @click.option(
        "--phone",
        default="+91 98450 00000",
        show_default=True,
    )
    @click.option(
        "--district",
        default="Bengaluru Urban",
        show_default=True,
    )
    @click.option(
        "--state",
        default="Karnataka",
        show_default=True,
    )
    @click.option(
        "--password-env",
        default="ADMIN_PROVISION_PASSWORD",
        show_default=True,
        help="Environment variable supplying the admin password.",
    )
    def provision_admin_command(
        email: str,
        full_name: str,
        phone: str,
        district: str,
        state: str,
        password_env: str,
    ) -> None:
        """Create a new administrator whose email is explicitly allowlisted."""

        normalized_email = (email or "").strip().lower()

        if not EMAIL_RE.fullmatch(normalized_email):
            raise click.ClickException(
                "Enter a valid administrator email address."
            )

        if not is_authorized_admin_email(normalized_email):
            raise click.ClickException(
                "Email is not listed in AUTHORIZED_ADMIN_EMAILS "
                "(or ADMIN_EMAIL). Add it to the backend environment "
                "configuration before provisioning."
            )

        # Never modify or promote an existing citizen, volunteer, or admin.
        existing = User.query.filter_by(email=normalized_email).first()

        if existing:
            raise click.ClickException(
                "An account with this email already exists. "
                "No account details, role, active status, or password "
                "were changed. Use a separate, explicitly authorized "
                "admin conversion process if required."
            )

        password = os.getenv(password_env, "")

        if not password:
            password = getpass.getpass(
                "Enter administrator password (min 10 chars): "
            )
            confirm = getpass.getpass(
                "Confirm administrator password: "
            )

            if password != confirm:
                raise click.ClickException(
                    "Password confirmation did not match."
                )

        if len(password) < 10:
            raise click.ClickException(
                "Administrator password must be at least 10 characters."
            )

        admin_user = User(
            full_name=full_name.strip(),
            email=normalized_email,
            phone=phone.strip(),
            role="admin",
            district=district.strip(),
            state=state.strip(),
            preferred_language="bilingual",
            is_active=True,
        )

        admin_user.set_password(password)

        try:
            db.session.add(admin_user)
            db.session.commit()
        except Exception:
            db.session.rollback()
            current_app.logger.exception(
                "Failed to provision administrator account."
            )
            raise click.ClickException(
                "Administrator account could not be created. "
                "Check the application logs."
            )

        current_app.logger.info(
            "Provisioned authorized administrator account."
        )

        click.echo(
            f"Created authorized administrator account for "
            f"{normalized_email}."
        )
