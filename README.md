# Arivon

Arivon is an AI-powered adaptive learning platform that combines:

- domain-specific knowledge graphs
- confidence-aware questioning
- grill sessions with mentor feedback
- voice input/output
- misconception diagnosis
- targeted resource recommendations when learners struggle

It is designed to feel like a live teaching loop rather than a static quiz app.

## Tech Stack

- Frontend: Next.js 15, React 19, TypeScript, Tailwind, Zustand, React Flow, Clerk
- Backend: FastAPI, Pydantic, AsyncOpenAI-compatible client
- Data: MongoDB, Redis, PostgreSQL
- Integrations: YouTube Data API, Haystack Cloud (mentor docs)
- Local infra: Docker Compose

## Project Structure

```text
artimes_test/
  backend/                 # FastAPI API, adaptive logic, DB clients, AI routes
  frontend/                # Next.js app, components, store, API client
  docker-compose.yml       # Mongo + Redis + Postgres for local dev
  start_all.bat            # Optional helper to launch full local stack on Windows
```

## Prerequisites

- Node.js 20+
- Python 3.10+
- Docker Desktop

## Environment Variables

Create these files:

- `backend/.env`
- `frontend/.env`

### backend/.env

```dotenv
# OpenAI-compatible key (required for LLM, STT, TTS)
OPENAI_API_KEY=your_api_key

# Optional: provider base URL (default is Groq-compatible endpoint)
OPENAI_BASE_URL=https://api.groq.com/openai/v1

# Optional: override speech-to-text model
# If omitted, backend auto-selects based on provider
OPENAI_STT_MODEL=whisper-large-v3-turbo

# YouTube resources
YOUTUBE_API_KEY=your_youtube_key

# Databases
MONGODB_URI=mongodb://localhost:27020/learniq
REDIS_URL=redis://localhost:6390/0
POSTGRES_URI=postgresql://postgres:password@localhost:5440/learniq

# Mentor (optional)
HAYSTACK_API_KEY=your_haystack_key
HAYSTACK_WORKSPACE=default
HAYSTACK_PIPELINE_NAME=artimes-rag
```

### frontend/.env

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
```

Important: never commit real keys. Rotate any key that was exposed.

## Quick Start

1. Start local databases

```bash
docker-compose up -d
```

2. Start backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

3. Start frontend (new terminal)

```bash
cd frontend
npm install
npm run dev
```

4. Open app

- Frontend: http://localhost:3000
- Backend docs: http://127.0.0.1:8000/docs

## Windows One-Click Runner

You can also use:

```bat
start_all.bat
```

This script:

- brings Docker services down/up
- waits for services
- opens frontend and backend in separate terminals

## Core Learning Flow

1. Session initialized with profile (domain, goals, confidence)
2. Adaptive questions are generated per node
3. Learner confidence + correctness update mastery/calibration
4. Grill mode evaluates short answers with mentor feedback
5. On failed attempts, targeted YouTube resources are shown
6. Misconception banner explains what went wrong and how to recover

## Voice Features

- Voice answer capture in Grill mode
- Speech-to-text via backend `/api/grill/voice`
- Text-to-speech via backend `/api/grill/speak`
- Secure context is required for browser mic access (`localhost` recommended)

## Main API Endpoints

- `GET /api/health`
- `GET /api/graph`
- `POST /api/graph/generate`
- `POST /api/session/init`
- `POST /api/assess`
- `POST /api/question`
- `POST /api/grill/start`
- `POST /api/grill`
- `POST /api/grill/complete`
- `POST /api/grill/voice`
- `POST /api/grill/speak`
- `POST /api/explain`
- `POST /api/explain/resolve`
- `GET /api/resources/{node_id}`
- `GET /api/user/{session_id}`
- `POST /api/mentor`
- `POST /api/mentor/upload`

## Troubleshooting

### Mic transcription fails

- ensure app is opened on localhost
- allow microphone permission in browser
- verify backend is running and OPENAI_API_KEY is valid
- check backend logs for STT model/provider errors

### Resources do not show

- verify YOUTUBE_API_KEY is set in backend/.env
- check `/api/resources/{node_id}` response in backend docs

### Backend or frontend not starting

- kill stale processes on ports 8000/3000
- ensure Docker services are healthy
- reinstall dependencies if lockfile/env changed

## Scripts

### frontend/package.json

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`
- `npm run typecheck`

## License

Internal project / educational demo. Add your preferred OSS license if this will be published.
