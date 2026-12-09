from collections.abc import Callable

from app.core.config import settings
from app.models import ChunkBase, ChunkCreate
from app.triage.triage_policy import MailTriageDecision


class FakeEmbeddingService:
    """Sustituye a EmbeddingService: devuelve los chunks tal cual, con un vector de ceros."""

    async def generate_chunk_embeddings(
        self, chunks: list[ChunkBase]
    ) -> list[ChunkCreate]:
        return [
            ChunkCreate(
                content=chunk.content,
                position=chunk.position,
                embedding=[0.0] * settings.EMBEDDING_DIMENSIONS,
            )
            for chunk in chunks
        ]


class FakeAttachmentStorage:
    """Sustituye a AttachmentStorage (Supabase Storage) y registra cada llamada.

    Los tests configuran los fallos con los parámetros o cambiando los atributos antes de la
    petición, y comprueban después upload_calls, download_calls y removed_paths.
    """

    def __init__(
        self,
        fail_uploads: int = 0,
        poison_paths: set[str] | None = None,
        fail_batch: bool = False,
        on_upload: Callable[[str], None] | None = None,
        fail_downloads: int = 0,
        download_content: bytes = b"plain text",
    ) -> None:
        # Las N primeras subidas fallan; con N igual al número de intentos, el adjunto se omite
        self.fail_uploads = fail_uploads
        # Paths que siempre fallan al borrarse (simulan un registro veneno)
        self.poison_paths = set(poison_paths or ())
        # Fuerza el fallo del borrado por lote (len > 1)
        self.fail_batch = fail_batch
        # Hook opcional para simular efectos externos durante la subida (p. ej. borrar el stage)
        self.on_upload = on_upload
        # Las N primeras descargas fallan, igual que fail_uploads
        self.fail_downloads = fail_downloads
        # Contenido que se descarga de un path que no se subió en el mismo test
        self.download_content = download_content
        # Solo aparece en la URL firmada; ningún test depende de su valor
        self.expires_in = 120
        self.upload_calls: list[tuple[str, bytes, str]] = []
        self.uploaded_content: dict[str, bytes] = {}
        self.download_calls: list[str] = []
        self.removed_paths: list[str] = []

    async def upload(self, path: str, content: bytes, mime_type: str) -> None:
        self.upload_calls.append((path, content, mime_type))
        self.uploaded_content[path] = content
        if self.on_upload is not None:
            self.on_upload(path)
        if len(self.upload_calls) <= self.fail_uploads:
            raise RuntimeError("temporary storage error")

    async def remove(self, paths: list[str]) -> None:
        # Simula el fallo del lote completo o de un path veneno concreto
        if (self.fail_batch and len(paths) > 1) or any(
            path in self.poison_paths for path in paths
        ):
            raise RuntimeError("storage removal failed")
        self.removed_paths.extend(paths)

    async def download(self, path: str) -> bytes:
        self.download_calls.append(path)
        if len(self.download_calls) <= self.fail_downloads:
            raise RuntimeError("temporary storage error")
        return self.uploaded_content.get(path, self.download_content)

    async def create_signed_url(
        self, path: str, download_filename: str | None = None
    ) -> str:
        return f"https://storage.example/{path}?expires={self.expires_in}&download={download_filename}"


class FakeTriageService:
    """Sustituye a MailTriageService: devuelve siempre la misma decisión y cuenta las llamadas."""

    def __init__(self, decision: MailTriageDecision) -> None:
        self.decision = decision
        self.calls = 0

    async def screen_mail(
        self,
        *,
        sender_email: str,
        sender_name: str | None,
        subject: str | None,
        body: str | None,
    ) -> MailTriageDecision:
        self.calls += 1
        return self.decision


async def no_sleep(_seconds: float) -> None:
    """Sustituye a asyncio.sleep en el fixture no_retry_wait."""
    return None
