import tempfile
import unittest
from pathlib import Path

from sqlalchemy.orm import Session
from werkzeug.security import generate_password_hash

from server.app import create_app
from server.models import Base, User


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app({
            "TESTING": True, "SECRET_KEY": "test-key-not-for-production",
            "DATABASE_URL": f"sqlite:///{Path(self.temp.name) / 'test.db'}",
            "RATELIMIT_ENABLED": False, "SESSION_COOKIE_SECURE": False,
        })
        engine = self.app.extensions["msk_engine"]
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(User(username="moderator", name="Moderator", role="admin",
                        password_hash=generate_password_hash("moderator-test-password")))
            db.commit()
        self.guest = self.app.test_client()
        self.user = self.app.test_client()
        self.admin = self.app.test_client()
        self.assertEqual(self.write(self.user, "/api/register", {
            "username": "alice", "name": "Alice", "password": "alice-test-password",
            "role": "admin",  # cannot grant yourself admin
        }).status_code, 201)
        self.assertEqual(self.write(self.admin, "/api/login", {
            "username": "moderator", "password": "moderator-test-password",
        }).status_code, 200)

    def tearDown(self):
        self.app.extensions["msk_engine"].dispose()
        self.temp.cleanup()

    def write(self, client, url, data=None, method="POST"):
        csrf = client.get("/api/session").json["csrf"]
        return client.open(url, method=method, json=data or {}, headers={"X-CSRF-Token": csrf})

    def submit(self):
        response = self.write(self.user, "/api/events", {
            "category": "dtp", "title": "Test-only report", "description": "Test",
            "lng": 37.6, "lat": 55.7, "status": "approved",
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["report"]["status"], "pending")
        return response.json["report"]["id"]

    def approve(self, id):
        self.assertEqual(self.write(self.admin, f"/api/admin/reports/{id}",
                                    {"status": "approved", "note": ""}, "PATCH").status_code, 200)

    def test_map_moderation_and_withdraw(self):
        self.assertEqual(self.guest.get("/api/events").json["events"], [])
        id = self.submit()
        self.assertEqual(self.guest.get("/api/events").json["events"], [])
        self.assertEqual(self.user.get("/api/me/reports").json["reports"][0]["status"], "pending")
        self.assertEqual(self.user.get("/api/admin/reports").status_code, 403)
        self.assertEqual(self.write(self.user, f"/api/admin/reports/{id}",
                                    {"status": "approved", "note": ""}, "PATCH").status_code, 403)
        self.approve(id)
        public = self.guest.get("/api/events").json["events"][0]
        self.assertEqual(public["id"], id)
        self.assertNotIn("author_id", public)
        self.assertNotIn("moderationNote", public)
        self.assertEqual(self.write(self.user, f"/api/me/reports/{id}/withdraw").status_code, 200)
        self.assertEqual(self.guest.get("/api/events").json["events"], [])
        self.assertEqual(self.write(self.admin, f"/api/admin/reports/{id}",
                                    {"status": "approved", "note": ""}, "PATCH").status_code, 404)

    def test_auth_csrf_and_validation(self):
        self.assertEqual(self.guest.get("/api/me/reports").status_code, 401)
        self.assertEqual(self.user.post("/api/events", json={}).status_code, 403)
        self.assertEqual(self.user.get("/api/session").json["user"]["role"], "user")
        self.assertEqual(self.write(self.guest, "/api/register", {
            "username": "alice", "name": "Other", "password": "other-test-password",
        }).status_code, 409)
        self.assertEqual(self.write(self.user, "/api/events", {
            "category": "unknown", "title": "bad", "description": "", "lng": 37.6, "lat": 55.7,
        }).status_code, 400)
        self.assertEqual(self.write(self.user, "/api/events", {
            "category": "dtp", "title": "bad", "description": "", "lng": 1000, "lat": 55.7,
        }).status_code, 400)
        self.assertEqual(self.write(self.user, "/api/profile", {"name": "Updated Alice"}, "PATCH").json["user"]["name"], "Updated Alice")

    def test_sessions_and_password(self):
        second = self.app.test_client()
        self.assertEqual(self.write(second, "/api/login", {
            "username": "alice", "password": "alice-test-password",
        }).status_code, 200)
        self.assertEqual(len(self.user.get("/api/sessions").json["sessions"]), 2)
        response = self.write(self.user, "/api/password", {
            "currentPassword": "alice-test-password", "newPassword": "new-alice-test-password",
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(second.get("/api/me/reports").status_code, 401)
        self.assertEqual(self.write(self.user, "/api/logout").status_code, 200)
        self.assertEqual(self.user.get("/api/me/reports").status_code, 401)
        self.assertEqual(self.write(second, "/api/login", {
            "username": "alice", "password": "alice-test-password",
        }).status_code, 401)
        self.assertEqual(self.write(second, "/api/login", {
            "username": "alice", "password": "new-alice-test-password",
        }).status_code, 200)

    def test_favorites_complaints_and_ownership(self):
        id = self.submit()
        self.assertEqual(self.write(self.user, "/api/me/favorites", {"reportId": id}).status_code, 404)
        self.approve(id)
        self.assertEqual(self.write(self.user, "/api/me/favorites", {"reportId": id}).status_code, 200)
        self.assertEqual(self.write(self.user, "/api/me/favorites", {"reportId": id}).status_code, 200)
        fav = self.user.get("/api/me/favorites").json["favorites"]
        self.assertEqual(len(fav), 1)
        self.assertEqual(self.write(self.admin, f"/api/me/favorites/{fav[0]['id']}", method="DELETE").status_code, 404)
        self.assertEqual(self.write(self.admin, f"/api/me/reports/{id}/withdraw").status_code, 404)
        self.assertEqual(self.write(self.user, f"/api/events/{id}/complaints", {"reason": "Incorrect details"}).status_code, 201)
        self.assertEqual(self.write(self.user, f"/api/events/{id}/complaints", {"reason": "Duplicate"}).status_code, 409)
        complaint = self.admin.get("/api/admin/complaints").json["complaints"][0]
        self.assertEqual(self.write(self.admin, f"/api/admin/complaints/{complaint['id']}/resolve").status_code, 200)
        self.assertEqual(self.admin.get("/api/admin/complaints").json["complaints"], [])
        self.assertEqual(self.write(self.admin, f"/api/admin/reports/{id}", {"status": "rejected", "note": ""}, "PATCH").status_code, 400)
        self.assertEqual(self.write(self.admin, f"/api/admin/reports/{id}", {"status": "rejected", "note": "Incorrect"}, "PATCH").status_code, 200)
        self.assertEqual(self.guest.get("/api/events").json["events"], [])
        self.assertEqual(self.user.get("/api/me/favorites").json["favorites"], [])
        self.assertEqual(self.user.get("/api/me/reports").json["reports"][0]["moderationNote"], "Incorrect")


if __name__ == "__main__":
    unittest.main()
