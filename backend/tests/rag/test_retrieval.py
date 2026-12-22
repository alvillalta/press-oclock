from sqlmodel import Session, select

from app import crud
from app.core.config import settings
from app.models import Chunk, ChunkCreate
from app.rag.augmentation import AugmentationService
from app.rag.retrieval import RetrievalService
from tests.utils.mail import create_random_mail
from tests.utils.user import create_random_user


def test_retrieval_and_expansion_are_scoped_to_source_owner(db: Session) -> None:
    first_user = create_random_user(db)
    second_user = create_random_user(db)
    assert first_user.id is not None
    assert second_user.id is not None

    first_mail = create_random_mail(db, user_id=first_user.id, body=None)
    second_mail = create_random_mail(db, user_id=second_user.id, body=None)
    embedding = [1.0] + [0.0] * (settings.EMBEDDING_DIMENSIONS - 1)

    for mail in (first_mail, second_mail):
        crud.create_chunks(
            session=db,
            source_id=mail.source_id,
            chunks_in=[
                ChunkCreate(
                    content="User-scoped chunk.",
                    position=1,
                    embedding=embedding,
                )
            ],
        )

    first_user_chunks = RetrievalService(chunks_limit=10).retrieve_chunks(
        session=db,
        embedded_question=embedding,
        user_id=first_user.id,
    )
    assert {chunk.source_id for chunk in first_user_chunks} == {first_mail.source_id}

    second_user_chunk = db.exec(
        select(Chunk).where(Chunk.source_id == second_mail.source_id)
    ).one()
    assert (
        AugmentationService(chunks_range=1).augment_chunks(
            session=db,
            similar_chunks=[second_user_chunk],
            user_id=first_user.id,
        )
        == []
    )
