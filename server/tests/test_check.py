import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from main import app, get_session
from shared.models import Image, ImageTags


class AsyncSessionAdapter:
    def __init__(self, session):
        self.session = session

    async def exec(self, statement):
        return self.session.exec(statement)


class CheckEndpointTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        SQLModel.metadata.create_all(self.engine)
        self.session = Session(self.engine)
        self.session.add_all([
            Image(id=1, name="nginx", qualified_name="library/nginx",
                  namespace_name="library", src_registry="http://mirror:5000"),
            Image(id=2, name="web", qualified_name="team/web",
                  namespace_name="team", src_registry="https://other.example"),
            Image(id=3, name="web", qualified_name="team/web",
                  namespace_name="team", src_registry="http://mirror:5000"),
            ImageTags(image_id=1, name="latest", src_registry="http://mirror:5000"),
            ImageTags(image_id=2, name="1", src_registry="https://other.example"),
            ImageTags(image_id=3, name="2", src_registry="http://mirror:5000"),
        ])
        self.session.commit()
        app.dependency_overrides[get_session] = lambda: AsyncSessionAdapter(self.session)
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.session.close()
        self.engine.dispose()

    def check(self, content):
        return self.client.post("/api/check", params={"url": "http://mirror:5000"},
                                json={"content": content})

    def test_compose_statuses_and_registry_selection(self):
        response = self.check("""
services:
  latest: {image: nginx}
  missing: {image: nginx:1}
  absent: {image: team/absent:1}
  explicit: {image: other.example/team/web:1}
  wrong_registry: {image: unknown.example/team/web:2}
  variable: {image: '${IMAGE}:${TAG}'}
  digest: {image: 'nginx@sha256:abc'}
  local_build: {build: .}
""")
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["type"], "compose")
        self.assertEqual(
            [item["status"] for item in data["images"]],
            ["satisfied", "missing", "unavailable", "satisfied", "unavailable",
             "uncheckable", "uncheckable"],
        )
        self.assertEqual(data["images"][0]["tag"], "latest")
        self.assertEqual(data["images"][3]["registry"], "https://other.example")
        self.assertEqual(data["images"][3]["repository"], "team/web")

    def test_multistage_dockerfile_and_defaults(self):
        response = self.check("""\
ARG VERSION=latest
FROM --platform=linux/amd64 nginx:${VERSION} AS base
RUN echo hello
FROM base AS final
COPY --from=0 /a /b
COPY --from=other.example/team/web:1 /a /b
RUN --mount=type=bind,from=other.example/team/web:1,target=/src echo hello
FROM \\
  team/web:2 AS third
FROM scratch
FROM ${UNKNOWN}
""")
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["type"], "dockerfile")
        self.assertEqual(
            [item["status"] for item in data["images"]],
            ["satisfied", "satisfied", "satisfied", "satisfied", "uncheckable"],
        )
        self.assertEqual(data["images"][0]["image"], "nginx:${VERSION}")

    def test_invalid_input_and_empty_results(self):
        self.assertEqual(self.check("this is not a Dockerfile").status_code, 422)
        self.assertEqual(self.check("services:\n  web: []").status_code, 422)
        response = self.check("services:\n  web:\n    build: .")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["images"], [])
        self.assertEqual(self.client.post("/api/check", json={"content": "FROM nginx"}).status_code, 422)

    def test_ambiguous_explicit_registry_is_uncheckable(self):
        self.session.add(Image(id=4, name="web", qualified_name="team/web",
                               namespace_name="team", src_registry="http://other.example"))
        self.session.commit()
        response = self.check("FROM other.example/team/web:1")
        self.assertEqual(response.json()["images"][0]["status"], "uncheckable")

    def test_explicit_port_defaults_and_duplicate_image_rows(self):
        self.session.add(Image(id=4, name="nginx", qualified_name="library/nginx",
                               namespace_name="library", src_registry="http://mirror:5000"))
        self.session.commit()
        response = self.check("""\
services:
  app:
    image: 'mirror:5000/nginx:${VERSION:-latest}'
""")
        self.assertEqual(response.status_code, 200, response.text)
        item = response.json()["images"][0]
        self.assertEqual((item["status"], item["tag"]), ("satisfied", "latest"))


if __name__ == "__main__":
    unittest.main()
