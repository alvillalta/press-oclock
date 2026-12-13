from collections.abc import Callable
from uuid import UUID

from app.core.logging import get_logger
from app.models import (
    AttachmentCitation,
    AttachmentCitationDetails,
    AugmentedChunksGroup,
    Chunk,
    MailCitation,
    MailCitationDetails,
    SourceCitation,
)
from app.rag.metadata import SourceDetails

logger = get_logger(__name__)

type CitationBuilder = Callable[[UUID, str, SourceDetails], SourceCitation]


def _build_mail_citation(
    source_id: UUID, content: str, details: SourceDetails
) -> MailCitation:
    return MailCitation(
        source_id=source_id,
        origin="mail",
        content=content,
        details=MailCitationDetails(
            mail_id=details["mail_id"],
            sender_name=details["sender_name"],
            sender_email=details["sender_email"],
            subject=details["subject"],
            received_at=details["received_at"],
        ),
    )


def _build_attachment_citation(
    source_id: UUID, content: str, details: SourceDetails
) -> AttachmentCitation:
    return AttachmentCitation(
        source_id=source_id,
        origin="attachment",
        content=content,
        details=AttachmentCitationDetails(
            mail_id=details["mail_id"],
            attachment_id=details["attachment_id"],
            filename=details["filename"],
            mime_type=details["mime_type"],
            received_at=details["received_at"],
        ),
    )


CITATION_BUILDERS: dict[str, CitationBuilder] = {
    "mail": _build_mail_citation,
    "attachment": _build_attachment_citation,
}


# Este archivo funciona como metadata.py, pero en vez de cargar los metadatos para el LLM, construye las citas para pintarlas en frontend
def get_citations(
    similar_chunks: list[Chunk],
    augmented_chunk_groups: list[AugmentedChunksGroup],
) -> list[SourceCitation]:
    """
    Crea citas utilizando los chunks originales recuperados y los metadatos asociados a la fuente.
    """
    logger.info("Creating source citations")

    # Crea un diccionario con CLAVE: source_id -> VALOR: instancia de grupo de chunks aumentados
    metadata_by_source_id = {
        group["source_id"]: group for group in augmented_chunk_groups
    }

    citations: list[SourceCitation] = []

    for chunk in similar_chunks:
        # Por cada chunk original recupera la instancia de grupo de chunks
        source_chunks_group = metadata_by_source_id.get(chunk.source_id)
        if source_chunks_group is None:
            continue
        builder = CITATION_BUILDERS.get(source_chunks_group["origin"])
        # Un origen sin constructor conocido no puede convertirse en cita
        if builder is None:
            logger.warning(
                "Discarding citation with unknown origin %s for source %s",
                source_chunks_group["origin"],
                chunk.source_id,
            )
            continue
        # Salva del error en el caso de que la fuente se borrase entre agrupar los chunks y cargar sus metadatos
        if not source_chunks_group["details"]:
            logger.warning(
                "Discarding citation without metadata for source %s", chunk.source_id
            )
            continue

        citations.append(
            builder(chunk.source_id, chunk.content, source_chunks_group["details"])
        )

    return citations
