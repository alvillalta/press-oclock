import uuid

import pytest
from sqlmodel import Session

from app.extraction.attachment_processing import AttachmentProcessingService
from tests.utils.mail import create_random_mail


@pytest.mark.anyio
async def test_attachment_processing_skips_mail_without_attachments(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mail = create_random_mail(db)

    async def process_attachment_must_not_run(
        _self: AttachmentProcessingService,
        *,
        attachment_id: uuid.UUID,  # noqa: ARG001
    ) -> None:
        raise AssertionError("A mail without attachments should not process files")

    monkeypatch.setattr(
        AttachmentProcessingService,
        "process_attachment",
        process_attachment_must_not_run,
    )

    await AttachmentProcessingService(session=db).process_mail_attachments(
        mail_id=mail.id
    )
