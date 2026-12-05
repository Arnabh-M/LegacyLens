from fastapi.testclient import TestClient


def test_health_reports_neo4j_reachable(client: TestClient) -> None:
    # Uses the shared session client: a TestClient of its own would run the app's shutdown on
    # exit, closing the Neo4j driver for every test module that runs after this one.
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["neo4j"] == "reachable", body
