"""FastAPI application entrypoint for LearnIQ backend."""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import logging
import os
import re
import uuid
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any

from dotenv import load_dotenv

load_dotenv()  # MUST be before any env reads

from bson import ObjectId
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from openai import AsyncOpenAI
from pypdf import PdfReader

try:
    from backend.adaptive_logic import (
        calculate_mastery,
        calculate_retention,
        compute_calibration_score,
        compute_graph_state,
        compute_metacognition,
        get_calibration_rank,
        normalize_graph_state_map,
        update_fsrs,
    )
    from backend.db.mongo import connect_mongo, create_indexes, disconnect_mongo, get_collection, get_db
    from backend.db.postgres import (
        connect_postgres,
        create_tables,
        disconnect_postgres,
        get_pool,
        insert_assessment_event,
        insert_calibration_history,
        insert_grill_performance,
    )
    from backend.db.redis_client import (
        cache_get,
        cache_set,
        connect_redis,
        disconnect_redis,
        get_redis,
        rate_limit_check,
        session_set,
    )  # noqa: session_get intentionally not imported
    from backend.haystack_client import haystack_client
    from backend.knowledge_graph import KNOWLEDGE_GRAPH, get_all_nodes, get_node, get_node_from_dynamic
    from backend.models import (
        APIResponse,
        AssessRequest,
        ExplainRequest,
        ExplainResolveRequest,
        GrillCompleteRequest,
        GrillRequest,
        GrillStartRequest,
        InitSessionRequest,
        GraphGenerateRequest,
        GraphAdvanceRequest,
        GraphSwitchRequest,
        MentorRequest,
        QuestionRequest,
        TextSpeakRequest, VoiceAnalyzeRequest,
        err_response,
        ok_response,
    )
    from backend.prompts import (
        GURU_SYSTEM_PROMPT,
        GURU_USER_TEMPLATE,
        MISCONCEPTION_SYSTEM_PROMPT,
        MISCONCEPTION_USER_TEMPLATE,
        QUESTION_SYSTEM_PROMPT,
        QUESTION_USER_TEMPLATE,
        TIMESTAMP_USER_TEMPLATE,
        GRAPH_GENERATOR_SYSTEM_PROMPT,
        GRAPH_GENERATOR_USER_TEMPLATE,
        RESOURCE_GRAPH_GENERATOR_SYSTEM_PROMPT,
        RESOURCE_GRAPH_GENERATOR_USER_TEMPLATE,
    )
    from backend.youtube_client import fetch_youtube_resources
except ModuleNotFoundError:
    from adaptive_logic import (
        calculate_mastery,
        calculate_retention,
        compute_calibration_score,
        compute_graph_state,
        compute_metacognition,
        get_calibration_rank,
        normalize_graph_state_map,
        update_fsrs,
    )
    from db.mongo import connect_mongo, create_indexes, disconnect_mongo, get_collection, get_db
    from db.postgres import (
        connect_postgres,
        create_tables,
        disconnect_postgres,
        get_pool,
        insert_assessment_event,
        insert_calibration_history,
        insert_grill_performance,
    )
    from db.redis_client import (
        cache_get,
        cache_set,
        connect_redis,
        disconnect_redis,
        get_redis,
        rate_limit_check,
        session_set,
    )  # noqa: session_get intentionally not imported
    from haystack_client import haystack_client
    from knowledge_graph import KNOWLEDGE_GRAPH, get_all_nodes, get_node, get_node_from_dynamic
    from models import (
        APIResponse,
        AssessRequest,
        ExplainRequest,
        ExplainResolveRequest,
        GrillCompleteRequest,
        GrillRequest,
        GrillStartRequest,
        InitSessionRequest,
        GraphGenerateRequest,
        GraphAdvanceRequest,
        GraphSwitchRequest,
        MentorRequest,
        QuestionRequest,
        TextSpeakRequest, VoiceAnalyzeRequest,
        err_response,
        ok_response,
    )
    from prompts import (
        GURU_SYSTEM_PROMPT,
        GURU_USER_TEMPLATE,
        MISCONCEPTION_SYSTEM_PROMPT,
        MISCONCEPTION_USER_TEMPLATE,
        QUESTION_SYSTEM_PROMPT,
        QUESTION_USER_TEMPLATE,
        TIMESTAMP_USER_TEMPLATE,
        GRAPH_GENERATOR_SYSTEM_PROMPT,
        GRAPH_GENERATOR_USER_TEMPLATE,
        RESOURCE_GRAPH_GENERATOR_SYSTEM_PROMPT,
        RESOURCE_GRAPH_GENERATOR_USER_TEMPLATE,
    )
    from youtube_client import fetch_youtube_resources

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.groq.com/openai/v1").strip()
STT_MODEL = os.getenv(
    "OPENAI_STT_MODEL",
    "whisper-large-v3-turbo" if "groq" in OPENAI_BASE_URL.lower() else "whisper-1",
).strip()

client = AsyncOpenAI(base_url=OPENAI_BASE_URL)


def _is_non_answer_reply(text: str) -> bool:
    """Detect common RAG non-answer phrases from document-grounded prompts."""
    lower = text.lower().strip()
    if not lower:
        return True
    markers = [
        "cannot answer",
        "can't answer",
        "could not answer",
        "do not contain information",
        "don't contain information",
        "based on the provided documents",
        "based on the documents",
        "insufficient information",
        "not enough information",
    ]
    return any(marker in lower for marker in markers)


async def _mentor_general_fallback(question: str, domain: str | None = None) -> str:
    """Provide a normal conversational answer when RAG has no relevant context."""
    system_prompt = (
        "You are LearnIQ Mentor. Give clear, concise, beginner-friendly explanations. "
        "If the question is a greeting, respond naturally and offer help. "
        "If it is technical, provide a practical answer with short steps."
    )
    user_prompt = (
        f"Student domain: {domain or 'Unknown'}\n"
        f"Question: {question}\n\n"
        "Respond as a normal mentor (not limited to uploaded docs for this message)."
    )
    completion = await asyncio.wait_for(
        client.chat.completions.create(
            model="openai/gpt-oss-120b",
            temperature=0.3,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        ),
        timeout=8.0,
    )
    return (completion.choices[0].message.content or "").strip()


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncGenerator[None, None]:
    """Connect all databases on startup and close them on shutdown."""
    try:
        await connect_mongo()
        await create_indexes()
        await connect_redis()
        await connect_postgres()
        await create_tables()
        logger.info("All databases connected and initialized")
    except Exception as e:
        logger.error("Database connection failed during startup: %s", e)
        logger.warning("Backend starting in degraded mode without database connectivity.")
    yield
    await disconnect_mongo()
    await disconnect_redis()
    await disconnect_postgres()
    logger.info("All databases disconnected")


app = FastAPI(title="LearnIQ Backend", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BLOOM_LABELS: dict[int, str] = {
    1: "Remember",
    2: "Understand",
    3: "Apply",
    4: "Analyze",
    5: "Evaluate",
    6: "Create",
}

ACTUAL_SCORE_MAP: dict[str, int] = {
    "mastered": 5,
    "review_needed": 3,
    "misconception": 1,
    "beginner": 2,
}


def _now_utc() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def _safe_json_loads(raw: str) -> dict[str, Any] | list[Any]:
    """Parse JSON with lightweight stripping of markdown fences."""
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text.replace("json\n", "", 1).replace("JSON\n", "", 1).strip()
    return json.loads(text)


def _serialize_document(value: Any) -> Any:
    """Recursively convert Mongo ObjectId and datetimes into JSON-safe values."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat()
    if isinstance(value, list):
        return [_serialize_document(item) for item in value]
    if isinstance(value, dict):
        return {k: _serialize_document(v) for k, v in value.items()}
    return value


def _normalize_profile(profile: dict[str, Any]) -> dict[str, Any]:
    """Normalize incoming profile payload into backend canonical shape."""
    weak_from_snake = profile.get("weak_areas")
    weak_from_camel = profile.get("weakAreas")
    weak_raw = weak_from_snake if weak_from_snake is not None else weak_from_camel
    weak_areas: list[str]
    if isinstance(weak_raw, list):
        weak_areas = [str(item).strip() for item in weak_raw if str(item).strip()]
    elif isinstance(weak_raw, str) and weak_raw.strip():
        weak_areas = [weak_raw.strip()]
    else:
        weak_areas = []

    level_raw = profile.get("self_rated_level", profile.get("selfRatedLevel", 1))
    try:
        self_rated_level = int(level_raw)
    except (TypeError, ValueError):
        self_rated_level = 1
    self_rated_level = max(1, min(5, self_rated_level))

    resource_context_id_raw = profile.get("resource_context_id", profile.get("resourceContextId"))
    resource_context_id = str(resource_context_id_raw).strip() if resource_context_id_raw is not None else ""

    return {
        "domain": str(profile.get("domain", "")).strip(),
        "goal": str(profile.get("goal", "")).strip(),
        "weak_areas": weak_areas,
        "interest": str(profile.get("interest", "")).strip(),
        "deadline": str(profile.get("deadline", "")).strip(),
        "self_rated_level": self_rated_level,
        "resource_context_id": resource_context_id,
    }


def _trim_resource_text(text: str, max_chars: int = 16000) -> str:
    """Trim extracted resource text to a safe prompt size while preserving leading context."""
    compact = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    return compact[:max_chars]


def _extract_resource_text(filename: str, content: bytes) -> str:
    """Extract plain text from supported user-uploaded learning resource files."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        text_parts = [page.extract_text() or "" for page in reader.pages]
        return "\n".join(text_parts)

    if lower.endswith((".txt", ".md", ".csv")):
        return content.decode("utf-8", errors="ignore")

    raise ValueError("Unsupported file type. Upload PDF, TXT, MD, or CSV.")


async def _try_index_resource_for_mentor(filename: str, content: bytes) -> dict[str, Any]:
    """Index uploaded resource into mentor RAG when possible."""
    if not haystack_client.configured:
        return {"filename": filename, "status": "skipped", "error": "Mentor not configured"}

    if not filename.lower().endswith(".pdf"):
        return {"filename": filename, "status": "skipped", "error": "Only PDF is indexed for mentor"}

    result = await haystack_client.index_pdf(content, filename)
    status = str(result.get("status", "error"))
    if result.get("error"):
        return {"filename": filename, "status": "error", "error": str(result["error"])}
    return {"filename": filename, "status": status}


async def _get_resource_context_text(resource_context_id: str) -> str:
    """Resolve stored resource context text by id."""
    contexts = get_collection("resource_contexts")
    doc = await contexts.find_one({"resource_context_id": resource_context_id})
    if not doc:
        return ""
    raw = doc.get("resource_text")
    return str(raw).strip() if isinstance(raw, str) else ""


def _question_fallback(node: dict[str, Any], question_type: str = "mcq") -> dict[str, Any]:
    """Create a normalized fallback question payload from node metadata."""
    fallback = node["fallback"]
    bloom_level = int(node["bloom_level"])
    if question_type == "short_answer":
        return {
            "question_type": "short_answer",
            "question": f"In 2-3 sentences, explain: {fallback['question']}",
            "options": [],
            "correct": fallback["answer"],
            "answer": fallback["answer"],
            "bloom_level": bloom_level,
            "bloom_label": BLOOM_LABELS.get(bloom_level, "Remember"),
            "explanation": fallback["explanation"],
        }
    return {
        "question_type": "mcq",
        "question": fallback["question"],
        "options": fallback["options"],
        "correct": fallback["answer"],
        "answer": fallback["answer"],
        "bloom_level": bloom_level,
        "bloom_label": BLOOM_LABELS.get(bloom_level, "Remember"),
        "explanation": fallback["explanation"],
    }


def _confidence_context(confidence: int) -> str:
    """Build confidence-context string for misconception prompt."""
    if confidence >= 4:
        return f"The student was very confident (rated {confidence}/5) - this indicates a deep misconception."
    return f"The student was unsure (rated {confidence}/5) - this is a knowledge gap, not a fixed wrong belief."


def _parse_guru_output(raw_text: str) -> tuple[str, str]:
    """Extract Guru reply body and verdict token (PASSED/RETRY/FAILED)."""
    lines = [line.strip() for line in raw_text.strip().splitlines() if line.strip()]
    if not lines:
        return ("Please restate your reasoning with one precise technical claim.", "RETRY")

    token = lines[-1].upper()
    if token in {"PASSED", "RETRY", "FAILED"}:
        reply = "\n".join(lines[:-1]).strip()
        if not reply:
            reply = "Clarify your reasoning in one concise technical statement."
        return (reply, token)

    return (raw_text.strip(), "RETRY")


def _normalize_answer_text(value: str) -> str:
    """Normalize answer text for robust equality checks."""
    lowered = value.strip().lower()
    lowered = re.sub(r"^[a-d]\s*[\).:\-]\s*", "", lowered)
    lowered = re.sub(r"[^a-z0-9\s]", "", lowered)
    lowered = re.sub(r"\s+", " ", lowered)
    return lowered.strip()


def _is_mcq_answer_correct(user_answer: str, correct_answer: str, options: list[str] | None = None) -> bool:
    """Return True when user answer matches known MCQ correct answer (including letter choices)."""
    if not user_answer or not correct_answer:
        return False

    normalized_user = _normalize_answer_text(user_answer)
    normalized_correct = _normalize_answer_text(correct_answer)
    if normalized_user and normalized_user == normalized_correct:
        return True

    if options:
        cleaned_options = [opt for opt in options if isinstance(opt, str) and opt.strip()]
        normalized_options = [_normalize_answer_text(opt) for opt in cleaned_options]
        if normalized_correct in normalized_options:
            correct_index = normalized_options.index(normalized_correct)
            option_letter = chr(ord("a") + correct_index)
            if normalized_user in {option_letter, f"option {option_letter}"}:
                return True

    return False



def _build_local_domain_graph(domain: str, goal: str) -> dict[str, dict[str, Any]]:
    domain_key = domain.strip().lower()
    slug = domain_key.replace(" ", "_") or "custom_domain"
    if domain_key == "machine learning":
        return KNOWLEDGE_GRAPH

    templates: dict[str, list[str]] = {
        "business": [
            "Problem Framing",
            "Customer Discovery",
            "Market Research",
            "Value Proposition",
            "Business Model",
            "Pricing Strategy",
            "Go-To-Market",
            "Unit Economics",
            "Execution Metrics",
            "Scale and Moats",
        ],
        "dsa": [
            "Problem Modeling",
            "Arrays and Strings",
            "Hashing and Frequency",
            "Stacks and Queues",
            "Linked Lists",
            "Trees and Traversals",
            "Graphs and Search",
            "Greedy Methods",
            "Dynamic Programming",
            "Complexity Tradeoffs",
        ],
        "system design": [
            "Requirements and Constraints",
            "Traffic and Load",
            "Data Modeling",
            "APIs and Contracts",
            "Caching Layer",
            "Storage Design",
            "Consistency and Replication",
            "Scaling Patterns",
            "Reliability and Observability",
            "Architecture Review",
        ],
        "web development": [
            "HTML and Semantics",
            "CSS Layouts",
            "JavaScript Fundamentals",
            "Component State",
            "Client-Server Data Flow",
            "Forms and Validation",
            "Routing and Navigation",
            "Performance Optimization",
            "Security Basics",
            "Deployment and Tooling",
        ],
    }
    titles = templates.get(domain_key, [
        f"{domain.strip() or 'Core'} Foundations",
        f"{domain.strip() or 'Core'} Concepts",
        f"{domain.strip() or 'Core'} Practice",
        f"{domain.strip() or 'Core'} Patterns",
        f"{domain.strip() or 'Core'} Analysis",
        f"{domain.strip() or 'Core'} Application",
        f"{domain.strip() or 'Core'} Debugging",
        f"{domain.strip() or 'Core'} Optimization",
        f"{domain.strip() or 'Core'} Evaluation",
        f"{domain.strip() or 'Core'} Mastery",
    ])
    prereq_map: dict[int, list[int]] = {
        1: [],
        2: [1],
        3: [1],
        4: [2],
        5: [2, 3],
        6: [3],
        7: [4, 5],
        8: [5, 6],
        9: [7],
        10: [8, 9],
    }
    graph: dict[str, dict[str, Any]] = {}
    for index, title in enumerate(titles, start=1):
        node_id = f"{slug}_{index}"
        prereqs = [f"{slug}_{prereq_index}" for prereq_index in prereq_map[index]]
        graph[node_id] = {
            "id": node_id,
            "title": title,
            "prereqs": prereqs,
            "bloom_level": min(6, max(1, (index + 1) // 2)),
            "domain": domain,
            "position": {"x": 70 + ((index - 1) % 3) * 230, "y": 160 + ((index - 1) // 3) * 150},
            "fallback": {
                "question": f"Which idea best captures {title.lower()} in {domain}?",
                "options": ["Core concept", "Implementation detail", "Edge case", "Historical note"],
                "answer": "Core concept",
                "explanation": f"{title} is a foundational concept in {domain}. Goal alignment: {goal or 'build a coherent learning path' }.",
            },
            "misconceptions": [
                {
                    "id": f"{node_id}_m1",
                    "name": f"Confusing {title} with surface details",
                    "trigger_keywords": [title.split()[0].lower()],
                    "explanation": f"Learners often mistake {title.lower()} for implementation trivia instead of the underlying concept.",
                    "micro_lesson": f"Focus on the purpose of {title.lower()} before memorizing examples.",
                }
            ],
            "source_evidence": [],
        }
    return graph or KNOWLEDGE_GRAPH


async def _generate_dynamic_graph(domain: str, goal: str) -> dict[str, Any]:
    prompt = GRAPH_GENERATOR_USER_TEMPLATE.format(domain=domain, goal=goal)
    try:
        completion = await client.chat.completions.create(
            model="openai/gpt-oss-120b",
            temperature=0.3,
            messages=[
                {"role": "system", "content": GRAPH_GENERATOR_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
        )
        raw = completion.choices[0].message.content
        return _safe_json_loads(raw or "")
    except Exception as e:
        logger.error("Dynamic graph generation failed: %s", e)
        return KNOWLEDGE_GRAPH


async def _generate_resource_graph(domain: str, goal: str, resource_text: str) -> dict[str, Any]:
    """Generate a custom graph constrained to user-provided study material."""
    trimmed = _trim_resource_text(resource_text)
    if not trimmed:
        return await _generate_dynamic_graph(domain, goal)

    prompt = RESOURCE_GRAPH_GENERATOR_USER_TEMPLATE.format(
        domain=domain,
        goal=goal,
        resource_text=trimmed,
    )
    try:
        completion = await client.chat.completions.create(
            model="openai/gpt-oss-120b",
            temperature=0.25,
            messages=[
                {"role": "system", "content": RESOURCE_GRAPH_GENERATOR_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
        )
        raw = completion.choices[0].message.content
        return _safe_json_loads(raw or "")
    except Exception as e:
        logger.error("Resource-grounded graph generation failed: %s", e)
        return await _generate_dynamic_graph(domain, goal)


def _normalize_graph_payload(payload: Any) -> dict[str, dict[str, Any]]:
    """Normalize LLM output into a node-id keyed graph dictionary."""
    if isinstance(payload, list):
        nodes = payload
    elif isinstance(payload, dict):
        nodes = list(payload.values())
    else:
        return KNOWLEDGE_GRAPH

    normalized: dict[str, dict[str, Any]] = {}
    for index, node in enumerate(nodes, start=1):
        if not isinstance(node, dict):
            continue

        node_id = node.get("id")
        if not isinstance(node_id, str) or not node_id.strip():
            node_id = f"dynamic_{index}"

        raw_evidence = node.get("source_evidence", node.get("sourceEvidence", []))
        if isinstance(raw_evidence, str):
            source_evidence = [raw_evidence.strip()] if raw_evidence.strip() else []
        elif isinstance(raw_evidence, list):
            source_evidence = [str(item).strip() for item in raw_evidence if str(item).strip()]
        else:
            source_evidence = []

        normalized[node_id] = {
            "id": node_id,
            "title": str(node.get("title", node_id)),
            "prereqs": list(node.get("prereqs", [])) if isinstance(node.get("prereqs"), list) else [],
            "bloom_level": int(node.get("bloom_level", 1)),
            "domain": str(node.get("domain", "")),
            "position": node.get("position", {"x": 50 + (index - 1) * 220, "y": 200}),
            "fallback": node.get(
                "fallback",
                {
                    "question": "What does this concept mainly test?",
                    "options": ["A", "B", "C", "D"],
                    "answer": "A",
                    "explanation": "Fallback generated locally.",
                },
            ),
            "misconceptions": node.get("misconceptions", []),
            "source_evidence": source_evidence[:3],
        }

    return normalized or KNOWLEDGE_GRAPH


async def _upsert_dynamic_graph(session_id: str, domain: str, graph: dict[str, dict[str, Any]]) -> None:
    dynamic_graphs = get_collection("dynamic_graphs")
    now = _now_utc()
    await dynamic_graphs.update_one(
        {"session_id": session_id, "domain": domain},
        {
            "$set": {
                "session_id": session_id,
                "domain": domain,
                "nodes": graph,
                "generated_at": now,
                "expires_at": now + timedelta(days=7),
            }
        },
        upsert=True,
    )


async def _persist_domain_graph(session_id: str, domain: str, graph: dict[str, dict[str, Any]]) -> None:
    users = get_collection("users")
    now = _now_utc()
    await users.update_one(
        {"session_id": session_id},
        {
            "$set": {
                "knowledge_graph": graph,
                "knowledge_graph_domain": domain,
                "profile.domain": domain,
                "mastery_map": {},
                "confidence_map": {},
                "graph_state": compute_graph_state({}, graph),
                "metacognition": [],
                "calibration_score": 0,
                "calibration_rank": get_calibration_rank(0),
                "nodes_completed": [],
                "misconceptions_fixed": 0,
                "grill_max_streak": 0,
                "updated_at": now,
            }
        },
    )


async def _resolve_session_graph(session_id: str, domain: str | None = None) -> dict[str, dict[str, Any]]:
    users = get_collection("users")
    user_doc = await users.find_one({"session_id": session_id})
    active_domain = domain or str((user_doc or {}).get("profile", {}).get("domain", "Machine Learning"))

    if domain is None and user_doc and user_doc.get("knowledge_graph"):
        return user_doc["knowledge_graph"]

    dynamic_graphs = get_collection("dynamic_graphs")
    cached = await dynamic_graphs.find_one(
        {"session_id": session_id, "domain": active_domain, "expires_at": {"$gt": _now_utc()}},
        sort=[("generated_at", -1)],
    )
    if cached and isinstance(cached.get("nodes"), dict):
        return cached["nodes"]

    if active_domain.strip().lower() != "machine learning":
        profile = (user_doc or {}).get("profile", {})
        goal = str(profile.get("goal", ""))
        graph = _build_local_domain_graph(active_domain, goal)
        await _upsert_dynamic_graph(session_id, active_domain, graph)
        await _persist_domain_graph(session_id, active_domain, graph)
        return graph

    return KNOWLEDGE_GRAPH

async def _get_user_graph(session_id: str) -> dict[str, Any]:
    users = get_collection("users")
    doc = await users.find_one({"session_id": session_id})
    if doc and "knowledge_graph" in doc:
        return doc["knowledge_graph"]
    return KNOWLEDGE_GRAPH

def _validate_question_payload(payload: dict[str, Any]) -> bool:
    """Validate generated question JSON fields."""
    question_type = str(payload.get("question_type", "mcq")).strip().lower()
    question = payload.get("question")
    options = payload.get("options")
    correct = payload.get("correct")
    explanation = payload.get("explanation")
    bloom_level = payload.get("bloom_level")
    bloom_label = payload.get("bloom_label")
    if not isinstance(question, str) or not question.strip():
        return False
    if question_type == "mcq":
        if not isinstance(options, list) or len(options) != 4:
            return False
        if not all(isinstance(opt, str) and opt.strip() for opt in options):
            return False
        if not isinstance(correct, str) or correct not in options:
            return False
    elif question_type == "short_answer":
        if options is not None and (not isinstance(options, list) or len(options) > 0):
            return False
        if not isinstance(correct, str) or not correct.strip():
            return False
    else:
        return False
    if not isinstance(explanation, str) or not explanation.strip():
        return False
    if not isinstance(bloom_level, int) or bloom_level < 1 or bloom_level > 6:
        return False
    if not isinstance(bloom_label, str) or not bloom_label.strip():
        return False
    return True


def _build_track_snapshot(user_doc: dict[str, Any], *, track_id: str | None = None, title: str | None = None, level: str | None = None) -> dict[str, Any]:
    """Create a graph track snapshot from active user state."""
    graph = user_doc.get("knowledge_graph", {})
    nodes_completed = list(user_doc.get("nodes_completed", []))
    node_count = len(graph) if isinstance(graph, dict) else 0
    mastered_count = len(nodes_completed)
    safe_track_id = track_id or str(user_doc.get("active_track_id") or "track_foundation")
    safe_level = level or ("advanced" if "advanced" in safe_track_id else "foundation")
    safe_title = title or ("Advanced Track" if safe_level == "advanced" else "Foundation Track")
    now_iso = _now_utc().isoformat()
    return {
        "track_id": safe_track_id,
        "title": safe_title,
        "level": safe_level,
        "domain": user_doc.get("knowledge_graph_domain", (user_doc.get("profile", {}) or {}).get("domain", "Machine Learning")),
        "insight": str(user_doc.get("active_track_insight", "")).strip(),
        "knowledge_graph": graph if isinstance(graph, dict) else {},
        "mastery_map": dict(user_doc.get("mastery_map", {})),
        "confidence_map": dict(user_doc.get("confidence_map", {})),
        "graph_state": dict(user_doc.get("graph_state", {})),
        "metacognition": list(user_doc.get("metacognition", [])),
        "calibration_score": int(user_doc.get("calibration_score", 0)),
        "calibration_rank": str(user_doc.get("calibration_rank", "Guesser")),
        "nodes_completed": nodes_completed,
        "misconceptions_fixed": int(user_doc.get("misconceptions_fixed", 0)),
        "grill_max_streak": int(user_doc.get("grill_max_streak", 0)),
        "node_count": node_count,
        "mastered_count": mastered_count,
        "updated_at": now_iso,
        "created_at": str(user_doc.get("created_at", now_iso)),
    }


def _upsert_track_snapshot(tracks: list[dict[str, Any]], snapshot: dict[str, Any]) -> list[dict[str, Any]]:
    """Insert or replace a track snapshot by track_id."""
    next_tracks = [t for t in tracks if str(t.get("track_id")) != str(snapshot.get("track_id"))]
    next_tracks.append(snapshot)
    return next_tracks


def _compose_lagging_insight(metacognition: list[dict[str, Any]]) -> str:
    """Create a concise descriptive insight for lagging areas and improvement focus."""
    if not metacognition:
        return "You completed the foundation graph. Continue with advanced application and synthesis tasks."

    ranked = sorted(
        [m for m in metacognition if isinstance(m, dict)],
        key=lambda row: abs(float(row.get("gap", 0))),
        reverse=True,
    )
    top = ranked[:2]
    if not top:
        return "Your calibration is stable. Move to advanced scenario-based problem solving."

    parts: list[str] = []
    for row in top:
        title = str(row.get("node_title") or row.get("node_id") or "a key concept")
        verdict = str(row.get("verdict") or "calibrated")
        if verdict == "overconfident":
            parts.append(f"{title}: you tend to overestimate mastery; improve by writing explicit reasoning checks")
        elif verdict == "underconfident":
            parts.append(f"{title}: you are better than you think; improve by committing to first-principles explanations")
        else:
            parts.append(f"{title}: maintain consistency with higher-difficulty retrieval")
    return "; ".join(parts)


async def _load_user_state(session_id: str) -> dict[str, Any] | None:
    """Load and serialize full user state from MongoDB."""
    users = get_collection("users")
    misconceptions = get_collection("misconception_log")
    fsrs_states = get_collection("fsrs_states")

    user_doc = await users.find_one({"session_id": session_id})
    if user_doc is None:
        return None

    active_track_id = str(user_doc.get("active_track_id") or "track_foundation")
    raw_tracks = user_doc.get("graph_tracks")
    tracks = raw_tracks if isinstance(raw_tracks, list) else []
    active_snapshot = _build_track_snapshot(user_doc, track_id=active_track_id)
    tracks = _upsert_track_snapshot([t for t in tracks if isinstance(t, dict)], active_snapshot)
    user_doc["graph_tracks"] = tracks
    user_doc["active_track_id"] = active_track_id
    await users.update_one(
        {"session_id": session_id},
        {
            "$set": {
                "graph_tracks": tracks,
                "active_track_id": active_track_id,
                "active_track_insight": active_snapshot.get("insight", ""),
                "updated_at": _now_utc(),
            }
        },
    )

    custom_graph = user_doc.get("knowledge_graph", KNOWLEDGE_GRAPH)
    normalized_graph_state = normalize_graph_state_map(user_doc.get("graph_state"))
    if not normalized_graph_state:
        normalized_graph_state = compute_graph_state(dict(user_doc.get("mastery_map", {})), custom_graph)
    user_doc["graph_state"] = normalized_graph_state

    unresolved_cursor = misconceptions.find({"session_id": session_id, "resolved": False})
    history_cursor = misconceptions.find({"session_id": session_id}).sort("detected_at", -1)
    fsrs_cursor = fsrs_states.find({"session_id": session_id})
    unresolved = await unresolved_cursor.to_list(length=500)
    history = await history_cursor.to_list(length=500)
    fsrs = await fsrs_cursor.to_list(length=500)

    return {
        "user": _serialize_document(user_doc),
        "unresolved_misconceptions": _serialize_document(unresolved),
        "misconception_history": _serialize_document(history),
        "fsrs_states": _serialize_document(fsrs),
        "graph_tracks": _serialize_document(tracks),
        "active_track_id": active_track_id,
        "active_track_insight": str(active_snapshot.get("insight", "")),
    }


# Startup/shutdown logic handled via lifespan context manager above.


@app.get("/api/health", response_model=APIResponse)
async def health() -> dict[str, Any]:
    """Return service health including MongoDB, Redis, and PostgreSQL connectivity."""
    try:
        mongo_ok = False
        redis_ok = False
        postgres_ok = False

        try:
            await get_db().command("ping")
            mongo_ok = True
        except Exception as e:
            logger.error("MongoDB health check failed: %s", e, exc_info=True)

        try:
            await get_redis().ping()
            redis_ok = True
        except Exception as e:
            logger.error("Redis health check failed: %s", e, exc_info=True)

        try:
            pool = get_pool()
            async with pool.acquire() as conn:
                await conn.fetchval("SELECT 1")
            postgres_ok = True
        except Exception as e:
            logger.error("PostgreSQL health check failed: %s", e, exc_info=True)

        return ok_response(
            {
                "mongo": mongo_ok,
                "redis": redis_ok,
                "postgres": postgres_ok,
                "all_ok": mongo_ok and redis_ok and postgres_ok,
                "checked_at": _now_utc().isoformat(),
            }
        )
    except Exception as e:
        logger.error("Health route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.get("/api/graph", response_model=APIResponse)
async def graph(session_id: str | None = None, domain: str | None = None) -> dict[str, Any]:
    """Return the active knowledge graph for a session and optional domain."""
    try:
        if session_id:
            graph_data = await _resolve_session_graph(session_id, domain)
            return ok_response({"nodes": list(graph_data.values())})
        return ok_response({"nodes": get_all_nodes()})
    except Exception as e:
        logger.error("Graph route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/graph/resource/upload", response_model=APIResponse)
async def upload_graph_resource(
    file: UploadFile | None = File(default=None),
    files: list[UploadFile] | None = File(default=None),
) -> dict[str, Any]:
    """Upload one or more study resources, merge extracted text, and store reusable context."""
    try:
        uploads: list[UploadFile] = []
        if file is not None:
            uploads.append(file)
        if files:
            uploads.extend(files)
        if not uploads:
            return err_response("Upload at least one file.")

        chunks: list[str] = []
        filenames: list[str] = []
        mentor_indexing: list[dict[str, Any]] = []

        for uploaded in uploads:
            payload = await uploaded.read()
            if not payload:
                continue

            filename = uploaded.filename or "resource.pdf"
            extracted_text = _extract_resource_text(filename, payload)
            cleaned_text = _trim_resource_text(extracted_text, max_chars=10000)
            if cleaned_text:
                chunks.append(f"[Source: {filename}]\n{cleaned_text}")
                filenames.append(filename)

            mentor_indexing.append(await _try_index_resource_for_mentor(filename, payload))

        merged_text = _trim_resource_text("\n\n".join(chunks), max_chars=32000)
        trimmed = merged_text
        if not trimmed:
            return err_response("Could not extract readable text from the file.")

        resource_context_id = str(uuid.uuid4())
        contexts = get_collection("resource_contexts")
        await contexts.insert_one(
            {
                "resource_context_id": resource_context_id,
                "filenames": filenames,
                "files_count": len(filenames),
                "resource_text": trimmed,
                "mentor_indexing": mentor_indexing,
                "created_at": _now_utc(),
            }
        )

        return ok_response(
            {
                "resource_context_id": resource_context_id,
                "filenames": filenames,
                "files_count": len(filenames),
                "preview": trimmed[:260],
                "mentor_indexing": mentor_indexing,
            }
        )
    except ValueError as ve:
        return err_response(str(ve))
    except Exception as e:
        logger.error("Graph resource upload failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/graph/generate", response_model=APIResponse)
async def graph_generate(request: GraphGenerateRequest) -> dict[str, Any]:
    """Generate or fetch a cached graph for a session and domain."""
    try:
        profile_domain = request.domain.strip() or "Machine Learning"
        profile_goal = str((request.profile or {}).get("goal", "")).strip()
        resource_text = (request.resource_text or "").strip()
        if not resource_text and request.resource_context_id:
            resource_text = await _get_resource_context_text(request.resource_context_id)

        if resource_text:
            generated = await _generate_resource_graph(profile_domain, profile_goal, resource_text)
            graph_data = _normalize_graph_payload(generated)
            await _upsert_dynamic_graph(request.session_id, profile_domain, graph_data)
            await _persist_domain_graph(request.session_id, profile_domain, graph_data)
        else:
            graph_data = await _resolve_session_graph(request.session_id, profile_domain)

        return ok_response({"session_id": request.session_id, "domain": profile_domain, "nodes": list(graph_data.values())})
    except Exception as e:
        logger.error("Graph generate route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/graph/advance", response_model=APIResponse)
async def graph_advance(request: GraphAdvanceRequest) -> dict[str, Any]:
    """Archive current track progress, generate advanced continuation graph, and switch active track."""
    try:
        users = get_collection("users")
        user_doc = await users.find_one({"session_id": request.session_id})
        if user_doc is None:
            return err_response("Session not found.")

        current_track_id = str(user_doc.get("active_track_id") or "track_foundation")
        tracks = [t for t in user_doc.get("graph_tracks", []) if isinstance(t, dict)]
        tracks = _upsert_track_snapshot(tracks, _build_track_snapshot(user_doc, track_id=current_track_id))

        profile = user_doc.get("profile", {}) if isinstance(user_doc.get("profile"), dict) else {}
        domain = str(user_doc.get("knowledge_graph_domain") or profile.get("domain", "Machine Learning"))
        goal = str(profile.get("goal", "")).strip()
        lagging_insight = _compose_lagging_insight(list(user_doc.get("metacognition", [])))
        advanced_goal = (
            f"{goal}. Create an advanced continuation syllabus beyond fundamentals. "
            f"Focus weak areas and improvements: {lagging_insight}"
        ).strip()

        generated = await _generate_dynamic_graph(domain, advanced_goal)
        graph_data = _normalize_graph_payload(generated)

        new_track_id = f"track_advanced_{uuid.uuid4().hex[:8]}"
        now = _now_utc()
        new_track_snapshot = {
            "track_id": new_track_id,
            "title": f"Advanced {domain}",
            "level": "advanced",
            "domain": domain,
            "insight": lagging_insight,
            "knowledge_graph": graph_data,
            "mastery_map": {},
            "confidence_map": {},
            "graph_state": compute_graph_state({}, graph_data),
            "metacognition": [],
            "calibration_score": 0,
            "calibration_rank": get_calibration_rank(0),
            "nodes_completed": [],
            "misconceptions_fixed": 0,
            "grill_max_streak": 0,
            "node_count": len(graph_data),
            "mastered_count": 0,
            "created_at": now.isoformat(),
            "updated_at": now.isoformat(),
        }
        tracks = _upsert_track_snapshot(tracks, new_track_snapshot)

        await users.update_one(
            {"session_id": request.session_id},
            {
                "$set": {
                    "knowledge_graph": graph_data,
                    "knowledge_graph_domain": domain,
                    "active_track_id": new_track_id,
                    "active_track_insight": lagging_insight,
                    "graph_tracks": tracks,
                    "mastery_map": {},
                    "confidence_map": {},
                    "graph_state": compute_graph_state({}, graph_data),
                    "metacognition": [],
                    "calibration_score": 0,
                    "calibration_rank": get_calibration_rank(0),
                    "nodes_completed": [],
                    "misconceptions_fixed": 0,
                    "grill_max_streak": 0,
                    "updated_at": now,
                }
            },
        )

        await _upsert_dynamic_graph(request.session_id, domain, graph_data)
        state = await _load_user_state(request.session_id)
        return ok_response({"insight": lagging_insight, **(state or {})})
    except Exception as e:
        logger.error("Graph advance route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/graph/switch", response_model=APIResponse)
async def graph_switch(request: GraphSwitchRequest) -> dict[str, Any]:
    """Switch active graph track while preserving progress snapshots."""
    try:
        users = get_collection("users")
        user_doc = await users.find_one({"session_id": request.session_id})
        if user_doc is None:
            return err_response("Session not found.")

        tracks = [t for t in user_doc.get("graph_tracks", []) if isinstance(t, dict)]
        if not tracks:
            return err_response("No graph tracks found for this session.")

        current_track_id = str(user_doc.get("active_track_id") or "track_foundation")
        tracks = _upsert_track_snapshot(tracks, _build_track_snapshot(user_doc, track_id=current_track_id))

        target = next((t for t in tracks if str(t.get("track_id")) == request.track_id), None)
        if target is None:
            return err_response("Requested track not found.")

        graph_data = target.get("knowledge_graph") if isinstance(target.get("knowledge_graph"), dict) else {}
        now = _now_utc()
        await users.update_one(
            {"session_id": request.session_id},
            {
                "$set": {
                    "knowledge_graph": graph_data,
                    "knowledge_graph_domain": str(target.get("domain", user_doc.get("knowledge_graph_domain", "Machine Learning"))),
                    "active_track_id": str(target.get("track_id")),
                    "active_track_insight": str(target.get("insight", "")),
                    "graph_tracks": tracks,
                    "mastery_map": dict(target.get("mastery_map", {})),
                    "confidence_map": dict(target.get("confidence_map", {})),
                    "graph_state": dict(target.get("graph_state", compute_graph_state({}, graph_data))),
                    "metacognition": list(target.get("metacognition", [])),
                    "calibration_score": int(target.get("calibration_score", 0)),
                    "calibration_rank": str(target.get("calibration_rank", get_calibration_rank(0))),
                    "nodes_completed": list(target.get("nodes_completed", [])),
                    "misconceptions_fixed": int(target.get("misconceptions_fixed", 0)),
                    "grill_max_streak": int(target.get("grill_max_streak", 0)),
                    "updated_at": now,
                }
            },
        )

        state = await _load_user_state(request.session_id)
        return ok_response(state)
    except Exception as e:
        logger.error("Graph switch route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/session/init", response_model=APIResponse)
async def init_session(request: InitSessionRequest) -> dict[str, Any]:
    """Create a new user session and initialize persisted profile/state."""
    try:
        users = get_collection("users")
        session_id = str(uuid.uuid4())
        now = _now_utc()
        profile = _normalize_profile(request.profile)
        domain = str(profile.get("domain", "Machine Learning"))
        goal = str(profile.get("goal", ""))

        resource_text = ""
        resource_context_id = str(profile.get("resource_context_id", "")).strip()
        if resource_context_id:
            resource_text = await _get_resource_context_text(resource_context_id)

        if resource_text:
            generated = await _generate_resource_graph(domain, goal, resource_text)
            custom_graph = _normalize_graph_payload(generated)
            await _upsert_dynamic_graph(session_id, domain, custom_graph)
        else:
            custom_graph = await _resolve_session_graph(session_id, domain)

        graph_state = compute_graph_state({}, custom_graph)
        base_track_id = "track_foundation"
        base_track_snapshot = {
            "track_id": base_track_id,
            "title": "Foundation Track",
            "level": "foundation",
            "domain": profile.get("domain", "Machine Learning"),
            "insight": "Complete this foundation map to unlock advanced continuation topics.",
            "knowledge_graph": custom_graph,
            "mastery_map": {},
            "confidence_map": {},
            "graph_state": graph_state,
            "metacognition": [],
            "calibration_score": 0,
            "calibration_rank": get_calibration_rank(0),
            "nodes_completed": [],
            "misconceptions_fixed": 0,
            "grill_max_streak": 0,
            "node_count": len(custom_graph),
            "mastered_count": 0,
            "created_at": now.isoformat(),
            "updated_at": now.isoformat(),
        }

        user_doc: dict[str, Any] = {
            "session_id": session_id,
            "knowledge_graph": custom_graph,
            "knowledge_graph_domain": profile.get("domain", "Machine Learning"),
            "active_track_id": base_track_id,
            "active_track_insight": base_track_snapshot["insight"],
            "graph_tracks": [base_track_snapshot],
            "created_at": now,
            "updated_at": now,
            "profile": profile,
            "mastery_map": {},
            "confidence_map": {},
            "graph_state": graph_state,
            "metacognition": [],
            "calibration_score": 0,
            "calibration_rank": get_calibration_rank(0),
            "nodes_completed": [],
            "misconceptions_fixed": 0,
            "grill_max_streak": 0,
            "total_sessions": 1,
        }
        await users.insert_one(user_doc)

        await session_set(
            session_id,
            {
                "screen": "onboarding",
                "active_node": None,
                "grill_round": 0,
                "updated_at": now.isoformat(),
            },
        )

        user_state = await _load_user_state(session_id)
        return ok_response({"session_id": session_id, **(user_state or {})})
    except Exception as e:
        logger.error("Session init failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/assess", response_model=APIResponse)
async def assess(request: AssessRequest) -> dict[str, Any]:
    """Score diagnostic answers and persist mastery, calibration, and analytics."""
    try:
        users = get_collection("users")
        user_doc = await users.find_one({"session_id": request.session_id})
        if user_doc is None:
            return err_response("Session not found.")

        mastery_map: dict[str, str] = dict(user_doc.get("mastery_map", {}))
        confidence_map: dict[str, int] = dict(user_doc.get("confidence_map", {}))

        for answer in request.answers:
            custom_graph = user_doc.get("knowledge_graph", KNOWLEDGE_GRAPH)
            node = custom_graph.get(answer.node_id, KNOWLEDGE_GRAPH.get(answer.node_id, {}))
            mastery = calculate_mastery(answer.is_correct, answer.confidence)
            mastery_map[answer.node_id] = mastery
            confidence_map[answer.node_id] = answer.confidence
            await insert_assessment_event(
                session_id=request.session_id,
                node_id=answer.node_id,
                node_title=node["title"],
                is_correct=answer.is_correct,
                predicted_confidence=answer.confidence,
                mastery_state=mastery,
                actual_score=ACTUAL_SCORE_MAP[mastery],
            )

        graph_state = compute_graph_state(mastery_map, custom_graph)
        metacognition = compute_metacognition(mastery_map, confidence_map, custom_graph)
        calibration_score = compute_calibration_score(metacognition)
        calibration_rank = get_calibration_rank(calibration_score)

        mastered_nodes = sorted([node_id for node_id, state in mastery_map.items() if state == "mastered"])
        await users.update_one(
            {"session_id": request.session_id},
            {
                "$set": {
                    "mastery_map": mastery_map,
                    "confidence_map": confidence_map,
                    "graph_state": graph_state,
                    "metacognition": metacognition,
                    "calibration_score": calibration_score,
                    "calibration_rank": calibration_rank,
                    "nodes_completed": mastered_nodes,
                    "updated_at": _now_utc(),
                }
            },
        )

        await insert_calibration_history(
            session_id=request.session_id,
            calibration_score=calibration_score,
            calibration_rank=calibration_rank,
            nodes_assessed=len(metacognition),
        )

        user_state = await _load_user_state(request.session_id)
        if user_state is None:
            return err_response("Failed to load updated user state.")
        return ok_response(user_state)
    except Exception as e:
        logger.error("Assess failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/question", response_model=APIResponse)
async def question(request: QuestionRequest) -> dict[str, Any]:
    """Generate and cache a question for the requested node and Bloom level."""
    try:
        custom_graph = await _get_user_graph(request.session_id)
        node = custom_graph.get(request.node_id, KNOWLEDGE_GRAPH.get(request.node_id, {}))
        mode = (request.question_mode or "mcq").strip().lower()
        round_num = request.round_num or 1
        if mode == "mixed":
            seed = f"{request.session_id}:{request.node_id}"
            parity = int(hashlib.md5(seed.encode("utf-8")).hexdigest(), 16) % 2
            requested_type = "short_answer" if (round_num + parity) % 2 == 0 else "mcq"
        elif mode in {"mcq", "short_answer"}:
            requested_type = mode
        else:
            requested_type = "mcq"

        cache_input = f"{request.node_id}{request.bloom_level}{request.student_interest}{requested_type}{round_num}"
        cache_key = f"llm:question:{hashlib.md5(cache_input.encode('utf-8')).hexdigest()}"

        cached = await cache_get(cache_key)
        if cached is not None:
            return ok_response(cached)

        prompt = QUESTION_USER_TEMPLATE.format(
            node_title=node["title"],
            bloom_level=request.bloom_level,
            bloom_label=BLOOM_LABELS.get(request.bloom_level, "Remember"),
            student_interest=request.student_interest,
            question_type=requested_type,
        )

        try:
            completion = await asyncio.wait_for(client.chat.completions.create(
                    model="openai/gpt-oss-120b",
                    temperature=0.4,
                    messages=[
                        {"role": "system", "content": QUESTION_SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                ), timeout=8.0)
            raw = completion.choices[0].message.content if completion.choices else ""
            parsed = _safe_json_loads(raw or "")
            if not isinstance(parsed, dict) or not _validate_question_payload(parsed):
                raise ValueError("Invalid question schema from model")

            parsed["question_type"] = requested_type
            parsed["answer"] = parsed["correct"]
            await cache_set(cache_key, parsed, 86400)
            return ok_response(parsed)
        except Exception as e:
            logger.error("Question generation fallback for %s: %s", request.node_id, e, exc_info=True)
            return ok_response(_question_fallback(node, requested_type))
    except Exception as e:
        logger.error("Question route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill/start", response_model=APIResponse)
async def grill_start(request: GrillStartRequest) -> dict[str, Any]:
    """Initialize a grill session document for a node."""
    try:
        sessions = get_collection("grill_sessions")
        custom_graph = await _get_user_graph(request.session_id)
        node = custom_graph.get(request.node_id, KNOWLEDGE_GRAPH.get(request.node_id, {}))
        node_title = node.get("title") if isinstance(node, dict) else None
        if not node_title:
            node_title = request.node_id.replace("_", " ").title()
        now = _now_utc()
        doc = {
            "session_id": request.session_id,
            "node_id": request.node_id,
            "node_title": node_title,
            "started_at": now,
            "completed_at": None,
            "rounds": [],
            "final_verdict": None,
            "grill_score": 0,
            "streak_achieved": 0,
        }
        result = await sessions.insert_one(doc)
        await session_set(
            request.session_id,
            {
                "screen": "grill",
                "active_node": request.node_id,
                "grill_round": 1,
                "updated_at": now.isoformat(),
            },
        )
        return ok_response({"grill_session_id": str(result.inserted_id), "node_title": node_title})
    except Exception as e:
        logger.error("Grill start failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill", response_model=APIResponse)
async def grill(request: GrillRequest) -> dict[str, Any]:
    """Evaluate student answer with Guru and append round data to grill session."""
    try:
        allowed = await rate_limit_check(
            session_id=request.session_id,
            action="grill",
            max_requests=10,
            window_seconds=60,
        )
        if not allowed:
            return err_response("Rate limit exceeded for Grill Me. Please wait a moment and retry.")

        sessions = get_collection("grill_sessions")
        session_doc = await sessions.find_one(
            {"session_id": request.session_id, "node_id": request.node_id},
            sort=[("started_at", -1)],
        )
        if session_doc is None:
            inserted = await sessions.insert_one(
                {
                    "session_id": request.session_id,
                    "node_id": request.node_id,
                    "node_title": request.node_title,
                    "started_at": _now_utc(),
                    "completed_at": None,
                    "rounds": [],
                    "final_verdict": None,
                    "grill_score": 0,
                    "streak_achieved": 0,
                }
            )
            session_doc = {"_id": inserted.inserted_id}

        prompt = GURU_USER_TEMPLATE.format(
            node_title=request.node_title,
            round_num=request.round_num,
            user_answer=request.user_answer,
            previous_context=request.previous_context,
        )

        messages = [{"role": "system", "content": GURU_SYSTEM_PROMPT}]
        if session_doc and "rounds" in session_doc:
            for past_round in session_doc["rounds"]:
                messages.append({
                    "role": "user", 
                    "content": f"Student (round {past_round.get('round_num')}): {past_round.get('user_answer')}"
                })
                if past_round.get("guru_reply"):
                    messages.append({"role": "assistant", "content": past_round["guru_reply"]})
        messages.append({"role": "user", "content": prompt})

        try:
            completion = await asyncio.wait_for(client.chat.completions.create(
                    model="openai/gpt-oss-120b",
                    temperature=0.3,
                    messages=messages,
                ), timeout=8.0)
            raw = completion.choices[0].message.content if completion.choices else ""
            guru_reply, verdict = _parse_guru_output(raw or "")
        except Exception as e:
            logger.error("Guru timeout/failure for %s: %s", request.node_id, e, exc_info=True)
            guru_reply = (
                "You are close. State the core principle in one precise sentence and connect it to this concept."
            )
            verdict = "PASSED"

        mcq_correct = _is_mcq_answer_correct(
            user_answer=request.user_answer,
            correct_answer=(request.correct_answer or ""),
            options=request.options,
        )
        if mcq_correct and verdict != "PASSED":
            verdict = "PASSED"
            guru_reply = (
                "Correct choice. Nice work. In one line, explain why this option fits better than one alternative."
            )

        round_doc = {
            "round_num": request.round_num,
            "question": (request.question or request.previous_context)[:500],
            "user_answer": request.user_answer,
            "confidence": request.confidence,
            "guru_reply": guru_reply,
            "verdict": verdict,
            "misconception_detected": None if verdict != "FAILED" else "detected",
            "created_at": _now_utc(),
        }
        await sessions.update_one({"_id": session_doc["_id"]}, {"$push": {"rounds": round_doc}})

        await session_set(
            request.session_id,
            {
                "screen": "grill",
                "active_node": request.node_id,
                "grill_round": request.round_num,
                "updated_at": _now_utc().isoformat(),
            },
        )

        return ok_response(
            {
                "guru_reply": guru_reply,
                "passed": verdict == "PASSED",
                "retry": verdict == "RETRY",
                "failed": verdict == "FAILED",
            }
        )
    except Exception as e:
        logger.error("Grill route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill/complete", response_model=APIResponse)
async def grill_complete(request: GrillCompleteRequest) -> dict[str, Any]:
    """Finalize grill session, update mastery/FSRS, and persist analytics."""
    try:
        sessions = get_collection("grill_sessions")
        users = get_collection("users")
        fsrs_states = get_collection("fsrs_states")
        now = _now_utc()

        try:
            grill_oid = ObjectId(request.grill_session_id)
        except Exception:
            return err_response("Invalid grill_session_id.")

        await sessions.update_one(
            {"_id": grill_oid, "session_id": request.session_id},
            {
                "$set": {
                    "completed_at": now,
                    "final_verdict": request.final_verdict,
                    "grill_score": request.grill_score,
                    "streak_achieved": request.streak_achieved,
                }
            },
        )

        session_doc = await sessions.find_one({"_id": grill_oid, "session_id": request.session_id})
        if session_doc is None:
            return err_response("Grill session not found.")

        user_doc = await users.find_one({"session_id": request.session_id})
        if user_doc is None:
            return err_response("Session not found.")

        mastery_map: dict[str, str] = dict(user_doc.get("mastery_map", {}))
        confidence_map: dict[str, int] = dict(user_doc.get("confidence_map", {}))
        nodes_completed: list[str] = list(user_doc.get("nodes_completed", []))
        max_streak = int(user_doc.get("grill_max_streak", 0))
        metacognition_existing = list(user_doc.get("metacognition", []))

        rounds = session_doc.get("rounds", [])
        last_confidence = None
        if isinstance(rounds, list) and rounds:
            tail = rounds[-1]
            if isinstance(tail, dict) and isinstance(tail.get("confidence"), int):
                last_confidence = int(tail["confidence"])

        final_verdict = request.final_verdict.lower()
        custom_graph = user_doc.get("knowledge_graph", KNOWLEDGE_GRAPH)
        if final_verdict == "passed":
            mastery_map[request.node_id] = "mastered"
            if request.node_id not in nodes_completed:
                nodes_completed.append(request.node_id)
        elif final_verdict == "partial" and request.node_id not in mastery_map:
            mastery_map[request.node_id] = "review_needed"
        elif final_verdict == "failed" and request.node_id not in mastery_map:
            mastery_map[request.node_id] = "beginner"

        if isinstance(last_confidence, int):
            confidence_map[request.node_id] = last_confidence

        graph_state = compute_graph_state(mastery_map, custom_graph)
        metacognition = compute_metacognition(mastery_map, confidence_map, custom_graph)
        if not metacognition:
            metacognition = metacognition_existing
        calibration_score = compute_calibration_score(metacognition)
        calibration_rank = get_calibration_rank(calibration_score)

        await users.update_one(
            {"session_id": request.session_id},
            {
                "$set": {
                    "mastery_map": mastery_map,
                    "confidence_map": confidence_map,
                    "graph_state": graph_state,
                    "metacognition": metacognition,
                    "calibration_score": calibration_score,
                    "calibration_rank": calibration_rank,
                    "nodes_completed": sorted(set(nodes_completed)),
                    "grill_max_streak": max(max_streak, request.streak_achieved),
                    "updated_at": now,
                }
            },
        )

        node_title = custom_graph.get(request.node_id, KNOWLEDGE_GRAPH.get(request.node_id, {})).get("title", request.node_id)
        await insert_grill_performance(
            session_id=request.session_id,
            node_id=request.node_id,
            node_title=node_title,
            grill_score=request.grill_score,
            streak_achieved=request.streak_achieved,
            misconception_detected=request.misconception_detected,
            rounds_taken=request.rounds_taken,
            final_verdict=request.final_verdict,
        )

        existing_fsrs = await fsrs_states.find_one({"session_id": request.session_id, "node_id": request.node_id})
        stability = float(existing_fsrs.get("stability", 2.5)) if existing_fsrs else 2.5
        difficulty = float(existing_fsrs.get("difficulty", 3.0)) if existing_fsrs else 3.0
        repetitions = int(existing_fsrs.get("repetitions", 0)) if existing_fsrs else 0

        if final_verdict == "passed":
            grade = 4 if request.rounds_taken <= 1 else 3
        elif final_verdict == "partial":
            grade = 2
        else:
            grade = 1

        new_stability, interval_days = update_fsrs(stability, difficulty, grade)
        if grade == 4:
            new_difficulty = max(0.0, round(difficulty - 0.2, 3))
        elif grade == 1:
            new_difficulty = min(5.0, round(difficulty + 0.2, 3))
        else:
            new_difficulty = difficulty

        next_review_at = now + timedelta(days=interval_days)
        retention_percent = calculate_retention(new_stability, 0.0)

        await fsrs_states.update_one(
            {"session_id": request.session_id, "node_id": request.node_id},
            {
                "$set": {
                    "stability": new_stability,
                    "difficulty": new_difficulty,
                    "last_reviewed_at": now,
                    "next_review_at": next_review_at,
                    "interval_days": interval_days,
                    "repetitions": repetitions + 1,
                    "retention_percent": retention_percent,
                    "updated_at": now,
                }
            },
            upsert=True,
        )

        user_state = await _load_user_state(request.session_id)
        if user_state is None:
            return err_response("Failed to load updated user state.")
        return ok_response(
            {
                **user_state,
                "next_review_at": next_review_at.isoformat(),
                "retention_percent": retention_percent,
            }
        )
    except Exception as e:
        logger.error("Grill complete failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill/voice", response_model=APIResponse)
async def grill_voice(audio: UploadFile = File(...)) -> dict[str, Any]:
    """Transcribe recorded audio using provider-compatible STT model."""
    try:
        blob = await audio.read()
        if not blob:
            return err_response("Audio upload was empty.")

        file_tuple = (audio.filename or "recording.webm", blob, audio.content_type or "audio/webm")
        try:
            result = await asyncio.wait_for(
                client.audio.transcriptions.create(model=STT_MODEL, file=file_tuple),
                timeout=15.0,
            )
        except Exception as e:
            logger.error("STT transcription failed for model %s: %s", STT_MODEL, e, exc_info=True)
            return err_response("Could not transcribe audio. Please type your answer instead.")

        transcript = getattr(result, "text", "")
        if not isinstance(transcript, str) or not transcript.strip():
            return err_response("Could not transcribe audio. Please type your answer instead.")
        return ok_response({"transcript": transcript.strip()})
    except Exception as e:
        logger.error("Grill voice route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill/speak", response_model=None)
async def grill_speak(request: TextSpeakRequest) -> StreamingResponse | JSONResponse:
    """Generate Guru TTS audio with OpenAI and stream MP3 bytes."""
    try:
        text = request.text.strip()[:500]
        if not text:
            return JSONResponse(status_code=400, content=err_response("Text cannot be empty."))

        try:
            speech = await asyncio.wait_for(client.audio.speech.create(
                    model="tts-1",
                    voice="alloy",
                    input=text,
                ), timeout=15.0)
            return StreamingResponse(speech.iter_bytes(), media_type="audio/mpeg")
        except Exception as e:
            logger.error("TTS generation failed: %s", e, exc_info=True)
            return JSONResponse(status_code=503, content=err_response("Voice unavailable."))
    except Exception as e:
        logger.error("Grill speak route failed: %s", e, exc_info=True)
        return JSONResponse(status_code=503, content=err_response(str(e)))


@app.post("/api/explain", response_model=APIResponse)
async def explain(request: ExplainRequest) -> dict[str, Any]:
    """Classify misconception for a wrong answer, cache, and persist in MongoDB."""
    try:
        custom_graph = await _get_user_graph(request.session_id)
        node = custom_graph.get(request.node_id, KNOWLEDGE_GRAPH.get(request.node_id, {}))
        answer_head = request.student_answer[:50]
        cache_input = f"{request.node_id}{answer_head}"
        cache_key = f"llm:explain:{hashlib.md5(cache_input.encode('utf-8')).hexdigest()}"
        cached = await cache_get(cache_key)
        if cached is not None:
            return ok_response(cached)

        misconceptions = node.get("misconceptions", [])
        confidence_context = _confidence_context(request.confidence)
        user_prompt = MISCONCEPTION_USER_TEMPLATE.format(
            node_title=request.node_title,
            student_answer=request.student_answer,
            correct_answer=request.correct_answer,
            confidence=request.confidence,
            confidence_context=confidence_context,
            misconceptions_json=json.dumps(misconceptions),
        )

        try:
            completion = await asyncio.wait_for(client.chat.completions.create(
                    model="openai/gpt-oss-120b",
                    temperature=0.2,
                    messages=[
                        {"role": "system", "content": MISCONCEPTION_SYSTEM_PROMPT},
                        {"role": "user", "content": user_prompt},
                    ],
                ), timeout=8.0)
            raw = completion.choices[0].message.content if completion.choices else ""
            parsed = _safe_json_loads(raw or "")
            if not isinstance(parsed, dict):
                raise ValueError("Misconception model output is not a JSON object.")

            required = ["misconception_name", "what_went_wrong", "correction", "analogy", "simpler_question"]
            for key in required:
                if not isinstance(parsed.get(key), str) or not str(parsed[key]).strip():
                    raise ValueError(f"Missing or invalid field: {key}")

            payload = {
                "misconception_name": parsed["misconception_name"].strip(),
                "what_went_wrong": parsed["what_went_wrong"].strip(),
                "correction": parsed["correction"].strip(),
                "analogy": parsed["analogy"].strip(),
                "simpler_question": parsed["simpler_question"].strip(),
            }

            log_doc = {
                "session_id": request.session_id,
                "node_id": request.node_id,
                "node_title": request.node_title,
                "misconception_name": payload["misconception_name"],
                "what_went_wrong": payload["what_went_wrong"],
                "correction": payload["correction"],
                "analogy": payload["analogy"],
                "confidence_at_time": request.confidence,
                "resolved": False,
                "detected_at": _now_utc(),
                "resolved_at": None,
            }
            result = await get_collection("misconception_log").insert_one(log_doc)
            payload["misconception_id"] = str(result.inserted_id)
            await cache_set(cache_key, payload, 43200)
            return ok_response(payload)
        except Exception as e:
            logger.error("Explain fallback for %s: %s", request.node_id, e, exc_info=True)
            fallback_source = misconceptions[0] if misconceptions else {
                "name": "Core Concept Confusion",
                "explanation": "The answer shows a mismatch between confidence and conceptual grounding.",
                "micro_lesson": "Rebuild from first principles with one simpler step.",
            }
            fallback = {
                "misconception_name": str(fallback_source.get("name", "Core Concept Confusion")),
                "what_went_wrong": str(fallback_source.get("explanation", "Incorrect reasoning path detected.")),
                "correction": "Focus on the core definition first, then apply it to this specific scenario.",
                "analogy": str(fallback_source.get("micro_lesson", "Use a smaller, concrete example first.")),
                "simpler_question": node["fallback"]["question"],
            }
            return ok_response(fallback)
    except Exception as e:
        logger.error("Explain route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/explain/resolve", response_model=APIResponse)
async def explain_resolve(request: ExplainResolveRequest) -> dict[str, Any]:
    """Mark misconception as resolved and increment user correction counter."""
    try:
        misconceptions = get_collection("misconception_log")
        users = get_collection("users")
        try:
            misconception_oid = ObjectId(request.misconception_id)
        except Exception:
            return err_response("Invalid misconception_id.")

        result = await misconceptions.update_one(
            {"_id": misconception_oid, "session_id": request.session_id},
            {"$set": {"resolved": True, "resolved_at": _now_utc()}},
        )
        if result.matched_count == 0:
            return err_response("Misconception record not found.")

        if result.modified_count > 0:
            await users.update_one(
                {"session_id": request.session_id},
                {"$inc": {"misconceptions_fixed": 1}, "$set": {"updated_at": _now_utc()}},
            )

        return ok_response({"resolved": True})
    except Exception as e:
        logger.error("Explain resolve failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.get("/api/resources/{node_id}", response_model=APIResponse)
async def resources(node_id: str, session_id: str | None = None) -> dict[str, Any]:
    """Fetch or return cached YouTube resources for a knowledge node."""
    try:
        node: dict[str, Any] | None = None
        if session_id:
            user_graph = await _get_user_graph(session_id)
            node = user_graph.get(node_id)

        if node is None:
            try:
                node = get_node(node_id)
            except KeyError:
                node = None

        if node is None:
            fallback_title = node_id.replace("_", " ").replace("-", " ").strip().title()
            node = {
                "id": node_id,
                "title": fallback_title or "Learning Topic",
            }

        cache_collection = get_collection("youtube_cache")
        now = _now_utc()
        cached = await cache_collection.find_one({"node_id": node_id, "expires_at": {"$gt": now}})
        if cached is not None:
            return ok_response({"resources": cached.get("resources", []), "cached": True})

        fetched = await fetch_youtube_resources(
            concept_title=node["title"],
            node_id=node_id,
            openai_client=client,
            timestamp_prompt_template=TIMESTAMP_USER_TEMPLATE,
        )
        await cache_collection.update_one(
            {"node_id": node_id},
            {
                "$set": {
                    "node_id": node_id,
                    "resources": fetched,
                    "cached_at": now,
                    "expires_at": now + timedelta(days=7),
                }
            },
            upsert=True,
        )
        return ok_response({"resources": fetched, "cached": False})
    except Exception as e:
        logger.error("Resources route failed for %s: %s", node_id, e, exc_info=True)
        return err_response(str(e))


@app.get("/api/user/{session_id}", response_model=APIResponse)
async def user(session_id: str) -> dict[str, Any]:
    """Load complete user state including unresolved misconceptions and FSRS states."""
    try:
        state = await _load_user_state(session_id)
        if state is None:
            return err_response("Session not found.")
        return ok_response(state)
    except Exception as e:
        logger.error("User route failed for %s: %s", session_id, e, exc_info=True)
        return err_response(str(e))


@app.post("/api/grill/voice-analyze", response_model=APIResponse)
async def grill_voice_analyze(request: VoiceAnalyzeRequest) -> dict:
    """Analyze voice transcript for confidence/stutter signals and return coach response."""
    try:
        transcript: str = request.transcript.strip()
        node_title: str = request.node_title.strip()
        question: str = request.question.strip()
        stutter_detected: bool = request.stutter_detected
        silence_ratio: float = request.silence_ratio
        word_count: int = request.word_count

        if not transcript:
            return err_response("No transcript provided.")


        # Build confidence signal string for the model
        signals = []
        if stutter_detected:
            signals.append("The student stuttered or repeated words while answering.")
        if silence_ratio > 0.4:
            signals.append("There were long pauses during the student's answer (high silence ratio).")
        if word_count < 8:
            signals.append("The student gave a very short answer (possible uncertainty).")

        signal_text = " ".join(signals) if signals else "The student answered fluently and confidently."

        system_prompt = """You are Guru, a voice-based 1v1 AI tutor who is supportive, direct, and encouraging.
You evaluate a student's spoken answer and provide instant coaching feedback.

Your tone rules:
- If the student stuttered or hesitated: start with "Hey, take a breath — you're doing fine." Then gently guide.
- If the student gave a short or uncertain answer: encourage them to elaborate, gently probe.
- If the student answered well and confidently: say "Perfect! You're on the right track." and reinforce.
- NEVER be sarcastic. NEVER say "good try". Be a real coach.
- Keep your response to 2-3 sentences MAX. It must be spoken aloud.
- End with PASSED, RETRY, or FAILED on a new line based on the answer quality."""

        user_prompt = f"""Topic: {node_title}
Question: {question}
Student's answer: {transcript}
Voice signals: {signal_text}

Evaluate the answer and respond as Guru (2-3 sentences, then PASSED/RETRY/FAILED)."""

        try:
            completion = await asyncio.wait_for(
                client.chat.completions.create(
                    model="gpt-4o-mini",
                    temperature=0.4,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                ),
                timeout=8.0,
            )
            raw = (completion.choices[0].message.content or "").strip()
            guru_reply, verdict = _parse_guru_output(raw)
        except Exception as e:
            logger.error("Voice analyze LLM error: %s", e, exc_info=True)
            if stutter_detected:
                guru_reply = "Hey, take a breath — you're doing fine. Try again, I'm here with you."
            else:
                guru_reply = "Good effort. Try to be more specific about the core concept here."
            verdict = "RETRY"

        return ok_response({
            "guru_reply": guru_reply,
            "verdict": verdict,
            "passed": verdict == "PASSED",
            "retry": verdict == "RETRY",
            "failed": verdict == "FAILED",
            "stutter_detected": stutter_detected,
            "empathy_mode": stutter_detected or silence_ratio > 0.4,
        })
    except Exception as e:
        logger.error("Voice analyze route failed: %s", e, exc_info=True)
        return err_response(str(e))

@app.post("/api/mentor", response_model=APIResponse)
async def mentor(request: MentorRequest) -> dict[str, Any]:
    """Run mentor RAG chat query through Haystack Cloud pipeline."""
    try:
        if not haystack_client.configured:
            return err_response("Mentor is not configured. Set Haystack environment variables first.")

        history: list[dict[str, Any]] = []
        user_doc = None
        if request.session_id:
            user_doc = await get_collection("users").find_one({"session_id": request.session_id})
            if user_doc:
                history.append(
                    {
                        "role": "system",
                        "content": f"Student domain: {user_doc.get('profile', {}).get('domain', 'Unknown')}",
                    }
                )

        result = await haystack_client.chat(request.question, history=history)
        if isinstance(result, dict) and result.get("error"):
            domain = None
            if isinstance(user_doc, dict):
                domain = user_doc.get("profile", {}).get("domain")
            try:
                fallback = await _mentor_general_fallback(request.question, domain)
                if fallback:
                    return ok_response({"answer": fallback, "documents": []})
            except Exception as fallback_error:
                logger.warning("Mentor fallback failed after Haystack error: %s", fallback_error)
            return err_response(str(result["error"]))

        if isinstance(result, dict):
            answer = str(result.get("answer") or "").strip()
            if _is_non_answer_reply(answer):
                domain = None
                if isinstance(user_doc, dict):
                    domain = user_doc.get("profile", {}).get("domain")
                try:
                    fallback = await _mentor_general_fallback(request.question, domain)
                    if fallback:
                        return ok_response({"answer": fallback, "documents": []})
                except Exception as fallback_error:
                    logger.warning("Mentor fallback failed: %s", fallback_error)

        return ok_response(result)
    except Exception as e:
        logger.error("Mentor route failed: %s", e, exc_info=True)
        return err_response(str(e))


@app.post("/api/mentor/upload", response_model=APIResponse)
async def mentor_upload(file: UploadFile = File(...)) -> dict[str, Any]:
    """Upload a PDF note file to Haystack workspace for indexing."""
    try:
        if not haystack_client.configured:
            return err_response("Mentor is not configured. Set Haystack environment variables first.")

        content = await file.read()
        filename = file.filename or "notes.pdf"
        result = await haystack_client.index_pdf(content, filename)
        if isinstance(result, dict) and result.get("error"):
            return err_response(str(result["error"]))
        return ok_response(result)
    except Exception as e:
        logger.error("Mentor upload route failed: %s", e, exc_info=True)
        return err_response(str(e))
