from pathlib import Path

from backend.app.legacy_paths import migrate_legacy_dirs


def test_old_data_folders_move_to_the_new_name(tmp_path: Path) -> None:
    (tmp_path / ".cache" / "frameronin").mkdir(parents=True)
    (tmp_path / ".cache" / "frameronin" / "u2netp.onnx").write_bytes(b"model")
    (tmp_path / "Downloads" / "FrameRonin").mkdir(parents=True)
    (tmp_path / "Downloads" / "FrameRonin" / "hosted-paid.sqlite3").write_bytes(b"history")

    moved = migrate_legacy_dirs(tmp_path)

    assert moved == [tmp_path / ".cache" / "spritebook", tmp_path / "Downloads" / "SpriteBook"]
    assert (tmp_path / ".cache" / "spritebook" / "u2netp.onnx").read_bytes() == b"model"
    assert (tmp_path / "Downloads" / "SpriteBook" / "hosted-paid.sqlite3").read_bytes() == b"history"
    assert not (tmp_path / ".cache" / "frameronin").exists()


def test_an_existing_new_folder_is_never_overwritten(tmp_path: Path) -> None:
    (tmp_path / ".cache" / "frameronin").mkdir(parents=True)
    (tmp_path / ".cache" / "frameronin" / "old.txt").write_text("old")
    (tmp_path / ".cache" / "spritebook").mkdir(parents=True)
    (tmp_path / ".cache" / "spritebook" / "new.txt").write_text("new")

    assert migrate_legacy_dirs(tmp_path) == []
    assert (tmp_path / ".cache" / "spritebook" / "new.txt").read_text() == "new"
    assert (tmp_path / ".cache" / "frameronin" / "old.txt").read_text() == "old"


def test_nothing_to_move_is_a_no_op(tmp_path: Path) -> None:
    assert migrate_legacy_dirs(tmp_path) == []
