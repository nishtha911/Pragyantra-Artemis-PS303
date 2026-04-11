# LearnIQ Project Memory

## Project Name
LearnIQ

## One-Line Description
Production-grade AI adaptive learning platform that models student metacognition using confidence-before-answer scoring, mastery states, and calibration analytics.

## Tech Stack
- Frontend: Next.js 15 App Router, TypeScript (strict), Tailwind CSS, React Flow v11, Zustand, Lucide React
- Backend: Python 3.11+, FastAPI, Pydantic v2
- AI Models: OpenAI `gpt-4o` (questioning/explanations), `whisper-1` (STT), `tts-1` voice `alloy` (TTS)
- Databases:
- MongoDB via Motor (primary state: users/sessions/graph/misconceptions/fsrs/youtube cache)
- Redis via aioredis (LLM cache, active session state, rate limits)
- PostgreSQL via asyncpg (analytics/time-series)
- External APIs: YouTube Data API v3, Haystack Cloud REST API
- Local Infra: Docker Compose (MongoDB, Redis, PostgreSQL)

## Files Created So Far

### Root
- `docker-compose.yml`
  - Purpose: Local development stack for MongoDB, Redis, PostgreSQL with non-conflicting host ports.
  - Key behavior:
  - MongoDB: `27020:27017`
  - Redis: `6390:6379`
  - PostgreSQL: `5440:5432`
  - Named volumes: `mongo_data`, `pg_data`

- `Memory.md`
  - Purpose: Persistent implementation memory and handoff context.

### Backend Config
- `backend/requirements.txt`
  - Purpose: Pinned backend dependencies.
  - Key packages:
  - `fastapi==0.115.0`
  - `uvicorn[standard]==0.30.0`
  - `openai==1.51.0`
  - `motor==3.5.0`
  - `aioredis==2.0.1`
  - `asyncpg==0.29.0`
  - `httpx==0.27.0`
  - `python-multipart==0.0.12`
  - `python-dotenv==1.0.0`
  - `pydantic==2.9.0`

- `backend/.env.example`
  - Purpose: Environment variable template with acquisition notes.
  - Includes:
  - `OPENAI_API_KEY`
  - `YOUTUBE_API_KEY`
  - `MONGODB_URI` default `mongodb://localhost:27020/learniq`
  - `REDIS_URL` default `redis://localhost:6390/0`
  - `POSTGRES_URI` default `postgresql://postgres:password@localhost:5440/learniq`
  - `HAYSTACK_API_KEY`
  - `HAYSTACK_INDEXER_URL`
  - `HAYSTACK_QUERY_URL`
  - `HAYSTACK_WORKSPACE` default `default`
  - `HAYSTACK_PIPELINE_NAME` default `artimes-rag`

### Backend Core Modules
- `backend/models.py`
  - Purpose: Pydantic request/response models and API envelope helpers.
  - Key classes:
  - `DiagnosticAnswer`
  - `AssessRequest`
  - `QuestionRequest`
  - `GrillStartRequest`
  - `GrillRequest`
  - `GrillCompleteRequest`
  - `ExplainRequest`
  - `ExplainResolveRequest`
  - `MentorRequest`
  - `TextSpeakRequest`
  - `InitSessionRequest`
  - `APIResponse`
  - Key helper functions:
  - `ok_response(data)`
  - `err_response(msg)`

- `backend/knowledge_graph.py`
  - Purpose: ML knowledge graph source of truth with full node metadata.
  - Contains:
  - `KNOWLEDGE_GRAPH` with 10 nodes (`ml_1` ... `ml_10`)
  - Each node includes:
  - id/title/prereqs/bloom/domain/position
  - fallback question (exactly 4 options + answer + explanation)
  - 2-3 misconceptions with labels, triggers, explanation, micro-lesson
  - Key functions:
  - `get_node(node_id)`
  - `get_all_nodes()`
  - `get_prereqs_met(node_id, mastered_nodes)`
  - `compute_graph_states(mastery_map)`

- `backend/adaptive_logic.py`
  - Purpose: Pure adaptive and metacognitive math (no IO, no DB).
  - Key functions:
  - `calculate_mastery(is_correct, confidence)`
  - `compute_graph_state(mastery_map, knowledge_graph)`
  - `compute_metacognition(mastery_map, confidence_map, knowledge_graph)`
  - `compute_calibration_score(metacognition_list)`
  - `get_calibration_rank(score)`
  - `update_fsrs(stability, difficulty, grade)`
  - `calculate_retention(stability, days_elapsed)`
  - `compute_memory_shield(stability, last_reviewed_at_iso)`

- `backend/prompts.py`
  - Purpose: Centralized LLM prompt constants with `.format()` placeholders.
  - Key constants:
  - `QUESTION_SYSTEM_PROMPT`
  - `QUESTION_USER_TEMPLATE`
  - `GURU_SYSTEM_PROMPT`
  - `GURU_USER_TEMPLATE`
  - `MISCONCEPTION_SYSTEM_PROMPT`
  - `MISCONCEPTION_USER_TEMPLATE`
  - `TIMESTAMP_SYSTEM_PROMPT`
  - `TIMESTAMP_USER_TEMPLATE`

- `backend/youtube_client.py`
  - Purpose: YouTube search/details retrieval and timestamp generation.
  - Key functions:
  - `parse_youtube_chapters(description)`
  - `parse_iso_duration(duration)`
  - `estimate_timestamps_with_gpt(video_title, description, duration_seconds, openai_client, prompt_template)`
  - `fetch_youtube_resources(concept_title, node_id, openai_client, timestamp_prompt_template)`
  - Behavior:
  - Calls YouTube Data API v3 search + details
  - Parses chapters from descriptions when available
  - Falls back to GPT-4o timestamp estimation (timeout-protected)
  - Returns up to 2 normalized resources

- `backend/haystack_client.py`
  - Purpose: Haystack Cloud HTTP wrapper for files + chat.
  - Key class:
  - `HaystackClient`
  - Key properties:
  - `api_key`
  - `workspace` (default `"default"`)
  - `pipeline_name` (default `"artimes-rag"`)
  - `configured` (True when `HAYSTACK_API_KEY` and `HAYSTACK_WORKSPACE` are present)
  - Key methods:
  - `index_pdf(file_bytes, filename)` -> normalized dict with `file_id` or error
  - `chat(question, history=None)` -> `{"answer": str, "documents": list}` or error payload
  - `list_files()` -> list of filenames
  - Internal helpers:
  - `_headers()`
  - `_error_payload(status_code, fallback)`
  - `_extract_file_id(payload)`
  - `_list_files_with_metadata()`
  - Error handling:
  - `591` -> `"Pipeline warming up"` (retryable)
  - `413` -> `"File too large 200MB"` (not retryable)
  - `429` -> `"Rate limit exceeded"` (retryable)
  - Uses `httpx.AsyncClient(timeout=120s)` and `asyncio.timeout(120.0)`.
  - Singleton:
  - `haystack_client = HaystackClient()`

- `backend/main.py`
  - Purpose: FastAPI app with complete API surface, DB startup/shutdown wiring, and AI route orchestration.
  - Key behavior:
  - Startup sequence: Mongo connect/indexes -> Redis connect -> Postgres connect/tables
  - Shutdown sequence: Mongo -> Redis -> Postgres
  - Implements routes:
  - `GET /api/health`
  - `GET /api/graph`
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
  - Uses `AsyncOpenAI` for `gpt-4o`, `whisper-1`, and `tts-1`.

### Backend DB Layer
- `backend/db/__init__.py`
  - Purpose: package marker for db modules.

- `backend/db/mongo.py`
  - Purpose: Motor connection lifecycle + index initialization.
  - Key functions:
  - `connect_mongo()`
  - `disconnect_mongo()`
  - `get_db()`
  - `get_collection(name)`
  - `create_indexes()`
  - Indexes:
  - users unique `session_id`, plus `created_at`
  - grill_sessions compound `(session_id, node_id)`, plus `started_at`
  - misconception_log compound `(session_id, resolved)`, plus `detected_at`
  - fsrs_states unique `(session_id, node_id)`, plus `next_review_at`
  - youtube_cache indexes `node_id`, `expires_at`

- `backend/db/redis_client.py`
  - Purpose: Redis lifecycle + typed cache/session/rate-limit helpers.
  - Key functions:
  - `connect_redis()`
  - `disconnect_redis()`
  - `get_redis()`
  - `cache_get(key)`
  - `cache_set(key, value, ttl_seconds)`
  - `session_set(session_id, data)`
  - `session_get(session_id)`
  - `rate_limit_check(session_id, action, max_requests, window_seconds)`
  - Design:
  - Fail-open behavior for cache/rate-limit errors (never crashes route)

- `backend/db/postgres.py`
  - Purpose: asyncpg pool lifecycle, schema creation, analytics inserts.
  - Key functions:
  - `connect_postgres()`
  - `disconnect_postgres()`
  - `get_pool()`
  - `create_tables()`
  - `insert_assessment_event(...)`
  - `insert_calibration_history(...)`
  - `insert_grill_performance(...)`
  - Tables:
  - `assessment_events`
  - `calibration_history`
  - `grill_performance`
  - Includes required indexes.

### Frontend Lib Layer
- `frontend/lib/knowledge-graph.ts`
  - Purpose: TypeScript mirror of backend knowledge graph data.
  - Exports:
  - `NodeState`, `MasteryState`, `KnowledgeNode` types
  - `KNOWLEDGE_GRAPH`
  - `getNode(id)`, `getAllNodes()`, `getNodeTitle(id)`

- `frontend/lib/adaptive-logic.ts`
  - Purpose: Pure frontend adaptive/calibration logic mirror.
  - Exports:
  - `calculateMastery`
  - `computeGraphState`
  - `computeMetacognition`
  - `computeCalibrationScore`
  - `getCalibrationRank`
  - `calculateRetention`
  - `computeMemoryShield`

- `frontend/lib/api.ts`
  - Purpose: Centralized backend API layer with envelope parsing and typed methods.
  - Key exports:
  - `API_BASE`
  - generic `post<T>()` and `get<T>()`
  - `initSession`, `assessDiagnostic`, `getQuestion`
  - `startGrillSession`, `submitGrillAnswer`, `completeGrillSession`
  - `transcribeVoice`, `speakText`
  - `explainMisconception`, `resolveExplanation`
  - `getResources`, `loadUser`, `mentorQuery`, `uploadNotes`
  - Updated types to include optional `user.created_at` for session-age calculations in summary

- `frontend/lib/store.ts`
  - Purpose: Zustand global store with complete LearnIQ state and backend-writing actions.
  - Includes state fields for:
  - session/screen/profile/mastery/confidence/graph/metacognition
  - calibration score/rank
  - active grill node/session + streaks
  - completed nodes, misconception count, FSRS map
  - loading and error handling
  - Includes actions:
  - `initSession`
  - `submitDiagnostic`
  - `startGrill`
  - `completeGrill`
  - `fixMisconception`
  - helper actions `loadUserState`, `setScreen`, `clearError`
  - Updated state shape to include:
  - `sessionCreatedAt`
  - `misconceptionHistory`
  - enriched FSRS entries with `lastReviewedAt` for dynamic retention rendering

### Frontend Components
- `frontend/components/AriaChatOnboarding.tsx`
  - Purpose: 5-step conversational onboarding UI with Aria chat bubbles and profile capture.
  - Implemented behavior:
  - Aria typewriter reveal at 15ms/char for AI messages
  - User messages render instantly
  - Step 1 goal chips, Step 2 domain chips, Step 3 slider, Step 4 text input, Step 5 deadline chips
  - Progress dots for all 5 steps
  - Selected chips show check icon + indigo fill and become non-editable after selection
  - Final Aria message "Perfect. Building your knowledge map..." with animated dots for 1200ms, then `onComplete(profile)`

- `frontend/components/KnowledgeGraph.tsx`
  - Purpose: React Flow knowledge map rendering with mastery states and interaction rules.
  - Implemented behavior:
  - Wrapped in `ReactFlowProvider`
  - Custom `learnNode` card UI with green/amber/gray state visuals and exact 180px width styling
  - Amber nodes use animated dashed border keyframe
  - Node bottom retention bar reflects `fsrsStates[nodeId].retentionPercent`
  - Red pulse indicator for unresolved misconceptions via `unresolvedNodeIds` prop
  - Gray-node click shows 2-second tooltip "Master prerequisites first"
  - Amber/green node click triggers `onNodeClick(nodeId)`
  - Edge animation enabled when target node is amber; edge stroke color follows source node state
  - Header includes calibration badge and a state legend

- `frontend/components/MetacognitionPanel.tsx`
  - Purpose: Right sidebar with calibration ring and per-node confidence-vs-actual insights.
  - Implemented behavior:
  - 300px wide scrollable panel
  - Header with Brain icon and "Know Thyself"
  - 60px SVG circular calibration progress with threshold color mapping
  - Rank badge below score ring
  - Per-node cards show confidence bar vs actual bar, verdict badge, and signed gap
  - Empty state renders blurred placeholders with overlay guidance text

- `frontend/components/GrillMe.tsx`
  - Purpose: Full-screen Grill Me examiner overlay with confidence-first interaction and voice/text answer flow.
  - Implemented behavior:
  - Fixed full-screen overlay with top bar: back button, node title, round indicator, streak indicator
  - Confidence selector (1-5 emoji) required before question reveal
  - Question streams word-by-word at 60ms/word and remains blurred until confidence is selected
  - Text answer submit path with Guru evaluation via `/api/grill`
  - Voice path with `MediaRecorder(audio/webm)` -> `/api/grill/voice` -> transcript insertion -> 1.5s auto-submit with cancel
  - Guru response character stream at 25ms/char plus TTS playback via `/api/grill/speak`
  - Waveform animation while audio is playing
  - PASSED state includes check animation + 8-piece CSS confetti and 2s auto-close
  - RETRY state loads next round question
  - FAILED state calls `/api/explain` and renders misconception banner UI; 3-round cap resolves to partial completion
  - Calls Zustand `completeGrill` action to persist grill completion outcome via backend

- `frontend/components/MisconceptionBanner.tsx`
  - Purpose: Dedicated bottom-sheet misconception explainer and retry control component.
  - Implemented behavior:
  - Slides up from bottom with 50ms delayed mount animation (`translateY(100%) -> 0`)
  - On mount: calls `/api/explain` through `explainMisconception(...)` using passed wrong-answer context
  - Renders misconception name, what went wrong, correction, analogy, simpler question
  - "Try simpler version" and "I understand, retry" both run resolve flow (`/api/explain/resolve` when id exists) then trigger `onRetry`
  - "Skip for now" triggers `onDismiss`
  - Handles loading and request errors with non-crashing fallback copy

- `frontend/components/SummaryCard.tsx`
  - Purpose: Full-screen performance summary with calibration insight and memory-shield visualization.
  - Implemented behavior:
  - Dark full-screen layout with 2x2 metric cards:
  - Nodes Mastered
  - Calibration Score %
  - Misconceptions Fixed
  - Best Streak
  - Key insight panel using largest absolute metacognitive gap
  - Memory shields grid for all 10 nodes with 40px circular progress indicators
  - Shield fill uses `computeMemoryShield(...)` from FSRS state when available
  - If no FSRS entry exists, fallback retention is derived from session age + beginner stability baseline
  - Includes misconception history section driven from store data
  - "Keep Learning" button routes back to graph via store `setScreen("graph")` (or optional callback)

### Frontend App Shell
- `frontend/app/layout.tsx`
  - Purpose: Root layout with auth provider and global app wrappers.
  - Implemented behavior:
  - Wraps the app in `ClerkProvider` (`@clerk/nextjs`)
  - Applies Inter font and dark base style
  - Includes global Zustand-driven error toast

- `frontend/app/page.tsx`
  - Purpose: Main screen router and authenticated shell.
  - Implemented behavior:
  - Uses Clerk `useAuth` and sign-in/sign-up actions
  - Protects dashboard/graph/grill/summary/mentor views for signed-in users
  - First signed-in session without backend session routes to onboarding
  - Persistent navbar with brand, domain badge, breadcrumb, summary entry, and Clerk `UserButton`
  - Integrates onboarding -> graph/dashboard -> grill overlay -> summary flow
  - Supports auth-protected mentor view gate via `?view=mentor`
  - Keeps grill overlay above graph while graph remains mounted in background

- `frontend/app/globals.css`
  - Purpose: Global Tailwind directives and base full-height app styles.

## External Services and Credential Formats
- OpenAI
  - Env var: `OPENAI_API_KEY`
  - Used for: `gpt-4o`, `whisper-1`, `tts-1`

- YouTube Data API v3
  - Env var: `YOUTUBE_API_KEY`
  - Used for: concept video search + metadata

- MongoDB
  - Env var: `MONGODB_URI`
  - Example: `mongodb://localhost:27020/learniq`

- Redis
  - Env var: `REDIS_URL`
  - Example: `redis://localhost:6390/0`

- PostgreSQL
  - Env var: `POSTGRES_URI`
  - Example: `postgresql://postgres:password@localhost:5440/learniq`

- Haystack Cloud
  - Env vars:
  - `HAYSTACK_API_KEY`
  - `HAYSTACK_WORKSPACE` (expected: `default`)
  - `HAYSTACK_PIPELINE_NAME` (expected: `artimes-rag`)

## Haystack Integration Details (Current Spec)

### Base
- Base URL: `https://api.cloud.deepset.ai`
- Auth header on all requests: `Authorization: Bearer {HAYSTACK_API_KEY}`

### Endpoints
1. Upload file
- Method: `POST`
- URL: `/api/v1/workspaces/{workspace}/files`
- Example resolved URL:
  - `/api/v1/workspaces/default/files`
- Content type: `multipart/form-data`
- File field: `file`
- Expected success: `201`
- Normalized output from client:
  - `{"file_id": "...", "status": "uploaded"}`
- On duplicate (`409`):
  - Client lists files and returns existing id if found:
  - `{"file_id": "...", "status": "existing"}`

2. Chat query
- Method: `POST`
- URL: `/api/v1/workspaces/{workspace}/pipelines/{pipeline}/chat`
- Example resolved URL:
  - `/api/v1/workspaces/default/pipelines/artimes-rag/chat`
- Request body:
```json
{
  "messages": [
    {"content": "question", "role": "user"}
  ]
}
```
- Optional history supported by client: prepended to messages before current user question.
- Normalized output from client:
```json
{
  "answer": "string",
  "documents": []
}
```

3. List files
- Method: `GET`
- URL: `/api/v1/workspaces/{workspace}/files`
- Example resolved URL:
  - `/api/v1/workspaces/default/files`
- Normalized output from client:
  - `["file1.pdf", "file2.pdf"]`

### Error Handling Contract
- `591` -> retryable error: `"Pipeline warming up"`
- `413` -> non-retryable error: `"File too large 200MB"`
- `429` -> retryable error: `"Rate limit exceeded"`
- Other non-success HTTP responses -> normalized fallback with status code and message.

## Completed vs Pending

### Completed
- Task 1:
  - `docker-compose.yml`
  - `backend/requirements.txt`
  - `backend/.env.example`
- Task 2:
  - `backend/db/mongo.py`
- Task 3:
  - `backend/db/redis_client.py`
- Task 4:
  - `backend/db/postgres.py`
- Task 5:
  - `backend/models.py`
- Task 6:
  - `backend/knowledge_graph.py`
- Task 7:
  - `backend/adaptive_logic.py`
- Task 8:
  - `backend/prompts.py`
- Task 9:
  - `backend/youtube_client.py`
- Task 10:
  - `backend/haystack_client.py` (implemented using updated Haystack Cloud spec)
- Task 11:
  - `backend/main.py` (completed with full route and startup/shutdown implementation)
- Task 12:
  - `frontend/lib/knowledge-graph.ts`
  - `frontend/lib/adaptive-logic.ts`
  - `frontend/lib/api.ts`
  - `frontend/lib/store.ts`
- Task 13:
  - `frontend/components/AriaChatOnboarding.tsx`
- Task 14:
  - `frontend/components/KnowledgeGraph.tsx`
  - `frontend/components/MetacognitionPanel.tsx`
- Task 15:
  - `frontend/components/GrillMe.tsx`
- Task 16:
  - `frontend/components/MisconceptionBanner.tsx`
  - `frontend/components/GrillMe.tsx` (updated to use dedicated banner component)
- Task 17:
  - `frontend/components/SummaryCard.tsx`
  - `frontend/lib/adaptive-logic.ts` (added `computeMemoryShield`)
  - `frontend/lib/api.ts` (extended payload typing for summary context)
  - `frontend/lib/store.ts` (added summary-supporting state fields)
- Task 18:
  - `frontend/app/layout.tsx`
  - `frontend/app/page.tsx`
  - `frontend/app/globals.css`

### Task 19 — Code Audit & Error Fixes (2026-04-11)
Comprehensive codebase audit and error resolution. All fixes verified and tested.

#### Frontend Config Files (NEW — previously missing entirely)
- `frontend/package.json` — Dependencies: Next.js 15, React 19, Clerk, React Flow v11, Zustand, Lucide, Tailwind CSS, TypeScript
- `frontend/tsconfig.json` — Strict TypeScript with bundler module resolution and Next.js plugin
- `frontend/next.config.js` — Next.js 15 config with strict mode
- `frontend/tailwind.config.ts` — Scans `app/`, `components/`, `lib/` directories
- `frontend/postcss.config.js` — Tailwind CSS PostCSS pipeline
- `frontend/.env.local.example` — Clerk auth key placeholders
- `frontend/styled-jsx.d.ts` — Type declarations for `<style jsx global>` (used in GrillMe, KnowledgeGraph)

#### Backend Fixes
- `backend/main.py`:
  - Replaced deprecated `@app.on_event("startup")`/`@app.on_event("shutdown")` with modern `lifespan` async context manager
  - Removed unused `session_get` import from both try/except import blocks
  - Added `contextlib.asynccontextmanager` and `collections.abc.AsyncGenerator` imports
- `backend/requirements.txt`:
  - Added `pymongo>=4.6.0,<4.8.0` (explicit; required by `bson` import in main.py; upper-bound pin for motor 3.5.0 compatibility)
  - Replaced `aioredis==2.0.1` (deprecated) with `redis>=5.0.0` (official async client)
  - Upgraded `asyncpg==0.29.0` to `asyncpg==0.30.0` (Python 3.13 C extension build fix)
- `backend/db/redis_client.py`:
  - Migrated `import aioredis` to `import redis.asyncio as aioredis` (drop-in alias, API identical)

#### Frontend Code Fixes
- `frontend/components/AriaChatOnboarding.tsx`:
  - Changed `JSX.Element` return type to `React.ReactNode` (JSX namespace unavailable in strict TS)
  - Added `React` default import
- All Zustand `useLearnIQStore` selectors wrapped with `useShallow()` to prevent infinite re-render loops (React 19 + Zustand 5 object literal selector issue):
  - `frontend/app/layout.tsx` (GlobalErrorToast)
  - `frontend/app/page.tsx` (HomePage)
  - `frontend/components/KnowledgeGraph.tsx` (KnowledgeGraphCanvas)
  - `frontend/components/GrillMe.tsx` (GrillMe)
  - `frontend/components/SummaryCard.tsx` (SummaryCard)

#### Verification Results
- `npm install` — 183 packages, 0 vulnerabilities
- `npx tsc --noEmit` — 0 TypeScript errors
- Python syntax check (all 9 backend files) — all pass
- `python -m pip install -r requirements.txt` — all packages installed
- All 9 backend module imports verified (redis_client, mongo, postgres, adaptive_logic, knowledge_graph, models, prompts, youtube_client, haystack_client)
- `npm run dev` — Next.js 15 compiles and serves at localhost:3000
- Clerk auth UI renders correctly in browser

### Pending
- No pending tasks in the requested Task 1-19 sequence.

## Known Issues / Uncertainties
- Haystack `/chat` response schema may vary by template/runtime version. Current parser supports multiple keys (`answer`, `reply`, `content`, `message.content`, and assistant messages fallback), but integration should be validated against live responses.
- Haystack duplicate upload (`409`) may not always expose existing file metadata in consistent shape; current implementation attempts best-effort lookup by filename from `/files`.
- `.env.example` now includes both generic Haystack URL vars and cloud workspace/pipeline vars. Only workspace/pipeline are used by `haystack_client.py`.
- `OPENAI_API_KEY` is empty in `backend/.env` — must be set before LLM-dependent features (question generation, TTS, STT) will work.
- Docker is not installed on the dev machine — local databases (MongoDB, Redis, PostgreSQL) cannot be started via `docker-compose`. Use cloud alternatives (MongoDB Atlas, Upstash Redis, Railway Postgres) or install Docker Desktop.

## Updated Dependencies (as of Task 19)
- `backend/requirements.txt`:
  - `fastapi==0.115.0`
  - `uvicorn[standard]==0.30.0`
  - `openai==1.51.0`
  - `motor==3.5.0`
  - `pymongo>=4.6.0,<4.8.0`
  - `redis>=5.0.0` (replaces `aioredis==2.0.1`)
  - `asyncpg==0.30.0` (upgraded from `0.29.0`)
  - `httpx==0.27.0`
  - `python-multipart==0.0.12`
  - `python-dotenv==1.0.0`
  - `pydantic==2.9.0`

## Continuation Notes for Next Agent
- **Docker required**: Install Docker Desktop to run `docker-compose up -d` for MongoDB/Redis/PostgreSQL, or configure cloud database URIs in `backend/.env`.
- **OpenAI key required**: Set `OPENAI_API_KEY` in `backend/.env` for LLM features.
- Add integration tests (frontend + backend) for onboarding, grill voice flow, misconception resolution, and summary retention rendering.
- Validate Clerk auth + backend session linkage against a live Next.js runtime with databases connected.
- Validate Haystack chat payload/response shape against live endpoint and adjust parser if needed.
