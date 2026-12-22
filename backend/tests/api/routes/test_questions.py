import uuid

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app import crud
from app.core.config import settings
from app.models import Question, User, UserCreate
from app.rag.embedding import EmbeddingResponseError
from tests.utils.user import create_random_user, user_authentication_headers
from tests.utils.utils import random_email, random_lower_string


def create_question(db: Session, user_id: uuid.UUID) -> Question:
    question = Question(
        question="What is in my inbox?",
        answer="There are several messages.",
        user_id=user_id,
    )
    db.add(question)
    db.commit()
    db.refresh(question)
    return question


def get_normal_user(db: Session) -> User:
    user = crud.get_user_by_email(session=db, email=settings.EMAIL_TEST_USER)
    assert user is not None
    return user


def test_delete_own_question_removes_it_from_storage_and_reads(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    db: Session,
) -> None:
    question = create_question(db, get_normal_user(db).id)
    question_id = question.id

    response = client.delete(
        f"{settings.API_STR}/questions/{question_id}",
        headers=normal_user_token_headers,
    )

    assert response.status_code == 200
    assert response.json() == {"message": "Pregunta eliminada correctamente"}
    db.expire_all()
    assert db.get(Question, question_id) is None

    read_response = client.get(
        f"{settings.API_STR}/questions/{question_id}",
        headers=normal_user_token_headers,
    )
    assert read_response.status_code == 404

    list_response = client.get(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
    )
    assert list_response.status_code == 200
    assert all(item["id"] != str(question_id) for item in list_response.json()["data"])


def test_read_questions_pages_without_overlap(client: TestClient, db: Session) -> None:
    password = random_lower_string()
    user = crud.create_user(
        session=db, user_create=UserCreate(email=random_email(), password=password)
    )
    headers = user_authentication_headers(
        client=client, email=user.email, password=password
    )
    items = [create_question(db, user.id) for _ in range(3)]
    # Los elementos de otro usuario no cuentan en el total
    create_question(db, create_random_user(db).id)
    # Misma fecha en todos: el orden lo decide el id
    created_at = items[0].created_at
    for item in items:
        item.created_at = created_at
    db.add_all(items)
    db.commit()
    expected_ids = sorted((str(item.id) for item in items), reverse=True)

    pages = [
        client.get(
            f"{settings.API_STR}/questions/",
            headers=headers,
            params={"skip": skip, "limit": 2},
        ).json()
        for skip in (0, 2)
    ]

    assert [page["count"] for page in pages] == [3, 3]
    ids = [item["id"] for page in pages for item in page["data"]]
    assert ids == expected_ids


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 51}, {"skip": -1}])
def test_read_questions_rejects_out_of_range_pagination(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    params: dict[str, int],
) -> None:
    response = client.get(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
        params=params,
    )

    assert response.status_code == 422


def test_read_question_returns_typed_citations(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    db: Session,
) -> None:
    citation = {
        "source_id": str(uuid.uuid4()),
        "origin": "mail",
        "content": "Invoice attached.",
        "details": {
            "mail_id": str(uuid.uuid4()),
            "subject": "Invoice",
            "sender_name": "Ana García",
            "sender_email": "ana@example.com",
            "received_at": "2026-11-20T10:00:00Z",
        },
    }
    question = Question(
        question="What is in my inbox?",
        answer="There is an invoice.",
        citations=[citation],
        user_id=get_normal_user(db).id,
    )
    db.add(question)
    db.commit()
    db.refresh(question)

    response = client.get(
        f"{settings.API_STR}/questions/{question.id}",
        headers=normal_user_token_headers,
    )

    assert response.status_code == 200
    assert response.json()["citations"] == [citation]


def test_delete_question_not_found(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
) -> None:
    response = client.delete(
        f"{settings.API_STR}/questions/{uuid.uuid4()}",
        headers=normal_user_token_headers,
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Pregunta no encontrada"}


@pytest.mark.parametrize("method", ["GET", "DELETE"])
def test_another_users_question_is_forbidden(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    db: Session,
    method: str,
) -> None:
    owner = create_random_user(db)
    question = create_question(db, owner.id)

    response = client.request(
        method,
        f"{settings.API_STR}/questions/{question.id}",
        headers=normal_user_token_headers,
    )

    assert response.status_code == 403
    assert response.json() == {"detail": "No tienes permisos suficientes"}
    db.expire_all()
    assert db.get(Question, question.id) is not None


def test_create_question_embedding_mismatch_returns_502(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    received_questions: list[str] = []

    class FailingRagService:
        def __init__(self, session: object) -> None:
            self.session = session

        async def rag_answer(self, *, question_in: str, user_id: uuid.UUID) -> None:
            received_questions.append(question_in)
            raise EmbeddingResponseError(
                "Expected an embedding with 1536 dimensions, got 3."
            )

    monkeypatch.setattr("app.api.routes.questions.RagService", FailingRagService)

    response = client.post(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
        json={"question": "  What is in my inbox?  "},
    )

    # Respuesta de embeddings incompatible: 502 (no 500)
    assert response.status_code == 502
    # El texto llega desde el cuerpo y ya sin los espacios de los extremos
    assert received_questions == ["What is in my inbox?"]


def test_create_question_accepts_question_at_max_length(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    received_questions: list[str] = []

    # Corta tras la validación: basta con saber que la pregunta llega al servicio
    class FailingRagService:
        def __init__(self, session: object) -> None:
            self.session = session

        async def rag_answer(self, *, question_in: str, user_id: uuid.UUID) -> None:
            received_questions.append(question_in)
            raise RuntimeError("Agent execution failed")

    monkeypatch.setattr("app.api.routes.questions.RagService", FailingRagService)
    question = "x" * 25000

    response = client.post(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
        json={"question": question},
    )

    assert response.status_code == 503
    assert received_questions == [question]


def test_create_question_rejects_question_over_max_length(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
) -> None:
    response = client.post(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
        json={"question": "x" * 25001},
    )

    assert response.status_code == 422


def test_create_question_rejects_question_in_query(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
) -> None:
    # La pregunta no debe viajar en la URL, que queda en los logs de acceso
    response = client.post(
        f"{settings.API_STR}/questions/",
        headers=normal_user_token_headers,
        params={"question": "What is in my inbox?"},
    )

    assert response.status_code == 422
