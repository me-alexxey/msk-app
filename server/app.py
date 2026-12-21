import hashlib
import hmac
import os
import re
import secrets
import time
from datetime import timedelta
from functools import wraps
from pathlib import Path

import click
from flask import Flask, abort, g, jsonify, request, send_from_directory, session
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from sqlalchemy import create_engine, delete, event, select, update
from sqlalchemy.engine import URL
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

from .models import Base, Complaint, Favorite, LoginSession, Report, User, utc_now

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = ("dtp", "repair", "party")
SESSION_SECONDS = 7 * 24 * 60 * 60
USERNAME = re.compile(r"[a-z0-9_.-]{3,32}\Z")


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def iso(date):
    if date is None:
        return None
    if date.tzinfo is None:
        from datetime import timezone
        date = date.replace(tzinfo=timezone.utc)
    return date.isoformat()


def user_data(user):
    return {"id": user.id, "username": user.username, "name": user.name, "role": user.role}


def report_data(report, private=False):
    data = {
        "id": report.id, "category": report.category, "title": report.title,
        "description": report.description, "lng": report.lng, "lat": report.lat,
        "createdAt": iso(report.created_at),
    }
    if private:
        data.update(status=report.status, reviewedAt=iso(report.reviewed_at),
                    moderationNote=report.moderation_note)
    return data


def payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, description="Ожидается JSON-объект.")
    return data


def field(data, key, min_length, max_length, strip=True):
    value = data.get(key)
    if not isinstance(value, str):
        abort(400, description=f"Некорректное поле: {key}.")
    value = value.strip() if strip else value
    if not min_length <= len(value) <= max_length:
        abort(400, description=f"Поле {key}: от {min_length} до {max_length} символов.")
    return value


def credentials(data, registering=False):
    username = field(data, "username", 3, 32).lower()
    if not USERNAME.fullmatch(username):
        abort(400, description="Логин: латинские буквы, цифры, точка, дефис или подчёркивание.")
    password = field(data, "password", 12 if registering else 1, 128, strip=False)
    return username, password


def require_user(admin=False):
    def decorate(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if g.user is None:
                abort(401, description="Войдите в аккаунт.")
            if admin and g.user.role != "admin":
                abort(403, description="Недостаточно прав.")
            return fn(*args, **kwargs)
        return wrapper
    return decorate


def create_app(config=None):
    production = os.getenv("MSK_ENV") == "production"
    secret = os.getenv("MSK_SECRET_KEY")
    database = os.getenv("DATABASE_URL")
    if database and database.startswith("postgres://"):
        database = "postgresql+psycopg://" + database[len("postgres://"):]
    elif database and database.startswith("postgresql://"):
        database = "postgresql+psycopg://" + database[len("postgresql://"):]
    if not database and os.getenv("POSTGRES_HOST"):
        database = URL.create("postgresql+psycopg", username=os.environ["POSTGRES_USER"],
                              password=os.environ["POSTGRES_PASSWORD"], host=os.environ["POSTGRES_HOST"],
                              database=os.environ["POSTGRES_DB"])
    if production and (not secret or len(secret) < 32 or not database):
        raise RuntimeError("Укажите MSK_SECRET_KEY (32+ символов) и параметры PostgreSQL.")

    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        SECRET_KEY=secret or secrets.token_hex(32),
        DATABASE_URL=database or f"sqlite:///{ROOT / 'instance' / 'msk.db'}",
        SESSION_COOKIE_NAME="msk_session", SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_SECURE=production,
        PERMANENT_SESSION_LIFETIME=timedelta(seconds=SESSION_SECONDS),
        SESSION_REFRESH_EACH_REQUEST=False, MAX_CONTENT_LENGTH=16 * 1024,
        RATELIMIT_STORAGE_URI=os.getenv("RATELIMIT_STORAGE_URI", "memory://"),
    )
    if config:
        app.config.update(config)
    proxy_hops = int(os.getenv("TRUST_PROXY_HOPS", "0"))
    if proxy_hops > 0:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxy_hops, x_proto=proxy_hops)
    if str(app.config["DATABASE_URL"]).startswith("sqlite:"):
        (ROOT / "instance").mkdir(exist_ok=True)
    engine = create_engine(app.config["DATABASE_URL"], pool_pre_ping=True)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def sqlite_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    limiter = Limiter(get_remote_address, app=app, default_limits=[])
    app.extensions["msk_engine"] = engine
    app.extensions["msk_limiter"] = limiter
    # Uniform work for unknown usernames.
    dummy_password = generate_password_hash(secrets.token_hex(32))

    @app.before_request
    def open_session():
        if not request.path.startswith("/api/"):
            return
        g.db = Session(engine)
        g.user = None
        g.login_session = None
        raw = session.get("token")
        if isinstance(raw, str):
            entry = g.db.get(LoginSession, token_hash(raw))
            if entry and entry.expires_at > time.time():
                g.user = g.db.get(User, entry.user_id)
                g.login_session = entry
            else:
                session.pop("token", None)
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            csrf = session.get("csrf")
            if not isinstance(csrf, str) or not hmac.compare_digest(csrf, request.headers.get("X-CSRF-Token", "")):
                abort(403, description="Сессия устарела. Обновите страницу.")
            if not request.is_json:
                abort(415, description="Поддерживается только JSON.")

    @app.teardown_request
    def close_session(_error):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.after_request
    def headers(response):
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @app.errorhandler(HTTPException)
    def http_error(error):
        if request.path.startswith("/api/"):
            return jsonify(error=error.description), error.code
        return error

    def begin_login(user):
        if g.login_session:
            g.db.delete(g.login_session)
        raw = secrets.token_urlsafe(32)
        g.db.execute(delete(LoginSession).where(LoginSession.expires_at <= int(time.time())))
        g.db.add(LoginSession(
            token_hash=token_hash(raw), user_id=user.id,
            expires_at=int(time.time()) + SESSION_SECONDS,
            device=request.user_agent.string[:160],
        ))
        g.db.commit()
        session.clear()
        session.permanent = True
        session["token"] = raw
        session["csrf"] = secrets.token_urlsafe(32)
        return {"user": user_data(user), "csrf": session["csrf"]}

    @app.get("/api/health")
    def health():
        g.db.execute(select(1))
        return {"status": "ok"}

    @app.get("/api/session")
    def current_session():
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(32)
        return {"user": user_data(g.user) if g.user else None, "csrf": session["csrf"]}

    @app.post("/api/register")
    @limiter.limit("5 per minute; 20 per hour")
    def register():
        if g.user:
            abort(409, description="Вы уже вошли в аккаунт.")
        data = payload()
        username, password = credentials(data, registering=True)
        user = User(username=username, name=field(data, "name", 2, 80),
                    password_hash=generate_password_hash(password), role="user")
        g.db.add(user)
        try:
            g.db.flush()
            return begin_login(user), 201
        except IntegrityError:
            g.db.rollback()
            abort(409, description="Этот логин уже занят.")

    @app.post("/api/login")
    @limiter.limit("10 per minute; 50 per hour")
    def login():
        username, password = credentials(payload())
        user = g.db.scalar(select(User).where(User.username == username))
        matches = check_password_hash(user.password_hash if user else dummy_password, password)
        if not user or not matches:
            abort(401, description="Неверный логин или пароль.")
        return begin_login(user)

    @app.post("/api/logout")
    def logout():
        if g.login_session:
            g.db.delete(g.login_session)
            g.db.commit()
        session.clear()
        session["csrf"] = secrets.token_urlsafe(32)
        return {"user": None, "csrf": session["csrf"]}

    @app.patch("/api/profile")
    @require_user()
    def profile():
        g.user.name = field(payload(), "name", 2, 80)
        g.db.commit()
        return {"user": user_data(g.user)}

    @app.post("/api/password")
    @require_user()
    @limiter.limit("5 per minute")
    def password_change():
        data = payload()
        old = field(data, "currentPassword", 1, 128, strip=False)
        new = field(data, "newPassword", 12, 128, strip=False)
        if not check_password_hash(g.user.password_hash, old):
            abort(400, description="Текущий пароль указан неверно.")
        g.user.password_hash = generate_password_hash(new)
        g.db.execute(delete(LoginSession).where(LoginSession.user_id == g.user.id))
        g.db.commit()
        g.login_session = None
        return begin_login(g.user)

    @app.get("/api/sessions")
    @require_user()
    def sessions():
        rows = g.db.scalars(select(LoginSession).where(
            LoginSession.user_id == g.user.id, LoginSession.expires_at > int(time.time())
        ).order_by(LoginSession.created_at.desc())).all()
        return {"sessions": [{"id": row.token_hash, "device": row.device,
                              "createdAt": iso(row.created_at),
                              "current": row.token_hash == g.login_session.token_hash} for row in rows]}

    @app.delete("/api/sessions/<id>")
    @require_user()
    def revoke_session(id):
        row = g.db.get(LoginSession, id)
        if not row or row.user_id != g.user.id:
            abort(404, description="Сессия не найдена.")
        if row.token_hash == g.login_session.token_hash:
            abort(400, description="Для текущей сессии используйте выход.")
        g.db.delete(row)
        g.db.commit()
        return {"ok": True}

    @app.get("/api/events")
    def public_events():
        query = select(Report).where(Report.status == "approved")
        category = request.args.get("category")
        if category:
            if category not in CATEGORIES:
                abort(400, description="Неизвестная категория.")
            query = query.where(Report.category == category)
        rows = g.db.scalars(query.order_by(Report.created_at.desc()).limit(1000)).all()
        return {"events": [report_data(row) for row in rows]}

    @app.post("/api/events")
    @require_user()
    @limiter.limit("10 per minute; 50 per hour")
    def submit_report():
        data = payload()
        category = field(data, "category", 1, 12)
        if category not in CATEGORIES:
            abort(400, description="Неизвестная категория.")
        lng, lat = data.get("lng"), data.get("lat")
        if any(isinstance(v, bool) or not isinstance(v, (int, float))
               for v in (lng, lat)) or not (-180 <= lng <= 180 and -85 <= lat <= 85):
            abort(400, description="Некорректные координаты.")
        report = Report(author_id=g.user.id, category=category, title=field(data, "title", 1, 100),
                        description=field(data, "description", 0, 500), lng=lng, lat=lat, status="pending")
        g.db.add(report)
        g.db.commit()
        return {"report": report_data(report, private=True)}, 201

    @app.get("/api/me/reports")
    @require_user()
    def my_reports():
        rows = g.db.scalars(select(Report).where(Report.author_id == g.user.id)
                            .order_by(Report.created_at.desc())).all()
        return {"reports": [report_data(row, private=True) for row in rows]}

    @app.post("/api/me/reports/<int:id>/withdraw")
    @require_user()
    def withdraw(id):
        result = g.db.execute(update(Report).where(
            Report.id == id, Report.author_id == g.user.id,
            Report.status.in_(("pending", "approved"))
        ).values(status="withdrawn"))
        if result.rowcount != 1:
            abort(404, description="Активное сообщение не найдено.")
        g.db.commit()
        return {"ok": True}

    @app.get("/api/me/favorites")
    @require_user()
    def favorites():
        rows = g.db.execute(select(Favorite.id, Report).join(Report, Report.id == Favorite.report_id)
                            .where(Favorite.user_id == g.user.id, Report.status == "approved")
                            .order_by(Favorite.created_at.desc())).all()
        return {"favorites": [{"id": id, "event": report_data(report)} for id, report in rows]}

    @app.post("/api/me/favorites")
    @require_user()
    def add_favorite():
        id = payload().get("reportId")
        if isinstance(id, bool) or not isinstance(id, int) or id < 1:
            abort(400, description="Некорректный идентификатор.")
        row = g.db.get(Report, id)
        if not row or row.status != "approved":
            abort(404, description="Событие не найдено.")
        g.db.add(Favorite(user_id=g.user.id, report_id=id))
        try:
            g.db.commit()
        except IntegrityError:
            g.db.rollback()
        return {"ok": True}

    @app.delete("/api/me/favorites/<int:id>")
    @require_user()
    def remove_favorite(id):
        result = g.db.execute(delete(Favorite).where(Favorite.id == id, Favorite.user_id == g.user.id))
        if result.rowcount != 1:
            abort(404, description="Запись не найдена.")
        g.db.commit()
        return {"ok": True}

    @app.post("/api/events/<int:id>/complaints")
    @require_user()
    @limiter.limit("10 per minute")
    def complain(id):
        row = g.db.get(Report, id)
        if not row or row.status != "approved":
            abort(404, description="Событие не найдено.")
        g.db.add(Complaint(user_id=g.user.id, report_id=id, reason=field(payload(), "reason", 5, 500)))
        try:
            g.db.commit()
        except IntegrityError:
            g.db.rollback()
            abort(409, description="Вы уже отправили жалобу на это событие.")
        return {"ok": True}, 201

    @app.get("/api/admin/reports")
    @require_user(admin=True)
    def moderation_queue():
        state = request.args.get("status", "pending")
        query = select(Report, User.username).join(User, User.id == Report.author_id)
        if state != "all":
            if state not in ("pending", "approved", "rejected", "withdrawn"):
                abort(400, description="Неизвестный статус.")
            query = query.where(Report.status == state)
        rows = g.db.execute(query.order_by(Report.created_at.desc()).limit(200)).all()
        return {"reports": [dict(report_data(row, private=True), author=username) for row, username in rows]}

    @app.patch("/api/admin/reports/<int:id>")
    @require_user(admin=True)
    def moderate(id):
        data = payload()
        state = field(data, "status", 1, 12)
        if state not in ("approved", "rejected"):
            abort(400, description="Недопустимый статус.")
        note = field(data, "note", 0, 500)
        if state == "rejected" and not note:
            abort(400, description="Укажите причину отклонения.")
        result = g.db.execute(update(Report).where(Report.id == id,
            Report.status.in_(("pending", "approved", "rejected")))
            .values(status=state, moderation_note=note, reviewed_by=g.user.id, reviewed_at=utc_now()))
        if result.rowcount != 1:
            abort(404, description="Сообщение не найдено или отозвано.")
        g.db.commit()
        return {"ok": True}

    @app.get("/api/admin/complaints")
    @require_user(admin=True)
    def complaints():
        rows = g.db.execute(select(Complaint, Report, User.username)
            .join(Report, Report.id == Complaint.report_id).join(User, User.id == Complaint.user_id)
            .where(Complaint.status == "pending").order_by(Complaint.created_at.desc()).limit(200)).all()
        return {"complaints": [{"id": item.id, "reason": item.reason, "event": report_data(report, private=True),
                                "author": username, "createdAt": iso(item.created_at)} for item, report, username in rows]}

    @app.post("/api/admin/complaints/<int:id>/resolve")
    @require_user(admin=True)
    def resolve_complaint(id):
        row = g.db.get(Complaint, id)
        if not row or row.status != "pending":
            abort(404, description="Жалоба не найдена.")
        row.status = "resolved"
        g.db.commit()
        return {"ok": True}

    @app.get("/api/admin/users")
    @require_user(admin=True)
    def users():
        rows = g.db.scalars(select(User).order_by(User.id.desc()).limit(200)).all()
        return {"users": [dict(user_data(row), createdAt=iso(row.created_at)) for row in rows]}

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def frontend(path):
        if path.startswith("api/") or path == "api":
            abort(404)
        dist = ROOT / "dist"
        if path.startswith("assets/") or (path and (dist / path).is_file()):
            return send_from_directory(dist, path)
        if not (dist / "index.html").is_file():
            return "Сначала выполните npm run build или запустите Vite.", 503
        return send_from_directory(dist, "index.html")

    @app.cli.command("init-db")
    def init_db():
        Base.metadata.create_all(engine)
        click.echo("База данных готова.")

    @app.cli.command("create-admin")
    @click.option("--username", prompt=True)
    @click.option("--name", prompt=True)
    @click.password_option()
    def create_admin(username, name, password):
        username = username.strip().lower()
        name = name.strip()
        if not USERNAME.fullmatch(username) or not 2 <= len(name) <= 80 or not 12 <= len(password) <= 128:
            raise click.ClickException("Логин 3–32 латинских символа, имя 2–80, пароль 12–128.")
        with Session(engine) as db:
            if db.scalar(select(User).where(User.username == username)):
                raise click.ClickException("Логин уже занят.")
            db.add(User(username=username, name=name, role="admin", password_hash=generate_password_hash(password)))
            db.commit()
        click.echo("Администратор создан.")

    return app
