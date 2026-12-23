# GWCET Live Tracker & Smart Campus Navigator

Django + Channels (Daphne) college management and indoor navigation web app featuring a 2D floor plan, interactive Three.js 3D campus viewer, A* pathfinding, QR location anchors, and WebSocket location sharing.

## Quick Start (Local)

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Copy environment template and set DEBUG=1 (and SECRET_KEY in production)
Copy-Item .env.example .env
$env:DEBUG = "1"

python manage.py migrate
python manage.py seed_gwcet
python manage.py runserver
```

Open `http://127.0.0.1:8000/`.

## Environment Variables

See [`.env.example`](.env.example):

- `DEBUG` — set to `1` for local development (defaults to `0`).
- `SECRET_KEY` (or `DJANGO_SECRET_KEY`) — required when `DEBUG=0`; in `DEBUG=1` a random ephemeral key is generated if unset.
- `ALLOWED_HOSTS` — comma-separated list (defaults to `127.0.0.1,localhost,testserver`).
- `CORS_ALLOW_ALL_ORIGINS` — optional boolean (defaults to `1` in debug mode, `0` otherwise).
- `CORS_ALLOWED_ORIGINS` — comma-separated extra allowed origins.
- `SEED_DEFAULT_PASSWORD` / `SEED_ADMIN_PASSWORD` — optional overrides for `seed_data` (random passwords are generated if unset).

## Docker & GitHub Container Registry

Run locally with Docker Compose:

```bash
docker compose up --build
```

Published container image (built automatically on pushes to `main` and `v*` tags via `.github/workflows/docker-publish.yml`):

```bash
docker run -p 8000:8000 \
  -e SECRET_KEY="replace-with-a-strong-secret" \
  -e ALLOWED_HOSTS="localhost,127.0.0.1" \
  ghcr.io/rajusingh16/raju-singh:latest
```

## Notes

- `campus_navigation/` holds an earlier standalone prototype of the navigation module.
- `campus_navigation/tools/build_gwcet_blender.py` requires Blender (`bpy`), which is optional and not included in `requirements.txt`.
- Database files (`*.sqlite3`) and local logs (`*.log`) are gitignored and not committed.
