import json
import re
from datetime import datetime
from pathlib import Path
from . import config
from .db import get_conn

DATE_LINE_RE = re.compile(r"^- \*\*Date/Time \(Melbourne\):\*\*\s*(.+)$")
FIELD_RE = re.compile(r"^- \*\*(.+?):\*\*\s*(.*)$")
TIMESTAMP_RE = re.compile(r"(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?:\s+(AEDT|AEST))?")
AUROR_RE = re.compile(r"\b(e\d{7,10})\b")


def classify_imported_entry(dt_local: datetime, heading: str, observation: str, actions: str, outcome: str, notes: str) -> tuple[str, bool, str]:
    obs_low = observation.lower()
    out_low = outcome.lower()
    act_low = actions.lower()
    head_low = heading.lower()

    if "(ms security)" in head_low or "roster" in obs_low and "shift" in obs_low:
        return "schedule", False, "closed"

    admin_phrases = (
        "worklog set up",
        "work log set up",
        "lunch break",
        "break commenced",
        "break concluded",
        "shift commenced",
        "shift ended",
        "shift work log confirmed active",
        "end-of-day wrap-up",
        "auror cross-check completed",
        "follow-up reconciliation",
        "rolled forward at shift close",
    )
    if any(p in obs_low for p in admin_phrases):
        return "admin", False, "closed"

    # Explicit open items carried into 2026-12-11
    dt_key = dt_local.strftime("%Y-%m-%d %H:%M")
    open_map = {
        "2026-12-04 17:06": "cctv_review",
        "2026-12-10 12:51": "cctv_review",
        "2026-12-10 14:02": "cctv_review",
        "2026-12-10 15:12": "cctv_review",
        "2026-12-10 15:56": "auror_report",
    }
    if dt_key in open_map:
        return "incident", True, open_map[dt_key]

    # Everything prior to 2026-12-04 was explicitly reconciled/closed on 2026-12-04
    if dt_local.date().isoformat() < "2026-12-10":
        return "incident", True, "closed"

    # 2026-12-10 closed entries
    if any(p in out_low for p in ("no further action", "no follow-up", "recovered", "auror")) or "no eas" in obs_low:
        return "incident", True, "closed"

    return "incident", True, "closed"


def parse_markdown_file(path: Path) -> list[dict]:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    entries = []
    current_heading = ""
    current = None

    def flush():
        nonlocal current
        if current and current.get("raw_dt") and current.get("observation"):
            # Skip template lines
            if "YYYY-MM-DD" in current["raw_dt"]:
                current = None
                return
            entries.append(current)
        current = None

    last_field = None
    for line in lines:
        if line.startswith("## "):
            flush()
            current_heading = line[3:].strip()
            last_field = None
            continue
        if line.startswith("### End-of-day summary"):
            flush()
            break

        m_dt = DATE_LINE_RE.match(line)
        if m_dt:
            flush()
            current = {
                "heading": current_heading,
                "raw_dt": m_dt.group(1).strip(),
                "floor": "",
                "area": "",
                "observation": "",
                "actions_taken": "",
                "outcome": "",
                "notes": "",
            }
            last_field = "raw_dt"
            continue

        if current is None:
            continue

        m_f = FIELD_RE.match(line)
        if m_f:
            key = m_f.group(1).strip().lower()
            val = m_f.group(2).strip()
            if key.startswith("floor"):
                current["floor"] = val
                last_field = "floor"
            elif key == "area":
                current["area"] = val
                last_field = "area"
            elif key.startswith("event/observation"):
                current["observation"] = val
                last_field = "observation"
            elif key.startswith("actions taken"):
                current["actions_taken"] = val
                last_field = "actions_taken"
            elif key.startswith("outcome"):
                current["outcome"] = val
                last_field = "outcome"
            elif key.startswith("notes"):
                current["notes"] = val
                last_field = "notes"
            else:
                last_field = None
            continue

        # Multi-line continuation for observation/notes/etc.
        if last_field in ("observation", "actions_taken", "outcome", "notes") and line.strip():
            sep = "\n" if current[last_field] else ""
            current[last_field] += sep + line.rstrip()

    flush()
    return entries


def import_markdown_files(paths: list[Path]) -> dict:
    inserted = 0
    skipped = 0

    with get_conn() as conn:
        with conn.cursor() as cur:
            for p in sorted(paths):
                if not p.exists() or not p.is_file():
                    continue
                parsed = parse_markdown_file(p)
                for item in parsed:
                    m_ts = TIMESTAMP_RE.search(item["raw_dt"])
                    if not m_ts:
                        skipped += 1
                        continue
                    dt_str = f"{m_ts.group(1)} {m_ts.group(2)}"
                    dt_local = datetime.strptime(dt_str, "%Y-%m-%d %H:%M").replace(tzinfo=config.LOCAL_TZ)
                    approx = "approx" in item["raw_dt"].lower()

                    obs = item["observation"].strip()
                    actions = item["actions_taken"].strip()
                    outcome = item["outcome"].strip()
                    notes = item["notes"].strip()
                    floor = item["floor"].strip()
                    area = item["area"].strip()

                    # Deduplicate by exact event_time + observation
                    cur.execute(
                        """
                        SELECT id FROM incidents
                        WHERE event_time = %s AND observation = %s
                        LIMIT 1
                        """,
                        (dt_local, obs),
                    )
                    if cur.fetchone():
                        skipped += 1
                        continue

                    category, reportable, stage = classify_imported_entry(
                        dt_local, item["heading"], obs, actions, outcome, notes
                    )

                    auror_match = AUROR_RE.search(f"{obs} {actions} {outcome} {notes}")
                    auror_ref = auror_match.group(1) if auror_match else ""

                    # Auto-derive concise title
                    title_src = obs.splitlines()[0]
                    title = title_src[:90] + ("..." if len(title_src) > 90 else "")

                    cur.execute(
                        """
                        INSERT INTO incidents (
                            event_time, time_approx, shift_date, category, reportable,
                            stage, floor, area, title, observation, actions_taken,
                            outcome, notes, auror_ref, item_details, attachments,
                            source, created_by, updated_by
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, '[]'::jsonb, '[]'::jsonb, 'import', 'Steve', 'Steve')
                        """,
                        (
                            dt_local,
                            approx,
                            dt_local.date(),
                            category,
                            reportable,
                            stage,
                            floor,
                            area,
                            title,
                            obs,
                            actions,
                            outcome,
                            notes,
                            auror_ref,
                        ),
                    )
                    inserted += 1
        conn.commit()

    return {"inserted": inserted, "skipped": skipped}
