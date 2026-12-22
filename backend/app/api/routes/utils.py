from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic.networks import EmailStr

from app.api.deps import get_current_active_superuser
from app.core.config import settings
from app.models import Message
from app.utils import generate_test_email, send_email

router = APIRouter(prefix="/utils", tags=["utils"])


# Envía un email de prueba a la dirección de correo que se indique para comprobar que la configuración SMTP funciona
# Solo lo puede usar un superusuario
@router.post(
    "/test-email/",
    dependencies=[Depends(get_current_active_superuser)],
    status_code=201,
)
def test_email(email_to: EmailStr, background_tasks: BackgroundTasks) -> Message:
    """
    Test emails.
    """
    if not settings.emails_enabled:
        raise HTTPException(
            status_code=503, detail="El envío de correos no está configurado"
        )
    email_data = generate_test_email(email_to=email_to)
    background_tasks.add_task(
        send_email,
        email_to=email_to,
        subject=email_data.subject,
        html_content=email_data.html_content,
    )
    return Message(message="Correo de prueba enviado")


# Responde True para comprobar que el backend está en marcha
@router.get("/health-check/")
async def health_check() -> bool:
    return True
