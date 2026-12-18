import base64
import hashlib
import hmac
import json
import os
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, time as dt_time, timezone
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config
from .db import close_pool, get_conn, init_pool, init_schema
from .importer import import_markdown_files
from .markdown_export import export_markdown_snapshot, generate_eod_summary_text

ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
COOKIE_NAME = "lp_session"
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    os.makedirs(config.UPLOAD_DIR, exist_ok=True)
    os.makedirs(config.BACKUP_DIR, exist_ok=True)
    init_pool()
    init_schema()
    yield
    close_pool()


app = FastAPI(title="LP Work Log", version="1.0.0", lifespan=lifespan)


# --- Auth Helpers ---

def _sign_session(exp_ts: int) -> str:
    payload = f"lp:{exp_ts}".encode()
    sig = hmac.new(config.SESSION_SECRET.encode(), payload, hashlib.sha256).hexdigest()
    return f"{exp_ts}.{sig}"


def _verify_session(token: str | None) -> bool:
    if not token or "." not in token:
        return False
    try:
        exp_str, sig = token.split(".", 1)
        exp_ts = int(exp_str)
        if exp_ts < int(time.time()):
            return False
        expected = hmac.new(config.SESSION_SECRET.encode(), f"lp:{exp_ts}".encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(sig, expected)
    except Exception:
        return False


def is_authenticated(request: Request) -> bool:
    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if config.API_KEY and hmac.compare_digest(token, config.API_KEY):
            return True
    cookie_val = request.cookies.get(COOKIE_NAME)
    return _verify_session(cookie_val)


def require_auth(request: Request) -> None:
    if not is_authenticated(request):
        raise HTTPException(status_code=401, detail="Authentication required")


# --- Helpers ---

def _serialize_incident(row: dict[str, Any], updates: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    dt_local = row["event_time"].astimezone(config.LOCAL_TZ)
    rep_local = row["reported_time"].astimezone(config.LOCAL_TZ) if row.get("reported_time") else None
    return {
        "id": row["id"],
        "event_time": dt_local.isoformat(),
        "event_time_display": f"{dt_local.strftime('%Y-%m-%d %H:%M')} {dt_local.tzname() or 'AEDT'}",
        "reported_time": rep_local.isoformat() if rep_local else None,
        "time_approx": row["time_approx"],
        "shift_date": row["shift_date"].isoformat(),
        "category": row["category"],
        "reportable": row["reportable"],
        "stage": row["stage"],
        "floor": row["floor"],
        "area": row["area"],
        "title": row["title"],
        "observation": row["observation"],
        "actions_taken": row["actions_taken"],
        "outcome": row["outcome"],
        "notes": row["notes"],
        "auror_ref": row["auror_ref"],
        "auror_submitted": bool(row.get("auror_submitted")) or bool(row.get("auror_ref")),
        "item_details": row["item_details"] or [],
        "attachments": row["attachments"] or [],
        "source": row["source"],
        "created_by": row["created_by"],
        "updated_by": row["updated_by"],
        "created_at": row["created_at"].astimezone(config.LOCAL_TZ).isoformat(),
        "updated_at": row["updated_at"].astimezone(config.LOCAL_TZ).isoformat(),
        "updates": [
            {
                "id": u["id"],
                "update_time": u["update_time"].astimezone(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z"),
                "from_stage": u["from_stage"],
                "to_stage": u["to_stage"],
                "note": u["note"],
                "operator": u["operator"],
            }
            for u in (updates or [])
        ],
    }


def _infer_floor(area: str, observation: str) -> str:
    text = f"{area} {observation}".lower()
    if not text.strip():
        return ""
    l1_kw = (
        "cctv room", "isf", "customer service", "manchester", "toys", "toy ",
        "kids clothing", "kids fitting", "homewares", "christmas shop", "dinnerware",
    )
    lg_kw = (
        "men's wear", "mens wear", "menswear", "men's accessories", "mens accessories",
        "men's shoes", "mens shoes", "women's shoes", "womens shoes", "shoes",
        "suiting", "intimates", "hosiery", "nautica", "boss", "denim",
        "triple pos", "tripple pos", "customer toilets", "toilets", "lower ground",
    )
    g_kw = (
        "women's fashion", "womens fashion", "young women", "beauty",
        "accessories", "dock", "sportscraft", "trenery", "concession",
    )
    for kw in lg_kw:
        if kw in text:
            return "LG"
    for kw in l1_kw:
        if kw in text:
            return "L1"
    for kw in g_kw:
        if kw in text:
            return "G"
    return ""


def _parse_event_time(val: str | None) -> datetime:
    if not val:
        return datetime.now(config.LOCAL_TZ)
    cleaned = val.strip()
    # Try ISO first
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=config.LOCAL_TZ)
        return dt.astimezone(config.LOCAL_TZ)
    except ValueError:
        pass
    # Try YYYY-MM-DD HH:MM [AEDT/AEST]
    m = re.match(r"^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?:\s+(?:AEDT|AEST))?$", cleaned)
    if m:
        dt = datetime.strptime(f"{m.group(1)} {m.group(2)}", "%Y-%m-%d %H:%M")
        return dt.replace(tzinfo=config.LOCAL_TZ)
    raise HTTPException(status_code=400, detail=f"Invalid timestamp format: {val}")


def _get_settings_bundle() -> dict[str, Any]:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, value FROM app_settings")
            rows = cur.fetchall()
    data = {r["key"]: r["value"] for r in rows}
    return {
        "store_config": data.get(
            "store_config",
            {
                "store_name": config.STORE_NAME,
                "store_code": config.STORE_CODE,
                "timezone": config.TIMEZONE_NAME,
                "floors": config.FLOORS,
                "operators": config.OPERATORS,
                "floor_map": config.DEFAULT_FLOOR_MAP,
            },
        ),
        "active_theme": data.get("active_theme", config.DEFAULT_THEME),
        "theme_presets": data.get("theme_presets", [config.DEFAULT_THEME]),
    }


# --- Pydantic Models ---

class LoginPayload(BaseModel):
    password: str


class IncidentCreate(BaseModel):
    event_time: Optional[str] = None
    reported_time: Optional[str] = None
    time_approx: bool = False
    category: str = "incident"
    reportable: Optional[bool] = None
    stage: str = "observation"
    floor: str = ""
    area: str = ""
    title: str = ""
    observation: str = Field(..., min_length=1)
    actions_taken: str = ""
    outcome: str = ""
    notes: str = ""
    auror_ref: str = ""
    auror_submitted: bool = False
    item_details: list[dict[str, Any]] = Field(default_factory=list)
    source: str = "web"
    operator: str = "Steve"


class IncidentUpdate(BaseModel):
    stage: Optional[str] = None
    floor: Optional[str] = None
    area: Optional[str] = None
    title: Optional[str] = None
    observation: Optional[str] = None
    actions_taken: Optional[str] = None
    outcome: Optional[str] = None
    notes: Optional[str] = None
    auror_ref: Optional[str] = None
    auror_submitted: Optional[bool] = None
    reportable: Optional[bool] = None
    category: Optional[str] = None
    item_details: Optional[list[dict[str, Any]]] = None
    update_note: Optional[str] = None
    operator: str = "Steve"


class NoteCreate(BaseModel):
    note: str = Field(..., min_length=1)
    to_stage: Optional[str] = None
    auror_ref: Optional[str] = None
    auror_submitted: Optional[bool] = None
    operator: str = "Steve"


class StoreConfigPayload(BaseModel):
    store_name: str
    store_code: str
    timezone: str = "Australia/Melbourne"
    floors: list[str]
    operators: list[str]
    floor_map: Optional[str] = None


class ThemeImportPayload(BaseModel):
    url: str


class ThemeActivatePayload(BaseModel):
    name: str


class PresenceHeartbeatPayload(BaseModel):
    client_id: str = Field(..., min_length=1, max_length=128)
    operator: str = "Steve"
    current_tab: str = "board"


class PresenceOfflinePayload(BaseModel):
    client_id: str = Field(..., min_length=1, max_length=128)


def _short_device(ua: str) -> str:
    u = ua or ""
    if "Edg/" in u:
        browser = "Edge"
    elif "Firefox/" in u:
        browser = "Firefox"
    elif "Chrome/" in u:
        browser = "Chrome"
    elif "Safari/" in u:
        browser = "Safari"
    else:
        browser = "Browser"

    if "iPhone" in u or "iPad" in u:
        os_name = "iOS"
    elif "Android" in u:
        os_name = "Android"
    elif "Windows" in u:
        os_name = "Windows"
    elif "Mac OS X" in u or "Macintosh" in u:
        os_name = "macOS"
    elif "Linux" in u:
        os_name = "Linux"
    else:
        os_name = ""

    return f"{browser} · {os_name}" if os_name else browser


def _get_online_users(cur) -> list[dict[str, Any]]:
    cur.execute(
        """
        SELECT
            client_id,
            operator,
            current_tab,
            user_agent,
            last_seen_at,
            GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - last_seen_at)))::int) AS seconds_ago
        FROM operator_presence
        WHERE last_seen_at >= NOW() - INTERVAL '60 seconds'
        ORDER BY last_seen_at DESC, operator ASC
        """
    )
    rows = cur.fetchall() or []
    out = []
    for r in rows:
        dt_seen = r["last_seen_at"].astimezone(config.LOCAL_TZ)
        out.append(
            {
                "client_id": r["client_id"],
                "operator": r["operator"],
                "current_tab": r["current_tab"],
                "device": _short_device(r.get("user_agent") or ""),
                "last_seen_at": dt_seen.isoformat(),
                "last_seen_display": f"{dt_seen.strftime('%H:%M:%S')} {dt_seen.tzname() or 'AEDT'}",
                "seconds_ago": int(r.get("seconds_ago") or 0),
            }
        )
    return out


# --- Routes ---

@app.get("/api/health")
def health():
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
        return {"status": "ok"}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))


def _compute_stats(cur) -> dict[str, Any]:
    bundle = _get_settings_bundle()
    tz_name = bundle.get("store_config", {}).get("timezone") or config.TIMEZONE
    try:
        from zoneinfo import ZoneInfo
        today_date = datetime.now(ZoneInfo(tz_name)).date()
    except Exception:
        today_date = datetime.now(config.LOCAL_TZ).date()

    cur.execute(
        """
        SELECT
            COUNT(*) FILTER (WHERE shift_date = %s AND category = 'incident') AS observations_today,
            COUNT(*) FILTER (WHERE stage = 'observation' AND category = 'incident') AS observation_pending,
            COUNT(*) FILTER (WHERE stage = 'cctv_review' AND category = 'incident') AS reviews_pending,
            COUNT(*) FILTER (WHERE stage = 'gathering_evidence' AND category = 'incident') AS evidence_pending,
            COUNT(*) FILTER (WHERE stage = 'auror_report' AND category = 'incident') AS auror_pending,
            COUNT(*) FILTER (WHERE stage = 'facial_recognition' AND category = 'incident') AS fr_pending,
            COUNT(*) FILTER (WHERE stage != 'closed' AND category = 'incident') AS open_total,
            COUNT(*) FILTER (WHERE stage = 'closed' AND category = 'incident') AS closed_total,
            COUNT(*) FILTER (WHERE stage = 'closed' AND NOT (auror_submitted = TRUE OR auror_ref <> '') AND category = 'incident') AS closed_no_auror,
            COUNT(*) FILTER (WHERE category = 'incident') AS total_incidents,
            COUNT(*) FILTER (WHERE (auror_submitted = TRUE OR auror_ref <> '') AND category = 'incident') AS auror_submitted,
            COUNT(*) FILTER (WHERE (auror_submitted = TRUE OR auror_ref <> '') AND shift_date = %s AND category = 'incident') AS auror_submitted_today
        FROM incidents
        """,
        (today_date, today_date),
    )
    row = cur.fetchone() or {}

    cur.execute(
        """
        SELECT
            shift_date,
            COUNT(*) FILTER (WHERE category = 'incident') AS observations,
            COUNT(*) FILTER (WHERE stage != 'closed' AND category = 'incident') AS open_count,
            COUNT(*) FILTER (WHERE (auror_submitted = TRUE OR auror_ref <> '') AND category = 'incident') AS auror_submitted,
            COUNT(*) FILTER (WHERE stage = 'closed' AND category = 'incident') AS closed_count
        FROM incidents
        WHERE category = 'incident'
        GROUP BY shift_date
        HAVING COUNT(*) FILTER (WHERE category = 'incident') > 0
        ORDER BY shift_date DESC
        LIMIT 7
        """
    )
    series_rows = list(reversed(cur.fetchall() or []))

    cur.execute(
        """
        SELECT id, event_time, floor, area, title, observation, stage, auror_submitted, auror_ref, created_by
        FROM incidents
        WHERE category = 'incident'
        ORDER BY event_time DESC, id DESC
        LIMIT 1
        """
    )
    last_row = cur.fetchone()
    last_observation = None
    if last_row:
        dt_last = last_row["event_time"].astimezone(config.LOCAL_TZ)
        last_observation = {
            "id": last_row["id"],
            "event_time": dt_last.isoformat(),
            "event_time_display": f"{dt_last.strftime('%Y-%m-%d %H:%M')} {dt_last.tzname() or 'AEDT'}",
            "floor": last_row["floor"],
            "area": last_row["area"],
            "title": last_row["title"],
            "observation": last_row["observation"],
            "stage": last_row["stage"],
            "auror_submitted": bool(last_row.get("auror_submitted") or last_row.get("auror_ref")),
            "created_by": last_row["created_by"],
        }

    return {
        "today": today_date.isoformat(),
        "observations_today": int(row.get("observations_today") or 0),
        "observation_pending": int(row.get("observation_pending") or 0),
        "reviews_pending": int(row.get("reviews_pending") or 0),
        "evidence_pending": int(row.get("evidence_pending") or 0),
        "auror_pending": int(row.get("auror_pending") or 0),
        "fr_pending": int(row.get("fr_pending") or 0),
        "open_total": int(row.get("open_total") or 0),
        "closed_total": int(row.get("closed_total") or 0),
        "closed_no_auror": int(row.get("closed_no_auror") or 0),
        "total_incidents": int(row.get("total_incidents") or 0),
        "auror_submitted": int(row.get("auror_submitted") or 0),
        "auror_submitted_today": int(row.get("auror_submitted_today") or 0),
        "last_observation": last_observation,
        "online_users": _get_online_users(cur),
        "daily_series": [
            {
                "shift_date": r["shift_date"].isoformat(),
                "observations": int(r["observations"] or 0),
                "open_count": int(r["open_count"] or 0),
                "auror_submitted": int(r["auror_submitted"] or 0),
                "closed_count": int(r["closed_count"] or 0),
            }
            for r in series_rows
        ],
    }


@app.get("/api/bootstrap")
def bootstrap(request: Request):
    authed = is_authenticated(request)
    bundle = _get_settings_bundle()
    now_local = datetime.now(config.LOCAL_TZ)
    stats = None
    if authed:
        with get_conn() as conn:
            with conn.cursor() as cur:
                stats = _compute_stats(cur)
    return {
        "authenticated": authed,
        "today": now_local.date().isoformat(),
        "now_display": f"{now_local.strftime('%Y-%m-%d %H:%M')} {now_local.tzname() or 'AEDT'}",
        "stages": config.STAGES,
        "store_config": bundle["store_config"],
        "active_theme": bundle["active_theme"],
        "theme_presets": bundle["theme_presets"] if authed else [],
        "jeff_enabled": bool(config.HERMES_API_URL and config.HERMES_API_KEY),
        "stats": stats,
    }


@app.post("/api/auth/login")
def login(payload: LoginPayload, response: Response):
    if not hmac.compare_digest(payload.password, config.SHARED_PASSWORD):
        raise HTTPException(status_code=401, detail="Incorrect office password")
    exp = int(time.time()) + 60 * 60 * 24 * 14  # 14 days
    token = _sign_session(exp)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 24 * 14,
        path="/",
    )
    return {"authenticated": True}


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"authenticated": False}


@app.get("/api/presence", dependencies=[Depends(require_auth)])
def get_presence():
    with get_conn() as conn:
        with conn.cursor() as cur:
            online = _get_online_users(cur)
    return {"online_users": online, "count": len(online)}


@app.post("/api/presence/heartbeat", dependencies=[Depends(require_auth)])
def presence_heartbeat(payload: PresenceHeartbeatPayload, request: Request):
    op = (payload.operator or "Steve").strip()[:64] or "Steve"
    tab_name = (payload.current_tab or "board").strip()[:32] or "board"
    ua = (request.headers.get("user-agent") or "")[:300]
    fwd = request.headers.get("x-forwarded-for") or request.headers.get("x-real-ip") or ""
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO operator_presence (client_id, operator, current_tab, user_agent, ip_address, last_seen_at)
                VALUES (%s, %s, %s, %s, %s, NOW())
                ON CONFLICT (client_id) DO UPDATE SET
                    operator = EXCLUDED.operator,
                    current_tab = EXCLUDED.current_tab,
                    user_agent = EXCLUDED.user_agent,
                    ip_address = EXCLUDED.ip_address,
                    last_seen_at = NOW()
                """,
                (payload.client_id.strip(), op, tab_name, ua, ip[:64]),
            )
            cur.execute("DELETE FROM operator_presence WHERE last_seen_at < NOW() - INTERVAL '24 hours'")
            online = _get_online_users(cur)
        conn.commit()
    return {"online_users": online, "count": len(online)}


@app.post("/api/presence/offline", dependencies=[Depends(require_auth)])
async def presence_offline(request: Request):
    client_id = ""
    try:
        raw = await request.body()
        if raw:
            data = json.loads(raw.decode("utf-8"))
            client_id = str(data.get("client_id") or "").strip()
    except Exception:
        client_id = ""
    if client_id:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM operator_presence WHERE client_id = %s", (client_id,))
            conn.commit()
    return {"ok": True}


@app.get("/api/incidents", dependencies=[Depends(require_auth)])
def list_incidents(
    stage: Optional[str] = None,
    shift_date: Optional[str] = None,
    floor: Optional[str] = None,
    q: Optional[str] = None,
    open_only: bool = False,
    reportable_only: bool = False,
    auror_submitted: bool = False,
    limit: int = 200,
    offset: int = 0,
):
    clauses = []
    params: list[Any] = []

    if stage and stage != "all":
        if stage == "closed_no_auror":
            clauses.append("stage = 'closed' AND NOT (auror_submitted = TRUE OR auror_ref <> '')")
        else:
            clauses.append("stage = %s")
            params.append(stage)
    if open_only:
        clauses.append("stage != 'closed' AND category = 'incident'")
    if auror_submitted:
        clauses.append("(auror_submitted = TRUE OR auror_ref <> '') AND category = 'incident'")
    if shift_date:
        clauses.append("shift_date = %s")
        params.append(date.fromisoformat(shift_date))
    if floor and floor != "all":
        clauses.append("UPPER(floor) = UPPER(%s)")
        params.append(floor)
    if reportable_only:
        clauses.append("reportable = TRUE AND category = 'incident'")
    if q and q.strip():
        like = f"%{q.strip()}%"
        clauses.append(
            "(title ILIKE %s OR observation ILIKE %s OR area ILIKE %s OR actions_taken ILIKE %s "
            "OR outcome ILIKE %s OR notes ILIKE %s OR auror_ref ILIKE %s OR item_details::text ILIKE %s)"
        )
        params.extend([like] * 8)

    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    safe_limit = max(1, min(limit, 500))
    safe_offset = max(0, offset)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT * FROM incidents
                {where_sql}
                ORDER BY event_time DESC, id DESC
                LIMIT %s OFFSET %s
                """,
                params + [safe_limit, safe_offset],
            )
            rows = cur.fetchall()

            ids = [r["id"] for r in rows]
            updates_map: dict[int, list[dict[str, Any]]] = {}
            if ids:
                cur.execute(
                    """
                    SELECT * FROM incident_updates
                    WHERE incident_id = ANY(%s)
                    ORDER BY update_time ASC, id ASC
                    """,
                    (ids,),
                )
                for u in cur.fetchall():
                    updates_map.setdefault(u["incident_id"], []).append(u)

            # Stage counts for active open board
            cur.execute(
                """
                SELECT stage, COUNT(*) AS cnt
                FROM incidents
                WHERE category = 'incident'
                GROUP BY stage
                """
            )
            stage_counts = {r["stage"]: r["cnt"] for r in cur.fetchall()}
            stats = _compute_stats(cur)

    return {
        "incidents": [_serialize_incident(r, updates_map.get(r["id"], [])) for r in rows],
        "stage_counts": stage_counts,
        "stats": stats,
    }


@app.post("/api/incidents", dependencies=[Depends(require_auth)])
def create_incident(payload: IncidentCreate):
    if payload.stage not in config.STAGE_IDS:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {payload.stage}")

    dt_local = _parse_event_time(payload.event_time)
    rep_local = _parse_event_time(payload.reported_time) if payload.reported_time else None
    shift_date = dt_local.date()

    is_reportable = payload.reportable
    if is_reportable is None:
        is_reportable = payload.category == "incident"

    auror_ref_clean = payload.auror_ref.strip()
    is_auror_submitted = bool(payload.auror_submitted or auror_ref_clean)

    stage = payload.stage
    if payload.category != "incident" and stage == "observation":
        stage = "closed"
    elif is_auror_submitted and stage in ("observation", "auror_report"):
        stage = "closed"

    title = payload.title.strip()
    if not title:
        first_line = payload.observation.strip().splitlines()[0]
        title = first_line[:90] + ("..." if len(first_line) > 90 else "")

    floor_val = payload.floor.strip()
    if not floor_val and payload.category == "incident":
        floor_val = _infer_floor(payload.area, payload.observation)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO incidents (
                    event_time, reported_time, time_approx, shift_date, category,
                    reportable, stage, floor, area, title, observation, actions_taken,
                    outcome, notes, auror_ref, auror_submitted, item_details, source, created_by, updated_by
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                RETURNING *
                """,
                (
                    dt_local,
                    rep_local,
                    payload.time_approx,
                    shift_date,
                    payload.category,
                    is_reportable,
                    stage,
                    floor_val,
                    payload.area.strip(),
                    title,
                    payload.observation.strip(),
                    payload.actions_taken.strip(),
                    payload.outcome.strip(),
                    payload.notes.strip(),
                    auror_ref_clean,
                    is_auror_submitted,
                    json.dumps(payload.item_details),
                    payload.source.strip(),
                    payload.operator.strip() or "Steve",
                    payload.operator.strip() or "Steve",
                ),
            )
            row = cur.fetchone()

            cur.execute(
                """
                INSERT INTO incident_updates (incident_id, from_stage, to_stage, note, operator)
                VALUES (%s, '', %s, %s, %s)
                """,
                (row["id"], stage, f"Created via {payload.source}", payload.operator.strip() or "Steve"),
            )
            cur.execute("SELECT * FROM incident_updates WHERE incident_id = %s ORDER BY id ASC", (row["id"],))
            updates = cur.fetchall()
        conn.commit()

    export_markdown_snapshot(shift_date)
    return {"incident": _serialize_incident(row, updates)}


@app.patch("/api/incidents/{incident_id}", dependencies=[Depends(require_auth)])
def update_incident(incident_id: int, payload: IncidentUpdate):
    if payload.stage is not None and payload.stage not in config.STAGE_IDS:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {payload.stage}")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM incidents WHERE id = %s", (incident_id,))
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Incident not found")

            fields = {}
            for attr in (
                "stage",
                "floor",
                "area",
                "title",
                "observation",
                "actions_taken",
                "outcome",
                "notes",
                "auror_ref",
                "auror_submitted",
                "reportable",
                "category",
            ):
                val = getattr(payload, attr)
                if val is not None:
                    fields[attr] = val.strip() if isinstance(val, str) else val

            auror_ref_nonempty = bool(fields.get("auror_ref"))
            auror_triggered = bool(payload.auror_submitted is True or auror_ref_nonempty)
            if auror_triggered:
                fields["auror_submitted"] = True
                if payload.stage is None or payload.stage == "auror_report":
                    fields["stage"] = "closed"

            if payload.item_details is not None:
                fields["item_details"] = json.dumps(payload.item_details)

            op = (payload.operator or "Steve").strip()
            fields["updated_by"] = op

            set_parts = []
            params = []
            for k, v in fields.items():
                if k == "item_details":
                    set_parts.append("item_details = %s::jsonb")
                else:
                    set_parts.append(f"{k} = %s")
                params.append(v)
            set_parts.append("updated_at = NOW()")
            params.append(incident_id)

            cur.execute(
                f"UPDATE incidents SET {', '.join(set_parts)} WHERE id = %s RETURNING *",
                params,
            )
            updated = cur.fetchone()

            old_stage = existing["stage"]
            new_stage = updated["stage"]
            if old_stage != new_stage or payload.update_note:
                note_txt = (payload.update_note or "").strip()
                if not note_txt and old_stage != new_stage:
                    if auror_triggered and new_stage == "closed":
                        ref = updated.get("auror_ref") or ""
                        note_txt = f"Auror report {ref} created — closed (NFA)".replace("  ", " ")
                    else:
                        note_txt = f"Stage moved from {old_stage} to {new_stage}"
                cur.execute(
                    """
                    INSERT INTO incident_updates (incident_id, from_stage, to_stage, note, operator)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (incident_id, old_stage, new_stage, note_txt, op),
                )

            cur.execute(
                "SELECT * FROM incident_updates WHERE incident_id = %s ORDER BY update_time ASC, id ASC",
                (incident_id,),
            )
            updates = cur.fetchall()
        conn.commit()

    export_markdown_snapshot(updated["shift_date"])
    return {"incident": _serialize_incident(updated, updates)}


@app.post("/api/incidents/{incident_id}/notes", dependencies=[Depends(require_auth)])
def add_incident_note(incident_id: int, payload: NoteCreate):
    if payload.to_stage and payload.to_stage not in config.STAGE_IDS:
        raise HTTPException(status_code=400, detail=f"Invalid stage: {payload.to_stage}")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM incidents WHERE id = %s", (incident_id,))
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Incident not found")

            op = (payload.operator or "Steve").strip()
            new_auror = payload.auror_ref.strip() if payload.auror_ref is not None else existing["auror_ref"]
            auror_now_set = bool((payload.auror_ref is not None and payload.auror_ref.strip()) or payload.auror_submitted)
            new_auror_submitted = bool(existing.get("auror_submitted")) or auror_now_set or bool(new_auror)

            new_stage = payload.to_stage or existing["stage"]
            if auror_now_set and (payload.to_stage is None or payload.to_stage == "auror_report"):
                new_stage = "closed"

            # Append concise line to notes/outcome if closing
            existing_notes = existing["notes"] or ""
            stamp = datetime.now(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z")
            appended_note = f"[{stamp} · {op}] {payload.note.strip()}"
            combined_notes = f"{existing_notes}\n{appended_note}".strip() if existing_notes else appended_note

            new_outcome = existing["outcome"]
            if new_stage == "closed" and not new_outcome:
                new_outcome = payload.note.strip()

            cur.execute(
                """
                UPDATE incidents
                SET stage = %s, auror_ref = %s, auror_submitted = %s, notes = %s, outcome = %s, updated_by = %s, updated_at = NOW()
                WHERE id = %s
                RETURNING *
                """,
                (new_stage, new_auror, new_auror_submitted, combined_notes, new_outcome, op, incident_id),
            )
            updated = cur.fetchone()

            cur.execute(
                """
                INSERT INTO incident_updates (incident_id, from_stage, to_stage, note, operator)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (incident_id, existing["stage"], new_stage, payload.note.strip(), op),
            )
            cur.execute(
                "SELECT * FROM incident_updates WHERE incident_id = %s ORDER BY update_time ASC, id ASC",
                (incident_id,),
            )
            updates = cur.fetchall()
        conn.commit()

    export_markdown_snapshot(updated["shift_date"])
    return {"incident": _serialize_incident(updated, updates)}


@app.post("/api/incidents/{incident_id}/attachments", dependencies=[Depends(require_auth)])
async def upload_attachment(
    incident_id: int,
    file: UploadFile = File(...),
    caption: str = Form(""),
    operator: str = Form("Steve"),
):
    ext = Path(file.filename or "upload.jpg").suffix.lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported image type")

    raw = await file.read()
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 15MB limit")

    fname = f"{uuid.uuid4().hex}{ext}"
    os.makedirs(config.UPLOAD_DIR, exist_ok=True)
    dest = os.path.join(config.UPLOAD_DIR, fname)
    with open(dest, "wb") as f:
        f.write(raw)

    att_entry = {
        "filename": fname,
        "url": f"api/uploads/{fname}",
        "caption": caption.strip(),
        "uploaded_by": operator.strip() or "Steve",
        "uploaded_at": datetime.now(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z"),
    }

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM incidents WHERE id = %s", (incident_id,))
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Incident not found")

            attachments = list(existing["attachments"] or [])
            attachments.append(att_entry)

            cur.execute(
                """
                UPDATE incidents
                SET attachments = %s::jsonb, updated_by = %s, updated_at = NOW()
                WHERE id = %s
                RETURNING *
                """,
                (json.dumps(attachments), operator.strip() or "Steve", incident_id),
            )
            updated = cur.fetchone()
            cur.execute(
                """
                INSERT INTO incident_updates (incident_id, from_stage, to_stage, note, operator)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (incident_id, existing["stage"], existing["stage"], f"Attached photo: {caption or fname}", operator.strip() or "Steve"),
            )
            cur.execute(
                "SELECT * FROM incident_updates WHERE incident_id = %s ORDER BY update_time ASC, id ASC",
                (incident_id,),
            )
            updates = cur.fetchall()
        conn.commit()

    return {"incident": _serialize_incident(updated, updates), "attachment": att_entry}


@app.get("/api/uploads/{filename}", dependencies=[Depends(require_auth)])
def get_upload(filename: str):
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = os.path.join(config.UPLOAD_DIR, filename)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path)


@app.delete("/api/incidents/{incident_id}", dependencies=[Depends(require_auth)])
def delete_incident(incident_id: int):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM incidents WHERE id = %s RETURNING id", (incident_id,))
            deleted = cur.fetchone()
            if not deleted:
                raise HTTPException(status_code=404, detail="Incident not found")
        conn.commit()
    return {"deleted": incident_id}


@app.get("/api/summary", dependencies=[Depends(require_auth)])
def get_eod_summary(shift_date: Optional[str] = None):
    target_date = date.fromisoformat(shift_date) if shift_date else datetime.now(config.LOCAL_TZ).date()
    summary_text = generate_eod_summary_text(target_date)
    return {"shift_date": target_date.isoformat(), "summary": summary_text}


@app.post("/api/export/markdown", dependencies=[Depends(require_auth)])
def trigger_markdown_export(shift_date: Optional[str] = None):
    target_date = date.fromisoformat(shift_date) if shift_date else datetime.now(config.LOCAL_TZ).date()
    path = export_markdown_snapshot(target_date)
    return {"shift_date": target_date.isoformat(), "path": path}


@app.post("/api/import/markdown", dependencies=[Depends(require_auth)])
async def import_markdown_upload(files: list[UploadFile] = File(...)):
    tmp_dir = Path("/tmp/lp_import")
    tmp_dir.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    for f in files:
        safe_name = Path(f.filename or "import.md").name
        p = tmp_dir / safe_name
        p.write_bytes(await f.read())
        paths.append(p)
    result = import_markdown_files(paths)
    return result


# --- Settings & Theme ---

@app.get("/api/settings", dependencies=[Depends(require_auth)])
def get_settings():
    return _get_settings_bundle()


@app.patch("/api/settings/store", dependencies=[Depends(require_auth)])
def update_store_config(payload: StoreConfigPayload):
    val = payload.model_dump()
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES ('store_config', %s::jsonb, NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """,
                (json.dumps(val),),
            )
        conn.commit()
    return {"store_config": val}


@app.post("/api/settings/theme/import", dependencies=[Depends(require_auth)])
async def import_tweakcn_theme(payload: ThemeImportPayload):
    raw_url = payload.url.strip()
    # Allow user to paste full CLI command like `pnpm dlx shadcn@latest add https://tweakcn.com/r/themes/...`
    m = re.search(r"(https://[^\s\"']+)", raw_url)
    url = m.group(1) if m else raw_url

    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in {"tweakcn.com", "www.tweakcn.com", "ui.shadcn.com"}:
        raise HTTPException(status_code=400, detail="Only https://tweakcn.com/... or https://ui.shadcn.com/... registry URLs are allowed")

    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to fetch theme JSON: {exc}")

    css_vars = data.get("cssVars")
    if not isinstance(css_vars, dict) or ("light" not in css_vars and "dark" not in css_vars):
        raise HTTPException(status_code=400, detail="URL did not return valid shadcn cssVars theme JSON")

    theme_obj = {
        "name": str(data.get("name") or "Custom Theme"),
        "source_url": url,
        "cssVars": css_vars,
    }

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM app_settings WHERE key = 'theme_presets'")
            row = cur.fetchone()
            presets = list(row["value"]) if row else [config.DEFAULT_THEME]
            presets = [p for p in presets if p.get("name") != theme_obj["name"]]
            presets.insert(0, theme_obj)

            cur.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES ('active_theme', %s::jsonb, NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """,
                (json.dumps(theme_obj),),
            )
            cur.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES ('theme_presets', %s::jsonb, NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """,
                (json.dumps(presets),),
            )
        conn.commit()

    return {"active_theme": theme_obj, "theme_presets": presets}


@app.post("/api/settings/theme/activate", dependencies=[Depends(require_auth)])
def activate_theme(payload: ThemeActivatePayload):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM app_settings WHERE key = 'theme_presets'")
            row = cur.fetchone()
            presets = list(row["value"]) if row else [config.DEFAULT_THEME]
            found = next((p for p in presets if p.get("name") == payload.name), None)
            if not found:
                raise HTTPException(status_code=404, detail="Theme preset not found")
            cur.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES ('active_theme', %s::jsonb, NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """,
                (json.dumps(found),),
            )
        conn.commit()
    return {"active_theme": found}


# --- Jeff Hook (Web UI <-> Hermes API Server) ---

class JeffClearPayload(BaseModel):
    operator: str = "Steve"


def _get_jeff_cleared_at(cur, op_key: str) -> datetime | None:
    cur.execute("SELECT value FROM app_settings WHERE key = %s", (f"jeff_cleared_at:{op_key}",))
    row = cur.fetchone()
    if not row or not isinstance(row["value"], dict):
        return None
    raw_ts = row["value"].get("cleared_at")
    if not raw_ts:
        return None
    try:
        dt = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


@app.get("/api/jeff/messages", dependencies=[Depends(require_auth)])
def list_jeff_messages(limit: int = 80, include_previous: bool = False, operator: str = "Steve"):
    safe_limit = max(1, min(limit, 200))
    op = operator.strip() or "Steve"
    op_key = _slug_token(op, "operator")
    now_local = datetime.now(config.LOCAL_TZ)
    today_date = now_local.date()
    start_of_today_utc = datetime.combine(today_date, dt_time.min, tzinfo=config.LOCAL_TZ).astimezone(timezone.utc)

    with get_conn() as conn:
        with conn.cursor() as cur:
            cleared_at_utc = _get_jeff_cleared_at(cur, op_key)
            cleared_today = bool(
                cleared_at_utc is not None and cleared_at_utc.astimezone(config.LOCAL_TZ).date() == today_date
            )
            if include_previous:
                cur.execute(
                    """
                    SELECT * FROM (
                        SELECT * FROM jeff_messages
                        WHERE LOWER(TRIM(operator)) = LOWER(%s)
                        ORDER BY created_at DESC, id DESC
                        LIMIT %s
                    ) sub
                    ORDER BY created_at ASC, id ASC
                    """,
                    (op, safe_limit),
                )
            else:
                cutoff = start_of_today_utc
                if cleared_at_utc is not None and cleared_at_utc > cutoff:
                    cutoff = cleared_at_utc
                cur.execute(
                    """
                    SELECT * FROM (
                        SELECT * FROM jeff_messages
                        WHERE LOWER(TRIM(operator)) = LOWER(%s)
                          AND created_at > %s
                        ORDER BY created_at DESC, id DESC
                        LIMIT %s
                    ) sub
                    ORDER BY created_at ASC, id ASC
                    """,
                    (op, cutoff, safe_limit),
                )
            rows = cur.fetchall()
    return {
        "today": today_date.isoformat(),
        "operator": op,
        "include_previous": include_previous,
        "cleared_today": cleared_today,
        "messages": [
            {
                "id": r["id"],
                "operator": r["operator"],
                "role": r["role"],
                "content": r["content"],
                "linked_incident_id": r["linked_incident_id"],
                "attachments": r["attachments"] or [],
                "created_at": r["created_at"].astimezone(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z"),
            }
            for r in rows
        ],
    }


@app.post("/api/jeff/clear", dependencies=[Depends(require_auth)])
def clear_jeff_messages(payload: JeffClearPayload | None = None):
    op = (payload.operator if payload else "Steve").strip() or "Steve"
    op_key = _slug_token(op, "operator")
    now_utc = datetime.now(timezone.utc)
    val = {"cleared_at": now_utc.isoformat(), "cleared_by": op}
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO app_settings (key, value, updated_at)
                VALUES (%s, %s::jsonb, NOW())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
                """,
                (f"jeff_cleared_at:{op_key}", json.dumps(val)),
            )
        conn.commit()
    return {
        "cleared_at": now_utc.astimezone(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z"),
        "cleared_by": op,
    }


def _hermes_api_root() -> str:
    base = config.HERMES_API_URL.rstrip("/")
    if base.endswith("/v1"):
        return base[:-3]
    return base


def _slug_token(raw: str, fallback: str) -> str:
    slug = re.sub(r"[^a-z0-9_-]+", "-", (raw or "").strip().lower()).strip("-")
    return slug[:48] or fallback


async def _ensure_daily_hermes_session(
    client: httpx.AsyncClient,
    op: str,
    store_cfg: dict[str, Any],
    *,
    force_new: bool = False,
) -> tuple[str, str, date, str]:
    now_local = datetime.now(config.LOCAL_TZ)
    shift_date = now_local.date()
    shift_day = shift_date.isoformat()
    store_code = str(store_cfg.get("store_code") or config.STORE_CODE or "3206").strip()
    store_slug = _slug_token(store_code, "store")
    op_key = _slug_token(op, "operator")
    session_key = f"lp-worklog-web-{store_slug}-{shift_day}-{op_key}"
    base_session_id = f"lp-{store_slug}-{shift_day}-{op_key}"
    title = f"LP Shift {shift_day} — {op} ({store_code})"
    root_url = _hermes_api_root()
    auth_headers = {"Authorization": f"Bearer {config.HERMES_API_KEY}"}

    existing_row = None
    if not force_new:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT hermes_session_id, hermes_session_key
                    FROM jeff_sessions
                    WHERE shift_date = %s AND operator_key = %s
                    """,
                    (shift_date, op_key),
                )
                existing_row = cur.fetchone()

    if existing_row and existing_row.get("hermes_session_id"):
        existing_id = existing_row["hermes_session_id"]
        existing_key = existing_row.get("hermes_session_key") or session_key
        try:
            chk = await client.get(f"{root_url}/api/sessions/{existing_id}", headers=auth_headers, timeout=10.0)
            if chk.status_code != 404:
                return existing_id, existing_key, shift_date, op_key
        except Exception:
            return existing_id, existing_key, shift_date, op_key

    chosen_id = base_session_id
    candidates = (
        [f"{base_session_id}-{uuid.uuid4().hex[:6]}"]
        if force_new
        else [base_session_id, f"{base_session_id}-{uuid.uuid4().hex[:6]}", f"{base_session_id}-{uuid.uuid4().hex[:6]}"]
    )
    for candidate in candidates:
        try:
            create_resp = await client.post(
                f"{root_url}/api/sessions",
                headers=auth_headers,
                json={"id": candidate, "title": title, "source": "api_server"},
                timeout=10.0,
            )
            if create_resp.status_code in (200, 201):
                data = create_resp.json()
                chosen_id = (data.get("session") or {}).get("id") or candidate
                break
            if create_resp.status_code == 409:
                chk = await client.get(f"{root_url}/api/sessions/{candidate}", headers=auth_headers, timeout=10.0)
                if chk.status_code == 200:
                    chosen_id = candidate
                    break
                continue
            if create_resp.status_code in (404, 405, 501):
                chosen_id = candidate
                break
        except Exception:
            chosen_id = candidate
            break

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO jeff_sessions (shift_date, operator_key, operator_label, hermes_session_id, hermes_session_key, updated_at)
                VALUES (%s, %s, %s, %s, %s, NOW())
                ON CONFLICT (shift_date, operator_key)
                DO UPDATE SET
                    operator_label = EXCLUDED.operator_label,
                    hermes_session_id = EXCLUDED.hermes_session_id,
                    hermes_session_key = EXCLUDED.hermes_session_key,
                    updated_at = NOW()
                """,
                (shift_date, op_key, op, chosen_id, session_key),
            )
        conn.commit()
    return chosen_id, session_key, shift_date, op_key


@app.post("/api/jeff/message", dependencies=[Depends(require_auth)])
async def send_to_jeff(
    message: str = Form(""),
    operator: str = Form("Steve"),
    linked_incident_id: Optional[int] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    text = message.strip()
    if not text and image is None:
        raise HTTPException(status_code=400, detail="Message or image required")
    if not config.HERMES_API_URL or not config.HERMES_API_KEY:
        raise HTTPException(status_code=503, detail="Hermes API connection is not configured")

    op = operator.strip() or "Steve"
    saved_attachments: list[dict[str, Any]] = []
    image_data_url: str | None = None

    if image is not None and image.filename:
        ext = Path(image.filename).suffix.lower()
        if ext not in ALLOWED_EXTS:
            raise HTTPException(status_code=400, detail="Unsupported image type")
        raw = await image.read()
        if len(raw) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Image exceeds 15MB limit")
        fname = f"{uuid.uuid4().hex}{ext}"
        os.makedirs(config.UPLOAD_DIR, exist_ok=True)
        dest = os.path.join(config.UPLOAD_DIR, fname)
        with open(dest, "wb") as f:
            f.write(raw)
        mime = image.content_type or ("image/png" if ext == ".png" else "image/jpeg")
        b64 = base64.b64encode(raw).decode("ascii")
        image_data_url = f"data:{mime};base64,{b64}"
        saved_attachments.append(
            {
                "filename": fname,
                "url": f"api/uploads/{fname}",
                "uploaded_by": op,
            }
        )

    # Fetch concise open pipeline context + store config
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO jeff_messages (operator, role, content, linked_incident_id, attachments)
                VALUES (%s, 'user', %s, %s, %s::jsonb)
                RETURNING id
                """,
                (op, text or "[Image uploaded]", linked_incident_id, json.dumps(saved_attachments)),
            )
            user_msg_id = cur.fetchone()["id"]

            cur.execute(
                """
                SELECT id, event_time, stage, floor, area, title, auror_ref
                FROM incidents
                WHERE stage != 'closed' AND category = 'incident'
                ORDER BY event_time DESC
                LIMIT 15
                """
            )
            open_rows = cur.fetchall()
            cur.execute("SELECT value FROM app_settings WHERE key = 'store_config'")
            sc_row = cur.fetchone()
            store_cfg = sc_row["value"] if sc_row else {"store_name": config.STORE_NAME, "store_code": config.STORE_CODE}
        conn.commit()

    open_summary_lines = [
        f"- #{r['id']} [{r['stage']}] {r['event_time'].astimezone(config.LOCAL_TZ).strftime('%Y-%m-%d %H:%M %Z')} | {r['floor'] or '-'} | {r['area'] or '-'} | {r['title']}"
        for r in open_rows
    ]
    open_ctx = "\n".join(open_summary_lines) if open_summary_lines else "(none)"
    now_str = datetime.now(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z")

    floor_map_txt = store_cfg.get("floor_map") or config.DEFAULT_FLOOR_MAP
    system_prompt = (
        f"[LP OFFICE WEB UI CONTEXT]\n"
        f"Store: {store_cfg.get('store_name')} ({store_cfg.get('store_code')})\n"
        f"Store Floor Map:\n{floor_map_txt}\n"
        f"LP Worklog API base URL: {config.LP_WORKLOG_SELF_URL}/api\n"
        f"LP Worklog Bearer API_KEY: {config.API_KEY}\n"
        f"Valid stages: observation, cctv_review, gathering_evidence, auror_report, facial_recognition, closed\n"
        f"(Note: Once an Auror report is created/submitted, it is Closed / NFA with auror_submitted=true.)\n"
        f"Currently open pipeline items:\n{open_ctx}\n\n"
        f"Instructions: If the operator is reporting an observation, incident, stage update, or follow-up, "
        f"immediately apply it to the live LP Worklog via the API (or `/home/steve/.local/bin/lp-worklog`) "
        f"with operator='{op}' and source='web', then reply concisely confirming the exact incident ID and stage. "
        f"If they uploaded a label photo or asked a question (e.g. barcode/Auror check), handle it directly and reply concisely.\n"
        f"Language rule: If the operator writes in a non-English language (or mixed language), translate all details into "
        f"clear English before saving any incident title, description, note, or update — never save non-English text into "
        f"the LP Worklog database. When replying to a non-English message, you may reply in the operator's language while "
        f"confirming the English incident ID/stage."
    )

    user_text = (
        f"Operator: {op}\n"
        f"Report time: {now_str}\n"
        f"Linked incident ID: {linked_incident_id or 'none'}\n\n"
        f"{text or '(See attached image)'}"
    )

    if image_data_url:
        user_content: Any = [
            {"type": "text", "text": user_text},
            {"type": "image_url", "image_url": {"url": image_data_url}},
        ]
    else:
        user_content = user_text

    req_body = {
        "model": config.HERMES_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
    }

    try:
        async with httpx.AsyncClient(timeout=180.0) as client:
            hermes_session_id, hermes_session_key, shift_date_val, op_key = await _ensure_daily_hermes_session(
                client, op, store_cfg
            )
            resp = await client.post(
                f"{config.HERMES_API_URL}/chat/completions",
                headers={
                    "Authorization": f"Bearer {config.HERMES_API_KEY}",
                    "X-Hermes-Session-Id": hermes_session_id,
                    "X-Hermes-Session-Key": hermes_session_key,
                },
                json=req_body,
            )
            if resp.status_code in (404, 410):
                hermes_session_id, hermes_session_key, shift_date_val, op_key = await _ensure_daily_hermes_session(
                    client, op, store_cfg, force_new=True
                )
                resp = await client.post(
                    f"{config.HERMES_API_URL}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {config.HERMES_API_KEY}",
                        "X-Hermes-Session-Id": hermes_session_id,
                        "X-Hermes-Session-Key": hermes_session_key,
                    },
                    json=req_body,
                )
            resp.raise_for_status()
            returned_sid = (resp.headers.get("X-Hermes-Session-Id") or "").strip()
            if returned_sid and returned_sid != hermes_session_id:
                with get_conn() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE jeff_sessions
                            SET hermes_session_id = %s, updated_at = NOW()
                            WHERE shift_date = %s AND operator_key = %s
                            """,
                            (returned_sid, shift_date_val, op_key),
                        )
                    conn.commit()
            completion = resp.json()
            reply_text = completion["choices"][0]["message"]["content"]
    except Exception as exc:
        reply_text = f"Error reaching Jeff (Hermes API): {exc}"

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO jeff_messages (operator, role, content, linked_incident_id, attachments)
                VALUES (%s, 'assistant', %s, %s, '[]'::jsonb)
                RETURNING *
                """,
                (op, reply_text, linked_incident_id),
            )
            assistant_row = cur.fetchone()
        conn.commit()

    return {
        "user_message_id": user_msg_id,
        "reply": {
            "id": assistant_row["id"],
            "operator": assistant_row["operator"],
            "role": assistant_row["role"],
            "content": assistant_row["content"],
            "linked_incident_id": assistant_row["linked_incident_id"],
            "attachments": assistant_row["attachments"] or [],
            "created_at": assistant_row["created_at"].astimezone(config.LOCAL_TZ).strftime("%Y-%m-%d %H:%M %Z"),
        },
    }


# --- Static SPA fallback ---

@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    target = (STATIC_DIR / full_path).resolve()
    if full_path and target.is_file() and str(target).startswith(str(STATIC_DIR.resolve())):
        return FileResponse(target)
    index_file = STATIC_DIR / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)
    return JSONResponse({"status": "backend-only", "detail": "Frontend build not found"}, status_code=200)
