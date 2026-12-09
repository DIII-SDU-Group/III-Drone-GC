from pathlib import Path


ACCEPTANCE_DOC = Path(__file__).resolve().parents[1] / "docs" / "gui-v2-real-profile-acceptance.md"

REQUIRED_EVIDENCE_TOPICS = [
    "GC computer discovers drone runtime API",
    "GC computer has no ROS/DDS/MAVSDK dependency",
    "Frontend remains available during runtime disconnection",
    "Reconnect restores state without queued commands",
    "Runtime API status distinguishes API/daemon/socket/booted/active",
    "MAVSDK/MAVLink state is visible",
    "are refused by the system daemon while PX4 reports the\n  aircraft armed or in the air",
    "Boot, Start\n  and single-entity commands always run",
]


def test_real_profile_acceptance_doc_lists_required_evidence():
    text = ACCEPTANCE_DOC.read_text(encoding="utf-8")

    missing = [topic for topic in REQUIRED_EVIDENCE_TOPICS if topic not in text]
    assert missing == []
    assert "| Check | Procedure | Evidence to capture | Pass condition |" in text
    assert "Stop Criteria" in text
    for stage in ("Bench", "Propeller-off", "Restrained or tethered", "Open-area", "Powerline-site"):
        assert stage in text
    for record_field in ("Aircraft ID", "configuration snapshot", "Operator and safety pilot", "Weather", "Artifact directory"):
        assert record_field in text
    assert "Rollback And Safeing" in text
    assert "Sign-Off" in text
