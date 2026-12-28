"""Dataset metadata and storage-label tests (work on both synthetic and CardDemo)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db.cards import purpose
from app.db.graphio import context_for
from app.db.queries import infer_dataset


def test_infer_dataset_handles_source_and_name_fallback() -> None:
    assert infer_dataset("synthetic", "LEGACY-BANK") == ("synthetic", "Synthetic Demo Bank")
    assert infer_dataset("carddemo", "CARDDEMO") == ("carddemo", "AWS CardDemo (Real COBOL)")
    assert infer_dataset(None, "CARDDEMO") == ("carddemo", "AWS CardDemo (Real COBOL)")
    assert infer_dataset(None, "LEGACY-BANK") == ("synthetic", "Synthetic Demo Bank")
    assert infer_dataset(None, None) == (None, None)


def test_table_labels_respect_vsam_and_file_without_db2() -> None:
    vsam_ctx = context_for("Table", {"schema": "VSAM", "name": "ACCTDAT"})
    assert vsam_ctx == "VSAM dataset"
    assert "DB2" not in vsam_ctx.upper()

    file_ctx = context_for("Table", {"schema": "FILE", "name": "SYSIN"})
    assert file_ctx == "Sequential file"
    assert "DB2" not in file_ctx.upper()

    vsam_card = purpose("Table", {"schema": "VSAM", "name": "ACCTDAT", "domain": "ACCOUNTS"})
    assert "VSAM dataset ACCTDAT" in vsam_card
    assert "DB2" not in vsam_card.upper()

    db_ctx = context_for("Table", {"schema": "CARDDEMO", "name": "AUTHFRDS"})
    assert db_ctx == "Table in schema CARDDEMO"
    assert "DB2" not in db_ctx.upper()

    empty_ctx = context_for("Table", {"name": "MYTABLE"})
    assert empty_ctx == "Data store"


def test_health_and_schema_expose_dataset(client: TestClient) -> None:
    h = client.get("/api/health").json()
    assert h["dataset"] in ("synthetic", "carddemo")
    assert h["datasetLabel"]

    s = client.get("/api/schema").json()
    assert s["dataset"] == h["dataset"]
    assert s["datasetLabel"] == h["datasetLabel"]


def test_carddemo_vsam_nodes_have_no_db2_label(client: TestClient) -> None:
    h = client.get("/api/health").json()
    if h["dataset"] != "carddemo":
        return
    hits = client.get("/api/search", params={"q": "ACCTFILE", "limit": 5}).json()
    vsam = [x for x in hits if x["label"] == "Table" and x["name"] == "ACCTFILE"]
    assert vsam, "expected ACCTFILE VSAM table in CardDemo"
    assert vsam[0]["context"] == "VSAM dataset"
    assert "DB2" not in vsam[0]["context"].upper()
    cards = client.post("/api/cards", json={"ids": [vsam[0]["id"]]}).json()
    assert cards and "VSAM dataset ACCTFILE" in cards[0]["purpose"]
    assert "DB2" not in cards[0]["purpose"].upper()
