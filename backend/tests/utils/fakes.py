from collections.abc import Callable

from app.core.config import settings
from app.models import ChunkBase, ChunkCreate
from app.triage.triage_policy import MailTriageDecision


class FakeEmbeddingService:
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
    def __init__(
        self,
        fail_uploads: int = 0,
        poison_paths: set[str] | None = None,
        fail_batch: bool = False,
        on_upload: Callable[[str], None] | None = None,
        fail_downloads: int = 0,
        download_content: bytes = b"plain text",
    ) -> None:
        self.fail_uploads = fail_uploads
        # Paths que siempre fallan al borrarse (simulan un registro veneno)
        self.poison_paths = set(poison_paths or ())
        # Fuerza el fallo del borrado por lote (len > 1)
        self.fail_batch = fail_batch
        # Hook opcional para simular efectos externos durante la subida (p. ej. borrar el stage)
        self.on_upload = on_upload
        self.fail_downloads = fail_downloads
        self.download_content = download_content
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
    def __init__(self, decision: MailTriageDecision) -> None:
        self.decision = decision
        self.calls = 0

    async def screen_mail(
        self,
        *,
        sender: str,
        subject: str | None,
        body: str | None,
    ) -> MailTriageDecision:
        self.calls += 1
        return self.decision


async def no_sleep(_seconds: float) -> None:
    return None
