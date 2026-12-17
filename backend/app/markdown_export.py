import os
from datetime import date, datetime
from . import config
from .db import get_conn


def format_local_ts(dt: datetime) -> str:
    local_dt = dt.astimezone(config.LOCAL_TZ)
    tz_abbr = local_dt.tzname() or "AEDT"
    return f"{local_dt.strftime('%Y-%m-%d %H:%M')} {tz_abbr}"


def generate_eod_summary_text(shift_date: date) -> str:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT * FROM incidents
                WHERE shift_date = %s
                ORDER BY event_time ASC, id ASC
                """,
                (shift_date,),
            )
            day_rows = cur.fetchall()

            cur.execute(
                """
                SELECT * FROM incidents
                WHERE stage != 'closed' AND category = 'incident'
                ORDER BY event_time ASC, id ASC
                """
            )
            open_rows = cur.fetchall()

            cur.execute("SELECT value FROM app_settings WHERE key = 'store_config'")
            sc_row = cur.fetchone()
            store_cfg = sc_row["value"] if sc_row else {"store_name": config.STORE_NAME, "store_code": config.STORE_CODE}

    reportable_rows = [r for r in day_rows if r["reportable"] and r["category"] == "incident"]
    admin_count = len(day_rows) - len(reportable_rows)

    stage_labels = {s["id"]: s["label"] for s in config.STAGES}

    lines = [
        f"Title: {store_cfg.get('store_name', config.STORE_NAME)} (Store {store_cfg.get('store_code', config.STORE_CODE)}) — LP Daily Summary ({shift_date.isoformat()})",
        "",
        "Overview:",
        f"- {len(reportable_rows)} reportable LP incident(s)/observation(s) logged on {shift_date.isoformat()} ({admin_count} routine/admin entry/entries excluded).",
        f"- Currently open pipeline items across all shifts: {len(open_rows)}.",
        "",
        "Chronological Reportable Incidents / Log:",
    ]

    if not reportable_rows:
        lines.append("- No reportable LP incidents recorded for this date.")
    else:
        for r in reportable_rows:
            ts_str = format_local_ts(r["event_time"])
            if r["time_approx"]:
                ts_str += " (approx.)"
            loc_parts = [p for p in [r["floor"], r["area"]] if p]
            loc = " — ".join(loc_parts) if loc_parts else "Unspecified location"
            if r["stage"] == "closed" and (r.get("auror_submitted") or r.get("auror_ref")):
                st_label = "Auror Report Created (NFA)"
            else:
                st_label = stage_labels.get(r["stage"], r["stage"])
            lines.append(f"- {ts_str} | {loc} | [{st_label}]")
            lines.append(f"  Observation: {r['observation']}")
            if r["item_details"]:
                for item in r["item_details"]:
                    parts = [item.get("name") or item.get("brand") or "Item"]
                    if item.get("dj_style"):
                        parts.append(f"DJ Style {item['dj_style']}")
                    if item.get("barcode"):
                        parts.append(f"Barcode {item['barcode']}")
                    if item.get("price"):
                        parts.append(f"Price {item['price']}")
                    lines.append(f"  Item: {' | '.join(parts)}")
            if r["actions_taken"]:
                lines.append(f"  Actions: {r['actions_taken']}")
            if r["auror_ref"]:
                lines.append(f"  Auror Ref: {r['auror_ref']}")
            if r["outcome"]:
                lines.append(f"  Outcome: {r['outcome']}")

    lines.append("")
    lines.append("Actions & Outcomes:")
    resolved_today = [r for r in reportable_rows if r["stage"] == "closed"]
    if not resolved_today:
        lines.append("- No reportable incidents closed on this date yet.")
    else:
        for r in resolved_today:
            ts_str = r["event_time"].astimezone(config.LOCAL_TZ).strftime("%H:%M %Z")
            loc = " ".join(p for p in [r["floor"], r["area"]] if p) or "Store"
            summary_tail = r["outcome"] or r["actions_taken"] or "Closed / NFA"
            if r["auror_ref"]:
                summary_tail += f" (Auror {r['auror_ref']})"
            lines.append(f"- {ts_str} {loc} -> {summary_tail}")

    lines.append("")
    lines.append("Outstanding Follow-ups:")
    if not open_rows:
        lines.append("- None. All follow-ups resolved.")
    else:
        for idx, r in enumerate(open_rows, 1):
            ts_str = format_local_ts(r["event_time"])
            loc = " — ".join(p for p in [r["floor"], r["area"]] if p) or "Location unspecified"
            st_lbl = stage_labels.get(r["stage"], r["stage"])
            desc = r["title"] or r["observation"][:140]
            lines.append(f"{idx}. [{st_lbl}] {ts_str} — {loc} — {desc}")

    return "\n".join(lines)


def export_markdown_snapshot(shift_date: date) -> str:
    os.makedirs(config.BACKUP_DIR, exist_ok=True)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT * FROM incidents
                WHERE shift_date = %s
                ORDER BY event_time ASC, id ASC
                """,
                (shift_date,),
            )
            rows = cur.fetchall()

    stage_labels = {s["id"]: s["label"] for s in config.STAGES}
    lines = [
        f"# David Jones Loss Prevention Daily Log — {shift_date.isoformat()}",
        "",
        f"## Daily entries — {shift_date.isoformat()} (LP)",
        "",
    ]

    for r in rows:
        ts_str = format_local_ts(r["event_time"])
        if r["time_approx"]:
            ts_str += " (approx.)"
        lines.extend(
            [
                f"- **Date/Time (Melbourne):** {ts_str}",
                f"- **Floor (L1 / G / LG):** {r['floor']}",
                f"- **Area:** {r['area']}",
                f"- **Stage:** {stage_labels.get(r['stage'], r['stage'])}",
                f"- **Event/Observation:** {r['observation']}",
                f"- **Actions Taken:** {r['actions_taken']}",
                f"- **Outcome/Follow-up:** {r['outcome']}",
                f"- **Notes:** {r['notes']}",
                "",
            ]
        )

    dated_path = os.path.join(config.BACKUP_DIR, f"dj-lp-log-{shift_date.isoformat()}.md")
    with open(dated_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    return dated_path
