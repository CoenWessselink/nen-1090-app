"""Only for the separate, disposable loopback browser fixture. Run via uvicorn."""
from datetime import datetime, timedelta, timezone
from json import dumps
import os
from pathlib import Path
from uuid import uuid4

import requests
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

url = os.environ["WELD_E2E_TEST_DATABASE_URL"]
target = make_url(url)
if not (os.environ.get("ENV") == "ci" and os.environ.get("WELD_E2E_ALLOW_MUTATIONS") == "1"
        and os.environ["DATABASE_URL"] == url and target.host in {"localhost", "127.0.0.1"}
        and target.drivername.startswith("postgresql") and target.database.startswith("weld_e2e_login")):
    raise RuntimeError("Only a dedicated local weld_e2e_login fixture is allowed")

outbox = Path(os.environ["WELD_E2E_MAIL_DIR"])
if not outbox.is_absolute() or outbox.resolve().is_relative_to(Path.cwd()) or outbox.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
    raise RuntimeError("Use a private temporary directory outside the API checkout")
outbox.mkdir(mode=0o700, exist_ok=True)
if any(outbox.iterdir()):
    raise RuntimeError('Start with an empty fixture directory')
os.environ["RESEND_API_KEY"] = "local-e2e-fixture-only"

from app.services import notification_delivery
from app.db.models import Tenant, TenantUser, User
from app.core.security import hash_password
from scripts.seed_quality_e2e import identifier, TEST_PASSWORD


class FixtureTransport:
    # Replace just the email service's transport before importing the application.
    # No provider request, real credential or mailbox is used.
    RequestException = requests.RequestException

    @staticmethod
    def post(url, *, headers, json, timeout):
        allowed = {"e2e-recipient@example.com", "e2e-admin@example.com", "e2e-inspector@example.com"}
        if url != notification_delivery.RESEND_API_URL or not set(json["to"]) <= allowed:
            raise requests.RequestException("Non-fixture delivery refused")
        receipt = str(uuid4())
        target = outbox / (receipt + ".json")
        temporary = target.with_suffix(".tmp")
        temporary.write_text(dumps({"to": json["to"], "text": json["text"], "subject": json["subject"]}), encoding="utf-8")
        temporary.replace(target)
        response = requests.Response()
        response.status_code = 200
        response._content = dumps({"id": receipt}).encode()
        return response


notification_delivery.requests = FixtureTransport
from app.main import app  # noqa: E402,F401


def add_recipient():
    engine = create_engine(url)
    try:
        with Session(engine) as db, db.begin():
            if not db.get(Tenant, identifier(100)) or db.get(Tenant, identifier(100)).name != "quality-e2e":
                raise RuntimeError("Run scripts.seed_quality_e2e on the empty fixture first")
            if db.get(User, identifier(7777)):
                return
            user = User(id=identifier(7777), email="e2e-recipient@example.com", name="E2E Guest",
                        hashed_password=hash_password(TEST_PASSWORD), is_active=True)
            db.add(user)
            for number, name in [(7701, "alpha"), (7702, "beta")]:
                tenant = Tenant(id=identifier(number), name="e2e-" + name,
                                display_name="E2E " + name.title(), plan="professional",
                                status="active", access_mode="full_access", seats=5)
                # Beta is an active free trial, without a subscription or a source-company seat.
                if name == "beta":
                    tenant.plan = "trial"
                    tenant.status = "trial"
                    tenant.trial_ends_at = datetime.now(timezone.utc) + timedelta(days=14)
                db.add(tenant)
                db.flush()
                db.add(TenantUser(tenant_id=tenant.id, user_id=user.id, role="viewer"))
    finally:
        engine.dispose()


add_recipient()
