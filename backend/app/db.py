import json
import time
from contextlib import contextmanager
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from . import config

pool: ConnectionPool | None = None


def init_pool() -> ConnectionPool:
    global pool
    if pool is None:
        pool = ConnectionPool(
            conninfo=config.DATABASE_URL,
            min_size=1,
            max_size=10,
            kwargs={"row_factory": dict_row},
        )
    return pool


def close_pool() -> None:
    global pool
    if pool is not None:
        pool.close()
        pool = None


@contextmanager
def get_conn():
    p = init_pool()
    with p.connection() as conn:
        yield conn


def init_schema() -> None:
    # Retry briefly in case Postgres is still finishing startup
    for attempt in range(10):
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS incidents (
                            id SERIAL PRIMARY KEY,
                            event_time TIMESTAMPTZ NOT NULL,
                            reported_time TIMESTAMPTZ NULL,
                            time_approx BOOLEAN NOT NULL DEFAULT FALSE,
                            shift_date DATE NOT NULL,
                            category TEXT NOT NULL DEFAULT 'incident',
                            reportable BOOLEAN NOT NULL DEFAULT TRUE,
                            stage TEXT NOT NULL DEFAULT 'observation',
                            floor TEXT NOT NULL DEFAULT '',
                            area TEXT NOT NULL DEFAULT '',
                            title TEXT NOT NULL DEFAULT '',
                            observation TEXT NOT NULL,
                            actions_taken TEXT NOT NULL DEFAULT '',
                            outcome TEXT NOT NULL DEFAULT '',
                            notes TEXT NOT NULL DEFAULT '',
                            auror_ref TEXT NOT NULL DEFAULT '',
                            auror_submitted BOOLEAN NOT NULL DEFAULT FALSE,
                            item_details JSONB NOT NULL DEFAULT '[]'::jsonb,
                            attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
                            source TEXT NOT NULL DEFAULT 'web',
                            created_by TEXT NOT NULL DEFAULT 'Steve',
                            updated_by TEXT NOT NULL DEFAULT 'Steve',
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );

                        CREATE INDEX IF NOT EXISTS idx_incidents_shift_date ON incidents(shift_date DESC);
                        CREATE INDEX IF NOT EXISTS idx_incidents_stage ON incidents(stage);
                        CREATE INDEX IF NOT EXISTS idx_incidents_event_time ON incidents(event_time DESC);

                        ALTER TABLE incidents ADD COLUMN IF NOT EXISTS auror_submitted BOOLEAN NOT NULL DEFAULT FALSE;
                        UPDATE incidents SET auror_submitted = TRUE WHERE auror_ref <> '' AND auror_submitted = FALSE;

                        CREATE TABLE IF NOT EXISTS incident_updates (
                            id SERIAL PRIMARY KEY,
                            incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
                            update_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            from_stage TEXT NOT NULL DEFAULT '',
                            to_stage TEXT NOT NULL DEFAULT '',
                            note TEXT NOT NULL DEFAULT '',
                            operator TEXT NOT NULL DEFAULT 'Steve'
                        );

                        CREATE INDEX IF NOT EXISTS idx_incident_updates_incident_id ON incident_updates(incident_id);

                        CREATE TABLE IF NOT EXISTS app_settings (
                            key TEXT PRIMARY KEY,
                            value JSONB NOT NULL,
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );

                        CREATE TABLE IF NOT EXISTS jeff_messages (
                            id SERIAL PRIMARY KEY,
                            operator TEXT NOT NULL DEFAULT 'Steve',
                            role TEXT NOT NULL,
                            content TEXT NOT NULL,
                            linked_incident_id INTEGER NULL REFERENCES incidents(id) ON DELETE SET NULL,
                            attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );

                        CREATE TABLE IF NOT EXISTS operator_presence (
                            client_id TEXT PRIMARY KEY,
                            operator TEXT NOT NULL DEFAULT 'Steve',
                            current_tab TEXT NOT NULL DEFAULT 'board',
                            user_agent TEXT NOT NULL DEFAULT '',
                            ip_address TEXT NOT NULL DEFAULT '',
                            last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );

                        CREATE INDEX IF NOT EXISTS idx_operator_presence_last_seen
                            ON operator_presence(last_seen_at DESC);

                        CREATE TABLE IF NOT EXISTS jeff_sessions (
                            shift_date DATE NOT NULL,
                            operator_key TEXT NOT NULL,
                            operator_label TEXT NOT NULL DEFAULT '',
                            hermes_session_id TEXT NOT NULL,
                            hermes_session_key TEXT NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                            PRIMARY KEY (shift_date, operator_key)
                        );
                        """
                    )

                    default_store = {
                        "store_name": config.STORE_NAME,
                        "store_code": config.STORE_CODE,
                        "timezone": config.TIMEZONE_NAME,
                        "floors": config.FLOORS,
                        "operators": config.OPERATORS,
                    }
                    cur.execute(
                        """
                        INSERT INTO app_settings (key, value)
                        VALUES ('store_config', %s::jsonb)
                        ON CONFLICT (key) DO NOTHING
                        """,
                        (json.dumps(default_store),),
                    )
                    cur.execute(
                        """
                        INSERT INTO app_settings (key, value)
                        VALUES ('active_theme', %s::jsonb)
                        ON CONFLICT (key) DO NOTHING
                        """,
                        (json.dumps(config.DEFAULT_THEME),),
                    )
                    cur.execute(
                        """
                        INSERT INTO app_settings (key, value)
                        VALUES ('theme_presets', %s::jsonb)
                        ON CONFLICT (key) DO NOTHING
                        """,
                        (json.dumps([config.DEFAULT_THEME]),),
                    )
                conn.commit()
            return
        except Exception:
            if attempt == 9:
                raise
            time.sleep(1.5)
