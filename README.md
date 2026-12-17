# Loss Prevention Work Log (Intelligence Board)

A containerized Loss Prevention shift logging and incident intelligence board built with **FastAPI**, **PostgreSQL 16**, and a **React + Vite** SPA.

## Features

- **Live Incident & Observation Board:** Track floor observations, CCTV reviews, evidence gathering, pending Auror reports, and closed/NFA logs with stage filtering and full timeline audit trails.
- **Store Floor & Item Tracking:** Configurable store floors/departments, itemized merchandise entries (brand, item, colour, size, barcode/EAN, style number, price), and photo attachments.
- **Who's Online Presence:** Real-time active operator presence panel with 60-second heartbeat tracking.
- **Analytics & EOD Reporting:** Daily shift stats, CCTV/Auror metrics, automatic dated Markdown backups (`/app/backups`), and copy-ready End-of-Day summary export.
- **Ask Jeff AI Assistant Drawer:** Optional integration with an OpenAI-compatible Hermes/LLM API endpoint, with daily midnight reset and history archive.
- **Theme & PWA Support:** Light/dark mode, custom `tweakcn.com` theme import, and installable PWA manifest.

## Stack

- **Backend:** Python 3.12, FastAPI, `psycopg3`, Uvicorn (`backend/app/`)
- **Frontend:** React 19, Vite 6, Tailwind CSS v4 (`frontend/`)
- **Database:** PostgreSQL 16 (`db` service in `docker-compose.yml`)
- **Runtime Port:** `127.0.0.1:${APP_PORT:-8780}:8000` (intended behind a TLS reverse proxy such as Nginx)

## Quick Start (Docker Compose)

1. Copy the example environment file and configure store/secret values (see `.env.example` for full inline documentation of every variable):
   ```bash
   cp .env.example .env
   ```
   Update at minimum:
   - `SHARED_PASSWORD` — office login password
   - `SESSION_SECRET` — random HMAC secret for session cookies
   - `API_KEY` — Bearer token for CLI / automation scripts
   - `POSTGRES_PASSWORD` — database password
   - `STORE_NAME`, `STORE_CODE`, `TIMEZONE`, `FLOORS`, `OPERATORS`

   > **Hermes / "Ask Jeff" is optional:** Leaving `HERMES_API_KEY` blank disables the Ask Jeff drawer and runs the entire Work Log board standalone. If enabling Ask Jeff on a local or remote Hermes host, set `HERMES_API_URL`, `HERMES_API_KEY`, and `LP_WORKLOG_SELF_URL` as documented in `.env.example`.

2. Build and start the stack:
   ```bash
   docker compose up -d --build
   ```

3. Verify health:
   ```bash
   curl http://127.0.0.1:8780/api/health
   ```

## Local Development

- **Backend:**
  ```bash
  cd backend
  pip install -r requirements.txt
  uvicorn app.main:app --reload --port 8000
  ```
- **Frontend:**
  ```bash
  cd frontend
  npm install
  npm run dev
  ```
