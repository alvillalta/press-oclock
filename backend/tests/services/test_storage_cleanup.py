import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel import Session, select

from app.models import AttachmentStage, MailStage, StorageCleanup
from app.services.storage_cleanup_service import StorageCleanupService
from tests.utils.fakes import FakeAttachmentStorage
from tests.utils.user import create_random_user

pytestmark = [pytest.mark.anyio, pytest.mark.usefixtures("empty_storage_cleanup_queue")]


async def test_storage_cleanup_isolates_poison_record(db: Session) -> None:
    good_path = "mails/cleanup/good"
    poison_path = "mails/cleanup/poison"
    db.add(StorageCleanup(storage_path=good_path))
    db.add(StorageCleanup(storage_path=poison_path))
    db.commit()
    storage = FakeAttachmentStorage(poison_paths={poison_path})

    cleaned_count = await StorageCleanupService(
        session=db,
        # El fake imita solo los métodos de AttachmentStorage que usa el servicio
        storage=storage,  # type: ignore[arg-type]
    ).process_pending()

    # El lote falla por el veneno, pero el buen registro se limpia igualmente en el fallback
    assert cleaned_count == 1
    assert storage.removed_paths == [good_path]
    db.expire_all()
    remaining = db.exec(select(StorageCleanup)).all()
    assert [record.storage_path for record in remaining] == [poison_path]
    assert remaining[0].attempt_count == 1
    assert remaining[0].last_error is not None


async def test_storage_cleanup_dead_letters_record_and_advances_queue(
    db: Session,
) -> None:
    poison_path = "mails/cleanup/poison"
    db.add(StorageCleanup(storage_path=poison_path))
    db.commit()
    storage = FakeAttachmentStorage(poison_paths={poison_path})
    service = StorageCleanupService(
        session=db,
        # El fake imita solo los métodos de AttachmentStorage que usa el servicio
        storage=storage,  # type: ignore[arg-type]
        max_attempts=3,
    )

    for _ in range(3):
        await service.process_pending()

    db.expire_all()
    poison_record = db.exec(
        select(StorageCleanup).where(StorageCleanup.storage_path == poison_path)
    ).first()
    assert poison_record is not None
    assert poison_record.attempt_count == 3
    assert poison_record.last_error is not None

    # Al llegar al cap, el registro deja de seleccionarse y la cola avanza
    other_path = "mails/cleanup/other"
    db.add(StorageCleanup(storage_path=other_path))
    db.commit()

    cleaned_count = await service.process_pending()
    assert cleaned_count == 1
    assert other_path in storage.removed_paths
    db.expire_all()
    remaining = db.exec(select(StorageCleanup)).all()
    assert [record.storage_path for record in remaining] == [poison_path]


async def test_storage_cleanup_retries_per_record_when_batch_fails(
    db: Session,
) -> None:
    paths = ["mails/cleanup/a", "mails/cleanup/b"]
    for path in paths:
        db.add(StorageCleanup(storage_path=path))
    db.commit()
    storage = FakeAttachmentStorage(fail_batch=True)

    cleaned_count = await StorageCleanupService(
        session=db,
        # El fake imita solo los métodos de AttachmentStorage que usa el servicio
        storage=storage,  # type: ignore[arg-type]
    ).process_pending()

    # Si el lote falla pero cada registro por separado funciona, no se marca ningún intento
    assert cleaned_count == len(paths)
    assert sorted(storage.removed_paths) == sorted(paths)
    db.expire_all()
    assert db.exec(select(StorageCleanup)).all() == []


async def test_storage_cleanup_continues_after_failed_batch(db: Session) -> None:
    poison_path = "mails/cleanup/poison"
    good_paths = [
        "mails/cleanup/good-0",
        "mails/cleanup/good-1",
        "mails/cleanup/good-2",
    ]
    base_time = datetime(2026, 1, 1, tzinfo=UTC)
    # El veneno es el más antiguo; los buenos van después (created_at explícito para ordenar)
    db.add(StorageCleanup(storage_path=poison_path, created_at=base_time))
    for offset, path in enumerate(good_paths, start=1):
        db.add(
            StorageCleanup(
                storage_path=path, created_at=base_time + timedelta(seconds=offset)
            )
        )
    db.commit()
    storage = FakeAttachmentStorage(poison_paths={poison_path})
    service = StorageCleanupService(
        session=db,
        # El fake imita solo los métodos de AttachmentStorage que usa el servicio
        storage=storage,  # type: ignore[arg-type]
        limit=2,
    )

    cleaned_count = await service.process_pending()

    # El fallo del primer lote no corta la corrida: los buenos de lotes posteriores se limpian igual
    assert cleaned_count == len(good_paths)
    assert sorted(storage.removed_paths) == sorted(good_paths)
    db.expire_all()
    remaining = db.exec(select(StorageCleanup)).all()
    assert [record.storage_path for record in remaining] == [poison_path]
    # El veneno cuenta un único intento por corrida (no tres dentro de la misma)
    assert remaining[0].attempt_count == 1


async def test_expired_mail_stage_removes_staged_object(db: Session) -> None:
    user = create_random_user(db)
    assert user.id is not None
    storage_path = "mails/staging/expired-file"
    stage = MailStage(
        external_id=f"exp-{uuid.uuid4().hex[:12]}",
        user_id=user.id,
        sender_email="sender@example.com",
        received_at=datetime.now(UTC),
        status="receiving",
        created_at=datetime.now(UTC) - timedelta(days=2),
    )
    db.add(stage)
    db.flush()
    db.add(
        AttachmentStage(
            mail_stage_id=stage.id,
            external_id="attachment-1",
            filename="old.pdf",
            mime_type="application/pdf",
            size_bytes=100,
            status="stored",
            storage_path=storage_path,
        )
    )
    db.commit()
    storage = FakeAttachmentStorage()
    # El fake imita solo los métodos de AttachmentStorage que usa el servicio
    service = StorageCleanupService(session=db, storage=storage)  # type: ignore[arg-type]

    expired_count = await service.cleanup_expired_ingestions()
    cleanup_count = await service.process_pending()

    assert expired_count == 1
    assert cleanup_count == 1
    assert storage.removed_paths == [storage_path]
    db.expire_all()
    assert db.get(MailStage, stage.id) is None
    assert (
        db.exec(
            select(AttachmentStage).where(AttachmentStage.mail_stage_id == stage.id)
        ).all()
        == []
    )
