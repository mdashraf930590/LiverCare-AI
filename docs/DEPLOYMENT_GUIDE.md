# LiverCare AI — Setup & Deployment Guide

## Option 1: Docker Compose (PostgreSQL + Qdrant + Redis + Backend + Frontend)
1. Copy `.env.example` to `.env` and set a strong `SECRET_KEY` and database credentials.
2. Start the full stack:
   ```bash
   docker compose up --build -d
   ```
3. Access the platform:
   - Frontend UI: `http://localhost:3000`
   - Backend API & OpenAPI Docs: `http://localhost:8000/docs`
   - Qdrant Dashboard: `http://localhost:6333/dashboard`

## Option 2: Local Development (macOS / Linux)
### Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.

## Running Tests & Evaluations
```bash
# Backend unit, API, RBAC, RAG, LangGraph, FHIR & evaluation suite
cd backend && .venv/bin/pytest -v

# Frontend TypeScript check, Vitest unit tests & Vite build
cd frontend && npm test && npm run build
```
