from uuid import uuid4

from app.rag.augmentation import _merge_windows


def test_merge_windows_keeps_different_sources_separate() -> None:
    first_source_id = uuid4()
    second_source_id = uuid4()

    windows = _merge_windows(
        [
            (second_source_id, 1, 2),
            (first_source_id, 3, 4),
            (first_source_id, 1, 2),
        ]
    )
    ordered_source_ids = sorted((first_source_id, second_source_id))

    assert windows == [
        (source_id, 1, 4 if source_id == first_source_id else 2)
        for source_id in ordered_source_ids
    ]
