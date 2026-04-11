# Arivon — AI-Powered Adaptive Learning Platform

<p align="center">
  <a href="#-features"><img alt="Features" src="https://img.shields.io/badge/Features-Explore-blue" /></a>
  <a href="#-tech-stack"><img alt="Tech Stack" src="https://img.shields.io/badge/Tech-Stack-111827" /></a>
  <a href="#-quick-start"><img alt="Quick Start" src="https://img.shields.io/badge/Quick-Start-success" /></a>
  <a href="#-api-endpoints"><img alt="API" src="https://img.shields.io/badge/API-FastAPI-009688" /></a>
  <a href="#-license"><img alt="License" src="https://img.shields.io/badge/License-Educational-lightgrey" /></a>
</p>

<p align="center">
  <b>Arivon</b> is an AI-powered adaptive learning platform that feels like a <i>live teaching loop</i> rather than a static quiz app.
</p>

<p align="center">
  <!-- Replace these with real assets from your repo (recommended: /assets/...) -->
  <img src="https://user-images.githubusercontent.com/placeholder/demo.gif" alt="Arivon demo animation" width="800" />
</p>

---

## ✨ Overview

Arivon combines:

- 🧠 **Domain-specific knowledge graphs**
- 🎯 **Confidence-aware questioning**
- 🧑‍🏫 **Grill sessions** with mentor feedback
- 🎙️ **Voice input/output**
- 🧩 **Misconception diagnosis**
- 📚 **Targeted resource recommendations** when learners struggle

---

## 🚀 Features

| Area | What it does |
|---|---|
| Knowledge Graph | Visual, node-based curriculum mapped to concepts and dependencies |
| Adaptive Assessment | Generates questions per node and updates mastery + calibration |
| Grill Mode | Short-answer evaluation with mentor-style feedback |
| Misconception Help | Explains *why* an answer is wrong and how to recover |
| Resource Recs | Pulls targeted YouTube resources on failed attempts |
| Voice | STT for answers + TTS for feedback via backend endpoints |

---

## 🧰 Tech Stack

### Frontend

| Tech | Usage |
|---|---|
| ⚛️ Next.js 15 / React 19 | UI & routing |
| 🟦 TypeScript | Type safety |
| 🎨 Tailwind CSS | Styling |
| 🧠 Zustand | State management |
| 🧩 React Flow | Knowledge graph UI |
| 🔐 Clerk | Authentication |

### Backend

| Tech | Usage |
|---|---|
| ⚡ FastAPI | API server |
| ✅ Pydantic | Validation & schemas |
| 🤖 OpenAI-compatible client | LLM + STT + TTS |

### Data & Infra

| Tech | Usage |
|---|---|
| 🍃 MongoDB | Primary data store |
| 🧠 Redis | Caching / sessions |
| 🐘 PostgreSQL | Relational storage |
| 🐳 Docker Compose | Local stack |

### Integrations

| Service | Usage |
|---|---|
| ▶️ YouTube Data API | Learning resources |
| 🧾 Haystack Cloud | Mentor docs (RAG) |

---

## 🗂️ Project Structure

```text
artimes_test/
  backend/                 # FastAPI API, adaptive logic, DB clients, AI routes
  frontend/                # Next.js app, components, store, API client
  docker-compose.yml       # Mongo + Redis + Postgres for local dev
  start_all.bat            # Optional helper to launch full local stack on Windows
```

---

## ✅ Prerequisites

- Node.js **20+**
- Python **3.10+**
- Docker Desktop

---

## 🔐 Environment Variables

Create these files (do **not** commit real keys):

- `backend/.env`
- `frontend/.env`

### `backend/.env`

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

### `frontend/.env`

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
```

---

## ⚡ Quick Start

### 1) Start local databases

```bash
docker-compose up -d
```

### 2) Start backend

```bash
cd backend
python -m venv .venv
.venv\\Scripts\\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 3) Start frontend (new terminal)

```bash
cd frontend
npm install
npm run dev
```

### 4) Open the app

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| Backend Docs (Swagger) | http://127.0.0.1:8000/docs |

---

## 🪟 Windows One-Click Runner

You can also run:

```bat
start_all.bat
```

What it does:

- brings Docker services down/up
- waits for services
- opens frontend and backend in separate terminals

---

## 🔁 Core Learning Flow

1. Session initialized with profile (domain, goals, confidence)
2. Adaptive questions are generated per node
3. Learner confidence + correctness update mastery/calibration
4. Grill mode evaluates short answers with mentor feedback
5. On failed attempts, targeted YouTube resources are shown
6. Misconception banner explains what went wrong and how to recover

---

## 🎙️ Voice Features

| Feature | Endpoint |
|---|---|
| Speech-to-text | `POST /api/grill/voice` |
| Text-to-speech | `POST /api/grill/speak` |

Notes:

- Browser mic access requires a **secure context** (`https` or `localhost`).

---

## 🔌 API Endpoints

| Method | Endpoint | Purpose |
|---:|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/graph` | Get graph |
| POST | `/api/graph/generate` | Generate graph |
| POST | `/api/session/init` | Initialize session |
| POST | `/api/assess` | Run assessment |
| POST | `/api/question` | Generate question |
| POST | `/api/grill/start` | Start grill session |
| POST | `/api/grill` | Submit grill answer |
| POST | `/api/grill/complete` | Complete grill session |
| POST | `/api/explain` | Explain misconception |
| POST | `/api/explain/resolve` | Mark misconception resolved |
| GET | `/api/resources/{node_id}` | Get recommended resources |
| GET | `/api/user/{session_id}` | Get session/user state |
| POST | `/api/mentor` | Query mentor |
| POST | `/api/mentor/upload` | Upload mentor docs |

---

## 🧪 Troubleshooting

| Problem | Fix |
|---|---|
| Mic transcription fails | Ensure app is opened on `localhost`, allow mic permission, confirm backend is running and `OPENAI_API_KEY` is valid |
| Resources do not show | Verify `YOUTUBE_API_KEY` is set and check `/api/resources/{node_id}` in backend docs |
| Backend/frontend not starting | Free ports `8000/3000`, ensure Docker services are healthy, reinstall dependencies if env/lockfiles changed |

---

## 📜 Scripts

### `frontend/package.json`

| Script | Description |
|---|---|
| `npm run dev` | Start dev server |
| `npm run build` | Build |
| `npm run start` | Start production server |
| `npm run lint` | Lint |
| `npm run typecheck` | Typecheck |

---

## 📝 License

Internal project / educational demo. Add your preferred OSS license if this will be published.

---

## 🖼️ Add your own animations (recommended)

Right now the README references a placeholder GIF. To make this polished:

1. Create `assets/` in the repo root
2. Add a demo GIF like `assets/demo.gif`
3. Replace the image link near the top with:

```html
<img src="./assets/demo.gif" alt="Arivon demo" width="800" />
```