import html
import logging
import re
import time
from typing import Iterable

from flask import current_app
import requests

from app.extensions import db
from app.models import EmailDeliveryLog, Incident, ResourceRequest, User, VolunteerProfile
from app.utils.authz import is_authorized_admin

logger = logging.getLogger(__name__)

RESEND_ENDPOINT = "https://api.resend.com/emails"
SENSITIVE_TOKEN_RE = re.compile(r"\bre_[A-Za-z0-9_]{8,}\b")
PLACEHOLDER_API_KEYS = {
    "re_replace_with_your_resend_api_key",
    "your-resend-api-key",
    "replace-with-resend-api-key",
}


def _render_email_html(
    *,
    badge: str,
    headline: str,
    intro: str,
    reference_code: str | None = None,
    details: list[tuple[str, str]] | None = None,
    footer_note: str | None = None,
) -> str:
    esc_badge = html.escape(badge)
    esc_headline = html.escape(headline)
    esc_intro = html.escape(intro)
    esc_ref = html.escape(reference_code) if reference_code else None

    rows_html = ""
    if details:
        rows_html = "".join(
            f"""
            <tr>
              <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:12px;font-weight:600;width:36%;vertical-align:top;">
                {html.escape(label)}
              </td>
              <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0b1f3a;font-size:13px;vertical-align:top;">
                {html.escape(val)}
              </td>
            </tr>
            """
            for label, val in details
        )

    ref_block = (
        f"""
        <div style="margin:16px 0;padding:10px 14px;background-color:#f0fdfa;border:1px solid #99f6e4;border-radius:8px;font-family:monospace;font-size:13px;color:#0f766e;font-weight:700;">
          Reference Number: {esc_ref}
        </div>
        """
        if esc_ref
        else ""
    )

    details_table = (
        f"""
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top:16px;border:1px solid #e2e8f0;border-collapse:collapse;border-radius:8px;">
          {rows_html}
        </table>
        """
        if rows_html
        else ""
    )

    extra_note = (
        f'<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#475569;">{html.escape(footer_note)}</p>'
        if footer_note
        else ""
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{esc_headline}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background-color:#0b1f3a;padding:20px 24px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#5eead4;">
                LIFEGRID AI · {esc_badge}
              </div>
              <h1 style="margin:8px 0 0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">
                {esc_headline}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
                {esc_intro}
              </p>
              {ref_block}
              {details_table}
              {extra_note}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;font-size:11px;line-height:1.5;color:#64748b;">
              Emergency Helplines (India): <strong>112</strong> (National Emergency) · <strong>108</strong> (Medical) · <strong>1070 / 1077</strong> (SDMA Control Room).<br />
              This is an automated operational notice from LIFEGRID Emergency Coordination Platform.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def _extract_resend_error_detail(resp: requests.Response, sender: str) -> str:
    """Extract a safe, actionable Resend API error summary without exposing secrets."""
    detail = ""
    err_name = ""
    try:
        body = resp.json()
        if isinstance(body, dict):
            err_name = str(body.get("name") or "").strip()
            detail = str(body.get("message") or "").strip()
    except ValueError:
        detail = ""

    clean_detail = SENSITIVE_TOKEN_RE.sub("[redacted]", detail)[:220]
    prefix = f"Email provider returned HTTP {resp.status_code}"
    if err_name:
        prefix = f"{prefix} ({err_name[:48]})"
    summary = f"{prefix}: {clean_detail}" if clean_detail else f"{prefix}."

    if resp.status_code == 403 and (
        "onboarding@resend.dev" in sender.lower()
        or "testing emails" in clean_detail.lower()
        or "domain" in clean_detail.lower()
        or not clean_detail
    ):
        summary = (
            f"{summary} Verify your sending domain in Resend and set EMAIL_FROM "
            f"(or RESEND_FROM_EMAIL) to an address on that verified domain."
        )
    return summary[:500]


def _send_via_resend(
    *,
    recipient_email: str,
    subject: str,
    html_body: str,
    text_body: str,
    max_retries: int,
) -> tuple[str, str | None, int, str | None]:
    """Send email through Resend REST API with bounded retries on transient errors.

    Returns (status, provider_message_id, attempts, safe_error_summary).
    Never returns 'accepted' unless Resend returns HTTP 2xx with a confirmed message id.
    """
    provider = (current_app.config.get("EMAIL_PROVIDER") or "disabled").strip().lower()
    api_key = (current_app.config.get("RESEND_API_KEY") or "").strip()
    sender = (
        current_app.config.get("EMAIL_FROM")
        or current_app.config.get("RESEND_FROM_EMAIL")
        or "LIFEGRID Emergency Ops <notifications@lifegrid.local>"
    ).strip()
    reply_to = (current_app.config.get("EMAIL_REPLY_TO") or "").strip()

    if provider != "resend" or not api_key or api_key in PLACEHOLDER_API_KEYS:
        return ("skipped", None, 0, "Email provider disabled or API key not configured.")

    payload: dict = {
        "from": sender,
        "to": [recipient_email],
        "subject": subject,
        "html": html_body,
        "text": text_body,
    }
    if reply_to:
        payload["reply_to"] = reply_to

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    total_attempts = max(1, int(max_retries) + 1)
    attempts_made = 0
    last_error = "Email delivery failed."

    for attempt in range(1, total_attempts + 1):
        attempts_made = attempt
        try:
            resp = requests.post(
                RESEND_ENDPOINT,
                headers=headers,
                json=payload,
                timeout=10,
            )
            if 200 <= resp.status_code < 300:
                try:
                    data = resp.json()
                except ValueError:
                    data = {}
                msg_id = str(data.get("id") or "").strip() or None
                if msg_id:
                    return ("accepted", msg_id, attempt, None)
                last_error = "Email provider returned 2xx without message confirmation id."
                break

            # Retry only on transient rate limit / server errors
            last_error = _extract_resend_error_detail(resp, sender)
            if resp.status_code not in {429, 500, 502, 503, 504}:
                break
        except requests.RequestException as exc:
            last_error = f"Network error during email delivery: {type(exc).__name__}"

        if attempt < total_attempts and not current_app.config.get("TESTING"):
            time.sleep(0.25 * attempt)

    return ("failed", None, attempts_made, last_error)


def dispatch_email_notification(
    *,
    dedup_key: str,
    event_type: str,
    recipient_email: str | None,
    subject: str,
    html_body: str,
    text_body: str,
    reference_code: str | None = None,
) -> dict | None:
    """Safely send an email notification with deduplication and persistent delivery logging.

    Failures are logged and persisted in email_delivery_logs without raising into API flows.
    """
    clean_email = (recipient_email or "").strip().lower()
    if not clean_email or "@" not in clean_email:
        return None

    try:
        existing = EmailDeliveryLog.query.filter_by(dedup_key=dedup_key).first()
        if existing and existing.status == "accepted":
            return existing.to_dict()

        retry_attempts = int(current_app.config.get("EMAIL_RETRY_ATTEMPTS", 2))
        provider_name = (current_app.config.get("EMAIL_PROVIDER") or "disabled").strip().lower()

        if existing is None:
            log_row = EmailDeliveryLog(
                dedup_key=dedup_key[:160],
                event_type=event_type[:64],
                recipient_email=clean_email[:255],
                subject=subject[:255],
                reference_code=reference_code[:64] if reference_code else None,
                provider=provider_name[:32],
                status="pending",
                attempts=0,
            )
            db.session.add(log_row)
            db.session.flush()
        else:
            log_row = existing

        status, msg_id, attempts, err_summary = _send_via_resend(
            recipient_email=clean_email,
            subject=subject[:255],
            html_body=html_body,
            text_body=text_body,
            max_retries=retry_attempts,
        )

        log_row.provider = provider_name[:32]
        log_row.provider_message_id = msg_id
        log_row.status = status
        log_row.attempts = log_row.attempts + attempts
        log_row.error_summary = err_summary

        db.session.commit()
        if status == "failed":
            logger.warning(
                "Email notification failed for event=%s ref=%s: %s",
                event_type,
                reference_code or "-",
                err_summary,
            )
        return log_row.to_dict()
    except Exception as exc:
        db.session.rollback()
        logger.warning(
            "Email notification pipeline error for event=%s: %s",
            event_type,
            type(exc).__name__,
        )
        return None


def send_incident_submitted_citizen_email(incident: Incident, citizen: User | None) -> None:
    if not citizen or not citizen.email:
        return
    subject = f"[LIFEGRID] Incident Report Received — {incident.reference_code}"
    details = [
        ("Title", incident.title),
        ("Category", incident.category.replace("_", " ").title()),
        ("Severity", incident.severity.upper()),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Location", incident.address),
        ("Verification Status", incident.verification_status.upper()),
    ]
    text_body = (
        f"Hello {citizen.full_name},\n\n"
        f"Your incident report ({incident.reference_code}) has been recorded for coordinator review.\n"
        f"Title: {incident.title}\nDistrict: {incident.district} ({incident.ward})\n"
        f"Status: {incident.status} (verification: {incident.verification_status}).\n"
    )
    html_body = _render_email_html(
        badge="Citizen Report Confirmation",
        headline="Incident Report Submitted Successfully",
        intro=f"Hello {citizen.full_name}, we have logged your emergency report and notified district coordinators.",
        reference_code=incident.reference_code,
        details=details,
        footer_note="If this is an immediate life-threatening emergency, please also dial 112 or 108 directly.",
    )
    dispatch_email_notification(
        dedup_key=f"inc_submitted_citizen:{incident.id}:{citizen.id}",
        event_type="incident_submitted_citizen",
        recipient_email=citizen.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_new_incident_admin_emails(incident: Incident, admins: Iterable[User]) -> None:
    for admin in admins:
        if not is_authorized_admin(admin) or not admin.email:
            continue
        subject = f"[LIFEGRID SEOC Alert] New {incident.severity.upper()} Incident {incident.reference_code}"
        details = [
            ("Reference", incident.reference_code),
            ("Title", incident.title),
            ("Severity", incident.severity.upper()),
            ("Category", incident.category.replace("_", " ").title()),
            ("District & Ward", f"{incident.district} · {incident.ward}"),
            ("Coordinates", f"{incident.latitude:.5f}, {incident.longitude:.5f}"),
            ("Affected People (Est.)", str(incident.affected_people)),
        ]
        text_body = (
            f"Admin Alert: New {incident.severity.upper()} incident {incident.reference_code} "
            f"reported in {incident.district} ({incident.ward}). Pending coordinator verification."
        )
        html_body = _render_email_html(
            badge="Admin Triage Alert",
            headline=f"New {incident.severity.upper()} Incident Pending Verification",
            intro=f"A new incident report has been submitted by {incident.reported_by} and requires SEOC coordinator verification.",
            reference_code=incident.reference_code,
            details=details,
            footer_note="Open the Admin Command Centre to verify, reject, or dispatch a responder.",
        )
        dispatch_email_notification(
            dedup_key=f"inc_submitted_admin:{incident.id}:{admin.id}",
            event_type="incident_submitted_admin",
            recipient_email=admin.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
            reference_code=incident.reference_code,
        )


def send_incident_verification_email(incident: Incident, reporter: User | None) -> None:
    if not reporter or not reporter.email:
        return
    ver_status = incident.verification_status.capitalize()
    subject = f"[LIFEGRID] Incident {incident.reference_code} {ver_status}"
    details = [
        ("Verification Decision", ver_status),
        ("Operational Status", incident.status.replace("_", " ").title()),
        ("Severity", incident.severity.upper()),
        ("Coordinator Note", incident.verification_note or "Reviewed by SEOC coordinator."),
    ]
    text_body = (
        f"Your incident {incident.reference_code} has been marked {ver_status}. "
        f"Note: {incident.verification_note or ''}"
    )
    html_body = _render_email_html(
        badge="Verification Update",
        headline=f"Incident Report {ver_status}",
        intro=f"Hello {reporter.full_name}, an SEOC coordinator has completed verification for your report.",
        reference_code=incident.reference_code,
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"inc_verify:{incident.id}:{incident.verification_status}",
        event_type="incident_verification",
        recipient_email=reporter.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_incident_status_update_email(
    incident: Incident,
    reporter: User | None,
    *,
    note: str,
    timeline_entry_id: str | None = None,
) -> None:
    if not reporter or not reporter.email:
        return
    readable_status = incident.status.replace("_", " ").title()
    subject = f"[LIFEGRID] {incident.reference_code} Status: {readable_status}"
    details = [
        ("Current Status", readable_status),
        ("Assigned Unit", incident.assigned_unit_name or "Pending Assignment"),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Update Note", note),
    ]
    text_body = (
        f"Update for incident {incident.reference_code}: Status is now {readable_status}. Note: {note}"
    )
    html_body = _render_email_html(
        badge="Incident Status Update",
        headline=f"Response Status Updated to {readable_status}",
        intro=f"Hello {reporter.full_name}, there is a new operational update on your reported incident.",
        reference_code=incident.reference_code,
        details=details,
    )
    dedup = (
        f"inc_status:{incident.id}:{timeline_entry_id}"
        if timeline_entry_id
        else f"inc_status:{incident.id}:{incident.status}"
    )
    dispatch_email_notification(
        dedup_key=dedup,
        event_type="incident_status_update",
        recipient_email=reporter.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_incident_resolved_email(incident: Incident, reporter: User | None, *, note: str) -> None:
    if not reporter or not reporter.email:
        return
    subject = f"[LIFEGRID] Incident Resolved — {incident.reference_code}"
    details = [
        ("Title", incident.title),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Assigned Responder", incident.assigned_unit_name or "SEOC Field Team"),
        ("Resolution Note", note),
    ]
    text_body = (
        f"Incident {incident.reference_code} ({incident.title}) has been marked RESOLVED. Note: {note}"
    )
    html_body = _render_email_html(
        badge="Resolution Confirmation",
        headline="Incident Marked as Resolved",
        intro=f"Hello {reporter.full_name}, field responders have confirmed completion and resolution for this incident.",
        reference_code=incident.reference_code,
        details=details,
        footer_note="If the hazard persists or requires follow-up assistance, please submit a new incident report.",
    )
    dispatch_email_notification(
        dedup_key=f"inc_resolved:{incident.id}",
        event_type="incident_resolved",
        recipient_email=reporter.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_volunteer_assignment_email(
    incident: Incident, volunteer: VolunteerProfile, volunteer_user: User | None
) -> None:
    if not volunteer_user or not volunteer_user.email:
        return
    subject = f"[LIFEGRID Dispatch] Mission Assigned — {incident.reference_code}"
    details = [
        ("Assigned Unit", f"{volunteer.full_name} ({volunteer.call_sign})"),
        ("Incident", incident.title),
        ("Severity", incident.severity.upper()),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Address", incident.address),
        ("Exact Coordinates", f"{incident.latitude:.5f}, {incident.longitude:.5f}"),
        ("Reporter Contact", f"{incident.reported_by} ({incident.reporter_phone})"),
    ]
    text_body = (
        f"Mission assigned ({incident.reference_code}): {incident.title} at {incident.address}, "
        f"{incident.district} ({incident.latitude:.5f}, {incident.longitude:.5f})."
    )
    html_body = _render_email_html(
        badge="Volunteer Mission Assignment",
        headline="New Field Dispatch Assignment",
        intro=f"Responder {volunteer.full_name} ({volunteer.call_sign}), you have been assigned to an active emergency incident.",
        reference_code=incident.reference_code,
        details=details,
        footer_note="Open the Volunteer Operations Dashboard to log arrival and milestone updates.",
    )
    dispatch_email_notification(
        dedup_key=f"vol_assign:{incident.id}:{volunteer.id}",
        event_type="volunteer_assignment",
        recipient_email=volunteer_user.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_volunteer_dispatch_update_email(
    incident: Incident,
    volunteer: VolunteerProfile | None,
    volunteer_user: User | None,
    *,
    note: str,
    timeline_entry_id: str,
) -> None:
    """Notify the currently assigned volunteer when a coordinator updates mission status or instructions."""
    if not volunteer_user or not volunteer_user.email or not volunteer_user.is_active:
        return
    unit_label = (
        f"{volunteer.full_name} ({volunteer.call_sign})"
        if volunteer
        else volunteer_user.full_name
    )
    readable_status = incident.status.replace("_", " ").title()
    subject = f"[LIFEGRID Dispatch Update] {incident.reference_code} — {readable_status}"
    details = [
        ("Assigned Unit", unit_label),
        ("Incident", incident.title),
        ("Updated Status", readable_status),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Coordinator Note", note),
    ]
    text_body = (
        f"Dispatch update for {incident.reference_code}: status is now {readable_status}. "
        f"Note: {note}"
    )
    html_body = _render_email_html(
        badge="Dispatch Coordination Update",
        headline=f"Mission Update: {readable_status}",
        intro=f"Hello {volunteer_user.full_name}, coordinator instructions were updated for your active mission.",
        reference_code=incident.reference_code,
        details=details,
        footer_note="Open Volunteer Operations in LIFEGRID to review the updated instructions.",
    )
    dispatch_email_notification(
        dedup_key=f"vol_dispatch_update:{incident.id}:{timeline_entry_id}:{volunteer_user.id}",
        event_type="volunteer_dispatch_update",
        recipient_email=volunteer_user.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_resource_request_status_email(
    resource_request: ResourceRequest,
    requester: User | None,
    *,
    incident_reference: str | None = None,
) -> None:
    if not requester or not requester.email:
        return
    readable_status = resource_request.status.capitalize()
    subject = f"[LIFEGRID Supplies] Resource Request {readable_status}: {resource_request.sku}"
    details = [
        ("SKU & Item", f"{resource_request.sku} — {resource_request.item_name}"),
        ("Quantity Requested", str(resource_request.quantity_requested)),
        ("Target District", resource_request.target_district),
        ("Request Status", readable_status),
        ("Coordinator Notes", resource_request.notes or "Reviewed by logistics coordinator."),
    ]
    text_body = (
        f"Your resource request for {resource_request.quantity_requested}x {resource_request.item_name} "
        f"({resource_request.target_district}) is now {readable_status}."
    )
    html_body = _render_email_html(
        badge="Relief Logistics Update",
        headline=f"Resource Request {readable_status}",
        intro=f"Hello {requester.full_name}, your relief supply request has been updated by depot coordination.",
        reference_code=incident_reference,
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"res_req:{resource_request.id}:{resource_request.status}",
        event_type="resource_request_status",
        recipient_email=requester.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident_reference,
    )


def send_registration_welcome_email(user: User) -> None:
    if not user or not user.email:
        return
    subject = "[LIFEGRID] Welcome to LIFEGRID Emergency Coordination"
    details = [
        ("Account Name", user.full_name),
        ("Assigned Role", user.role.capitalize()),
        ("Primary District", f"{user.district}, {user.state}"),
        ("Preferred Language", user.preferred_language.upper()),
    ]
    text_body = (
        f"Welcome to LIFEGRID AI, {user.full_name}. Your {user.role} account for {user.district} is active."
    )
    html_body = _render_email_html(
        badge="Account Welcome",
        headline="Welcome to LIFEGRID AI",
        intro=f"Hello {user.full_name}, your account has been registered on the LIFEGRID Emergency Response & Coordination Platform.",
        details=details,
        footer_note="If you did not create this account, contact your district administrator immediately.",
    )
    dispatch_email_notification(
        dedup_key=f"auth_welcome:{user.id}",
        event_type="auth_welcome",
        recipient_email=user.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )


def send_account_security_email(
    user: User, *, event_note: str, dedup_suffix: str
) -> None:
    if not user or not user.email:
        return
    subject = "[LIFEGRID Security] Account Settings or Access Updated"
    details = [
        ("Account", user.email),
        ("Role", user.role.capitalize()),
        ("Status", "Active" if user.is_active else "Disabled"),
        ("Security Notice", event_note),
    ]
    text_body = f"Security notice for {user.email}: {event_note}"
    html_body = _render_email_html(
        badge="Account Security Notice",
        headline="Account Access or Profile Updated",
        intro=f"Hello {user.full_name}, a security or account update was recorded on your LIFEGRID profile.",
        details=details,
        footer_note="If you did not authorize this change, notify an SEOC administrator immediately.",
    )
    dispatch_email_notification(
        dedup_key=f"auth_security:{user.id}:{dedup_suffix}",
        event_type="auth_security",
        recipient_email=user.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )


def send_volunteer_progress_admin_email(
    incident: Incident,
    volunteer: VolunteerProfile | None,
    admins: Iterable[User],
    *,
    note: str,
    timeline_entry_id: str,
) -> None:
    actor_label = (
        f"{volunteer.full_name} ({volunteer.call_sign})"
        if volunteer
        else "Assigned Volunteer"
    )
    readable_status = incident.status.replace("_", " ").title()
    for admin in admins:
        if not is_authorized_admin(admin) or not admin.email:
            continue
        subject = f"[LIFEGRID Field Update] {incident.reference_code} — {readable_status}"
        details = [
            ("Responder", actor_label),
            ("Incident", incident.title),
            ("Updated Status", readable_status),
            ("District", incident.district),
            ("Field Note", note),
        ]
        text_body = (
            f"Responder {actor_label} updated {incident.reference_code} to {readable_status}. Note: {note}"
        )
        html_body = _render_email_html(
            badge="Volunteer Progress Update",
            headline=f"Field Unit Update: {readable_status}",
            intro=f"{actor_label} logged a mission progress update for incident {incident.reference_code}.",
            reference_code=incident.reference_code,
            details=details,
        )
        dispatch_email_notification(
            dedup_key=f"vol_progress:{incident.id}:{timeline_entry_id}:{admin.id}",
            event_type="volunteer_progress_update",
            recipient_email=admin.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
            reference_code=incident.reference_code,
        )


def send_volunteer_completion_email(
    incident: Incident,
    volunteer: VolunteerProfile | None,
    volunteer_user: User | None,
) -> None:
    if not volunteer_user or not volunteer_user.email:
        return
    unit_label = f"{volunteer.full_name} ({volunteer.call_sign})" if volunteer else volunteer_user.full_name
    subject = f"[LIFEGRID] Mission Completed — {incident.reference_code}"
    details = [
        ("Responder Unit", unit_label),
        ("Incident", incident.title),
        ("District & Ward", f"{incident.district} · {incident.ward}"),
        ("Completed Missions", str(volunteer.completed_missions if volunteer else 1)),
    ]
    text_body = (
        f"Completion confirmed for {incident.reference_code}. Thank you, {unit_label}."
    )
    html_body = _render_email_html(
        badge="Mission Completion Confirmed",
        headline="Field Operation Marked Completed",
        intro=f"Thank you {volunteer_user.full_name}, mission completion for {incident.reference_code} has been recorded.",
        reference_code=incident.reference_code,
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"vol_complete:{incident.id}:{volunteer_user.id}",
        event_type="volunteer_completion",
        recipient_email=volunteer_user.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident.reference_code,
    )


def send_resource_request_confirmation_email(
    resource_request: ResourceRequest,
    requester: User | None,
    *,
    incident_reference: str | None = None,
) -> None:
    if not requester or not requester.email:
        return
    subject = f"[LIFEGRID Supplies] Resource Request Submitted — {resource_request.sku}"
    details = [
        ("Item & SKU", f"{resource_request.item_name} ({resource_request.sku})"),
        ("Quantity Requested", str(resource_request.quantity_requested)),
        ("Target District", resource_request.target_district),
        ("Urgency", resource_request.urgency.upper()),
        ("Status", resource_request.status.upper()),
    ]
    text_body = (
        f"Your supply request for {resource_request.quantity_requested}x {resource_request.item_name} "
        f"({resource_request.target_district}) has been submitted for coordinator review."
    )
    html_body = _render_email_html(
        badge="Resource Request Confirmation",
        headline="Relief Resource Request Received",
        intro=f"Hello {requester.full_name}, your supply request is logged and awaiting logistics review.",
        reference_code=incident_reference,
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"res_req_created_user:{resource_request.id}",
        event_type="resource_request_confirmation",
        recipient_email=requester.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=incident_reference,
    )


def send_admin_resource_request_alert(
    resource_request: ResourceRequest,
    requester: User | None,
    admins: Iterable[User],
    *,
    incident_reference: str | None = None,
) -> None:
    requester_name = requester.full_name if requester else "Field User"
    for admin in admins:
        if not is_authorized_admin(admin) or not admin.email:
            continue
        subject = f"[LIFEGRID Logistics Alert] {resource_request.urgency.upper()} Resource Request ({resource_request.target_district})"
        details = [
            ("Requested By", requester_name),
            ("Item & SKU", f"{resource_request.item_name} ({resource_request.sku})"),
            ("Quantity", str(resource_request.quantity_requested)),
            ("Target District", resource_request.target_district),
            ("Urgency", resource_request.urgency.upper()),
        ]
        text_body = (
            f"Admin Alert: {requester_name} requested {resource_request.quantity_requested}x "
            f"{resource_request.item_name} for {resource_request.target_district}."
        )
        html_body = _render_email_html(
            badge="Admin Resource Alert",
            headline="New Relief Supply Request Pending Review",
            intro=f"{requester_name} submitted a {resource_request.urgency} priority supply request.",
            reference_code=incident_reference,
            details=details,
        )
        dispatch_email_notification(
            dedup_key=f"res_req_created_admin:{resource_request.id}:{admin.id}",
            event_type="resource_request_admin_alert",
            recipient_email=admin.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
            reference_code=incident_reference,
        )


def send_resource_allocation_email(
    *,
    allocation_id: str,
    hub_name: str,
    sku: str,
    quantity: int,
    unit: str,
    target_district: str,
    admins: Iterable[User],
    incident_reference: str | None = None,
    delivery_location: str | None = None,
    assigned_volunteer: VolunteerProfile | None = None,
    assigned_volunteer_user: User | None = None,
) -> None:
    details = [
        ("Source Depot", hub_name),
        ("Item SKU", sku),
        ("Quantity Dispatched", f"{quantity} {unit}"),
        ("Target District", target_district),
    ]
    if delivery_location:
        details.append(("Delivery Location", delivery_location))
    if assigned_volunteer:
        details.append(
            ("Assigned Volunteer", f"{assigned_volunteer.full_name} ({assigned_volunteer.call_sign})")
        )

    for admin in admins:
        if not is_authorized_admin(admin) or not admin.email:
            continue
        subject = f"[LIFEGRID Depot] Allocated {quantity} {unit} ({sku}) to {target_district}"
        text_body = (
            f"Stock allocated: {quantity} {unit} ({sku}) from {hub_name} dispatched to {target_district}."
        )
        html_body = _render_email_html(
            badge="Supply Allocation Dispatch",
            headline="Depot Inventory Allocated",
            intro=f"Logistics dispatch has been authorized from {hub_name} toward {target_district}.",
            reference_code=incident_reference,
            details=details,
        )
        dispatch_email_notification(
            dedup_key=f"res_alloc:{allocation_id}:{admin.id}",
            event_type="resource_allocation",
            recipient_email=admin.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
            reference_code=incident_reference,
        )

    if assigned_volunteer_user and assigned_volunteer_user.email and assigned_volunteer:
        subject = f"[LIFEGRID Delivery] Supply Distribution Assigned — {sku} to {target_district}"
        text_body = (
            f"Volunteer assignment: Deliver {quantity} {unit} ({sku}) from {hub_name} to {delivery_location or target_district}."
        )
        html_body = _render_email_html(
            badge="Volunteer Supply Delivery",
            headline="Relief Distribution Mission Assigned",
            intro=f"Hello {assigned_volunteer.full_name}, please coordinate collection from {hub_name}.",
            reference_code=incident_reference,
            details=details,
            footer_note="Open Volunteer & Resource Coordination to update delivery progress and upload proof.",
        )
        dispatch_email_notification(
            dedup_key=f"res_alloc_vol:{allocation_id}:{assigned_volunteer_user.id}",
            event_type="resource_allocation",
            recipient_email=assigned_volunteer_user.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
            reference_code=incident_reference,
        )


def send_resource_shortage_alert_email(
    *,
    hub_id: str,
    hub_name: str,
    district: str,
    sku: str,
    item_name: str,
    unit: str,
    quantity_available: int,
    minimum_threshold: int,
    admins: Iterable[User],
    dedup_suffix: str,
) -> None:
    severity_label = (
        "CRITICAL DEFICIT"
        if quantity_available < minimum_threshold * 0.6
        else "LOW STOCK"
    )
    for admin in admins:
        if not is_authorized_admin(admin) or not admin.email:
            continue
        subject = f"[LIFEGRID Shortage Alert] {severity_label}: {item_name} ({sku}) at {hub_name}"
        details = [
            ("Supply Depot", hub_name),
            ("District", district),
            ("Item & SKU", f"{item_name} ({sku})"),
            ("Remaining Stock", f"{quantity_available} {unit}"),
            ("Minimum Threshold", f"{minimum_threshold} {unit}"),
        ]
        text_body = (
            f"Shortage Alert ({severity_label}) at {hub_name} ({district}): "
            f"{item_name} ({sku}) has {quantity_available} {unit} left (threshold {minimum_threshold})."
        )
        html_body = _render_email_html(
            badge="Resource Shortage Alert",
            headline=f"{severity_label}: {item_name}",
            intro=f"Depot stock at {hub_name} has fallen below its operational threshold.",
            details=details,
            footer_note="Replenish depot stock or rebalance regional allocations in LIFEGRID Coordination.",
        )
        dispatch_email_notification(
            dedup_key=f"res_shortage:{hub_id}:{sku}:{dedup_suffix}:{admin.id}",
            event_type="resource_shortage_alert",
            recipient_email=admin.email,
            subject=subject,
            html_body=html_body,
            text_body=text_body,
        )


def send_story_like_email(
    *,
    story_id: str,
    story_caption: str,
    liker_id: str,
    liker_name: str,
    author: User | None,
) -> None:
    if not author or not author.email or author.id == liker_id:
        return
    subject = f"[LIFEGRID Community] {liker_name} appreciated your story"
    details = [
        ("Community Story", story_caption),
        ("Appreciated By", liker_name),
    ]
    text_body = f"{liker_name} liked your community success story '{story_caption}'."
    html_body = _render_email_html(
        badge="Community Story Appreciation",
        headline="Your Community Story Received a Like",
        intro=f"Hello {author.full_name}, {liker_name} liked your community story on LIFEGRID.",
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"story_like:{story_id}:{liker_id}",
        event_type="community_story_like",
        recipient_email=author.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )


def send_story_comment_email(
    *,
    story_id: str,
    comment_id: str,
    story_caption: str,
    commenter_name: str,
    comment_preview: str,
    recipient: User | None,
    is_reply: bool = False,
) -> None:
    if not recipient or not recipient.email:
        return
    action_label = "replied to your comment" if is_reply else "commented on your story"
    subject = f"[LIFEGRID Community] {commenter_name} {action_label}"
    details = [
        ("Community Story", story_caption),
        ("From", commenter_name),
        ("Comment", comment_preview[:180]),
    ]
    text_body = f"{commenter_name} {action_label} on '{story_caption}': {comment_preview[:180]}"
    html_body = _render_email_html(
        badge="Community Discussion",
        headline=f"New {'Reply' if is_reply else 'Comment'} on LIFEGRID Community Feed",
        intro=f"Hello {recipient.full_name}, {commenter_name} {action_label}.",
        details=details,
    )
    dispatch_email_notification(
        dedup_key=f"story_comment:{comment_id}:{recipient.id}",
        event_type="community_story_comment",
        recipient_email=recipient.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
    )


def send_recognition_award_email(
    *,
    recipient: User | None,
    headline: str,
    intro: str,
    details: list[tuple[str, str]],
    dedup_key: str,
    reference_code: str | None = None,
) -> None:
    if not recipient or not recipient.email:
        return
    subject = f"[LIFEGRID Recognition] {headline}"
    text_body = f"{headline} — {intro}"
    html_body = _render_email_html(
        badge="Responder Recognition & Badges",
        headline=headline,
        intro=intro,
        reference_code=reference_code,
        details=details,
        footer_note="Recognition points and badges reflect verified service contributions on LIFEGRID.",
    )
    dispatch_email_notification(
        dedup_key=dedup_key,
        event_type="recognition_award",
        recipient_email=recipient.email,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        reference_code=reference_code,
    )
