from app.triage.triage_policy import decide_triage


def test_triage_policy_uses_default_thresholds() -> None:
    decision = decide_triage(
        {
            "body_sufficient": 0.9,
            "is_spam": 0.1,
            "is_toxic": 0.2,
            "is_hazard": 0.1,
        }
    )

    assert decision.status == "continue"


def test_triage_policy_continues_when_risks_are_low() -> None:
    decision = decide_triage(
        {
            "body_sufficient": 0.9,
            "is_spam": 0.1,
            "is_toxic": 0.2,
            "is_hazard": 0.05,
        },
        risk_threshold=0.7,
        review_threshold=0.3,
        min_body_sufficiency=0.3,
    )

    assert decision.status == "continue"


def test_triage_policy_blocks_above_the_risk_threshold() -> None:
    decision = decide_triage(
        {
            "body_sufficient": 0.95,
            "is_spam": 0.1,
            "is_toxic": 0.2,
            "is_hazard": 0.71,
        },
        risk_threshold=0.7,
        review_threshold=0.3,
        min_body_sufficiency=0.3,
    )

    assert decision.status == "blocked"
    assert decision.blocked_by == "is_hazard"


def test_triage_policy_reviews_risks_at_the_threshold() -> None:
    decision = decide_triage(
        {
            "body_sufficient": 0.95,
            "is_spam": 0.7,
            "is_toxic": 0.2,
            "is_hazard": 0.1,
        },
        risk_threshold=0.7,
        review_threshold=0.3,
        min_body_sufficiency=0.3,
    )

    assert decision.status == "review"
    assert decision.reason == "uncertain_risk"


def test_triage_policy_reviews_insufficient_body_first() -> None:
    decision = decide_triage(
        {
            "body_sufficient": 0.3,
            "is_spam": 0.99,
            "is_toxic": 0.99,
            "is_hazard": 0.99,
        },
        risk_threshold=0.7,
        review_threshold=0.3,
        min_body_sufficiency=0.3,
    )

    assert decision.status == "review"
    assert decision.reason == "insufficient_body"


def test_triage_policy_fails_open_on_invalid_answers() -> None:
    decision = decide_triage(
        {"body_sufficient": 0.9, "is_spam": 0.1},
        risk_threshold=0.7,
        review_threshold=0.3,
        min_body_sufficiency=0.3,
    )

    assert decision.status == "failed"
