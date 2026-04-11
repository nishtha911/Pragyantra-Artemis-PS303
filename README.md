# LearnIQ 🧠
### AI-Powered Adaptive Learning & Skill Development Platform

LearnIQ is a cutting-edge educational platform that leverages AI to create personalized, non-linear learning journeys. By mapping knowledge through dynamic graphs and using advanced cognitive science (Bloom's Taxonomy, FSRS), LearnIQ adapts in real-time to each student's unique pace and misconceptions.

---

## 🚀 Key Features

### 📊 Dynamic Knowledge Graph
- **Personalized Paths**: Automatically generates structured learning nodes for any domain (e.g., Machine Learning, System Design, DSA).
- **Interactive Visualization**: Powered by React Flow, allowing students to see prerequisites and their progress across the entire curriculum.
- **Bloom's Taxonomy Integration**: Questions and resources are categorized from "Remember" to "Create" to ensure deep cognitive understanding.

### 🤖 Learned & Adaptive "Guru" Mentor
- **Context-Aware Tutoring**: A RAG-powered mentor that knows exactly which node you're working on and your current mastery level.
- **Misconception Tracking**: Detects when you have a "confident wrong belief" and fixes it with targeted micro-lessons.
- **Metacognition Analytics**: Tracks your "calibration score"—how well you actually know what you *think* you know.

### ⚡ The "Grill" Mode
- **Adaptive Assessment**: Questions get harder as you prove mastery.
- **Confidence Scoring**: Estimates your retention using the **FSRS (Free Spaced Repetition Scheduler)** algorithm.
- **Instant Feedack**: Explanations are generated on-the-fly to resolve gaps immediately.

### 🎥 Multi-Modal Resources
- **Curated Content**: Automatically fetches high-quality YouTube resources tailored to specific learning nodes.
- **Voice Synthesis**: Integrated Text-to-Speech (TTS) for auditory learning.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, Tailwind CSS, Zustand, React Flow, Clerk (Auth) |
| **Backend** | FastAPI (Python 3.12+), Haystack (LLM Orchestration), OpenAI/Groq API |
| **Databases** | MongoDB (User Profiles/State), Redis (Sessions/Caching), PostgreSQL (Analytics) |
| **AI/ML** | FSRS Algorithm, Bloom’s Taxonomy Logic, Whisper (STT) |

---

## 🏁 Getting Started

### Prerequisites
- Node.js (v18+)
- Python (v3.10+)
- MongoDB, Redis, and PostgreSQL instances (or Docker)

### 1. Clone the Repository
```bash
git clone https://github.com/nishtha911/Pragyantra-Artemis-PS303.git
cd Pragyantra-Artemis-PS303
```

### 2. Backend Setup
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
# Create a .env file with your OPENAI_API_KEY, MONGO_URI, etc.
uvicorn main:app --reload
```

### 3. Frontend Setup
```bash
cd frontend
npm install
# Create a .env.local with NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, etc.
npm run dev
```

---

## 🌐 Environment Variables

Ensure you have the following keys in your `.env` files:

**Backend (`backend/.env`):**
- `OPENAI_API_KEY`: For LLM features.
- `MONGO_URI`: MongoDB connection string.
- `REDIS_URL`: Redis connection string.
- `DATABASE_URL`: PostgreSQL connection string.

**Frontend (`frontend/.env.local`):**
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`: Clerk Auth.
- `CLERK_SECRET_KEY`: Clerk Secret.
- `NEXT_PUBLIC_API_URL`: Backend URL (default: `http://localhost:8000`).

---

## 📜 License
This project is part of the **Pragyantra Artemis PS303** challenge. All rights reserved.