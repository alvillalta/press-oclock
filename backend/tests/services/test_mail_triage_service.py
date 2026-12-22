from collections.abc import Mapping
from typing import Any

import pytest

from app.services.mail_triage_service import (
    MAX_BODY_CHARS,
    MailTriageService,
    _bound_body,
)


def test_bound_body_keeps_short_messages_unchanged() -> None:
    body = "a" * MAX_BODY_CHARS

    assert _bound_body(body) == body


def test_bound_body_keeps_the_start_and_end_of_long_messages() -> None:
    # Cabeza y cola distintas para comprobar qué parte se conserva de cada extremo
    body = "h" * 30_000 + "t" * 20_000
    head_length = (MAX_BODY_CHARS * 3) // 4
    tail_length = MAX_BODY_CHARS - head_length

    bounded = _bound_body(body)

    assert bounded == f"{'h' * head_length}\n\n[...]\n\n{'t' * tail_length}"


class FakeJevClient:
    def __init__(
        self,
        probabilities: Mapping[str, float] | None = None,
        *,
        fail: bool = False,
    ) -> None:
        self.probabilities = probabilities or {}
        self.fail = fail
        self.calls = 0
        self.last_state: dict[str, Any] = {}

    async def answer_nouls(
        self,
        *,
        state: Mapping[str, Any],
        questions: Mapping[str, Any],
    ) -> dict[str, float]:
        self.calls += 1
        self.last_state = dict(state)
        if self.fail:
            raise RuntimeError("Jev unavailable")
        assert set(questions) == {
            "body_sufficient",
            "is_spam",
            "is_toxic",
            "is_hazard",
        }
        return dict(self.probabilities)


@pytest.mark.anyio
async def test_mail_triage_service_skips_jev_for_an_empty_body() -> None:
    client = FakeJevClient(fail=True)
    # El fake solo implementa answer_nouls, el único método del cliente que usa el servicio
    service = MailTriageService(client=client)  # type: ignore[arg-type]

    decision = await service.screen_mail(
        sender_email="sender@example.com", sender_name=None, subject="Subject", body=" "
    )

    assert decision.status == "review"
    assert decision.reason == "empty_body"
    assert client.calls == 0


@pytest.mark.anyio
async def test_mail_triage_service_fails_open_when_jev_fails() -> None:
    client = FakeJevClient(fail=True)
    # El fake solo implementa answer_nouls, el único método del cliente que usa el servicio
    service = MailTriageService(client=client)  # type: ignore[arg-type]

    decision = await service.screen_mail(
        sender_email="sender@example.com",
        sender_name=None,
        subject="Subject",
        body="A substantive message body.",
    )

    assert decision.status == "failed"
    assert client.calls == 1
