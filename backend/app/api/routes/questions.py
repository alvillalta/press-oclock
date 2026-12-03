import uuid

from fastapi import APIRouter, HTTPException
from sqlmodel import col, func, select

from app import crud
from app.api.deps import (
    MAX_PAGE_SIZE,
    CurrentUser,
    LimitParam,
    SessionDep,
    SkipParam,
)
from app.core.logging import get_logger
from app.models import (
    Message,
    Question,
    QuestionBase,
    QuestionPublic,
    QuestionsPublic,
)
from app.rag.embedding import EmbeddingResponseError
from app.services.rag_service import RagService

router = APIRouter(prefix="/questions", tags=["questions"])

logger = get_logger(__name__)


@router.get("/", response_model=QuestionsPublic)
def read_questions(
    session: SessionDep,
    current_user: CurrentUser,
    skip: SkipParam = 0,
    limit: LimitParam = MAX_PAGE_SIZE,
) -> QuestionsPublic:
    """
    Retrieve questions.
    """
    count_statement = select(func.count()).select_from(Question)
    statement = (
        select(Question)
        .order_by(col(Question.created_at).desc(), col(Question.id).desc())  # El id desempata fechas iguales
        .offset(skip)
        .limit(limit)
    )
    if not current_user.is_superuser:
        count_statement = count_statement.where(Question.user_id == current_user.id)
        statement = statement.where(Question.user_id == current_user.id)

    count = session.exec(count_statement).one()
    question_rows = session.exec(statement).all()

    questions = [
        QuestionPublic.model_validate(question)
        for question in question_rows
    ]

    return QuestionsPublic(
        data=questions,
        count=count,
    )


@router.get("/{id}", response_model=QuestionPublic)
def read_question(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> QuestionPublic:
    """
    Get question by ID.
    """
    question = session.get(Question, id)
    if not question:
        raise HTTPException(status_code=404, detail="Pregunta no encontrada")
    if (question.user_id != current_user.id) and (not current_user.is_superuser):
        raise HTTPException(status_code=403, detail="No tienes permisos suficientes")
    return QuestionPublic.model_validate(question)


@router.post("/", response_model=QuestionPublic)
async def create_question(
    *, session: SessionDep, current_user: CurrentUser, question_in: QuestionBase
) -> QuestionPublic:
    """
    Answer a question using the RAG system.
    """
    logger.info("Routing question")
    rag_service = RagService(session=session)
    try:
        question = await rag_service.rag_answer(
            question_in=question_in.question, user_id=current_user.id
        )
    except EmbeddingResponseError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    return QuestionPublic.model_validate(question)


@router.delete("/{id}")
def delete_question(
    session: SessionDep, current_user: CurrentUser, id: uuid.UUID
) -> Message:
    """
    Delete a question.
    """
    question = session.get(Question, id)
    if not question:
        raise HTTPException(status_code=404, detail="Pregunta no encontrada")
    if (question.user_id != current_user.id) and (not current_user.is_superuser):
        raise HTTPException(status_code=403, detail="No tienes permisos suficientes")
    crud.delete_question(session=session, question=question)
    session.commit()
    return Message(message="Pregunta eliminada correctamente")
