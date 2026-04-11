"""Pydantic models and response envelopes for LearnIQ API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class LearnIQModel(BaseModel):
    """Base model with shared Pydantic configuration."""

    model_config = ConfigDict(arbitrary_types_allowed=True)


class DiagnosticAnswer(LearnIQModel):
    """One diagnostic answer with confidence declared before answering."""

    node_id: str
    is_correct: bool
    confidence: int = Field(ge=1, le=5)


class AssessRequest(LearnIQModel):
    """Batch diagnostic assessment payload."""

    session_id: str
    answers: list[DiagnosticAnswer]


class QuestionRequest(LearnIQModel):
    """Question generation payload for a node and Bloom level."""

    node_id: str
    bloom_level: int = Field(ge=1, le=6)
    student_interest: str
    session_id: str
    round_num: int | None = Field(default=None, ge=1, le=3)
    question_mode: str | None = None


class GrillStartRequest(LearnIQModel):
    """Initialize a grill session for a node."""

    session_id: str
    node_id: str


class GrillRequest(LearnIQModel):
    """Submit one grill answer for Guru evaluation."""

    session_id: str
    node_id: str
    node_title: str
    user_answer: str
    confidence: int = Field(ge=1, le=5)
    round_num: int = Field(ge=1, le=3)
    previous_context: str
    question: str | None = None
    options: list[str] | None = None
    correct_answer: str | None = None


class GrillCompleteRequest(LearnIQModel):
    """Finalize a grill session and persist analytics."""

    session_id: str
    node_id: str
    grill_session_id: str
    grill_score: int
    streak_achieved: int
    misconception_detected: bool
    rounds_taken: int
    final_verdict: str


class ExplainRequest(LearnIQModel):
    """Request misconception diagnosis for a wrong answer."""

    session_id: str
    node_id: str
    node_title: str
    student_answer: str
    correct_answer: str
    confidence: int = Field(ge=1, le=5)


class ExplainResolveRequest(LearnIQModel):
    """Mark a misconception entry as resolved."""

    session_id: str
    misconception_id: str


class MentorRequest(LearnIQModel):
    """RAG mentor query payload."""

    session_id: str
    question: str


class TextSpeakRequest(LearnIQModel):
    """TTS payload for Guru voice playback."""

    text: str
    session_id: str


class InitSessionRequest(LearnIQModel):
    """Session initialization payload with student profile."""

    profile: dict[str, Any]


class GraphGenerateRequest(LearnIQModel):
    """Dynamic graph generation payload."""

    session_id: str
    domain: str
    profile: dict[str, Any]
    resource_context_id: str | None = None
    resource_text: str | None = None


class GraphAdvanceRequest(LearnIQModel):
    """Generate and switch to an advanced continuation graph track."""

    session_id: str


class GraphSwitchRequest(LearnIQModel):
    """Switch active graph track for a session."""

    session_id: str
    track_id: str


class VoiceAnalyzeRequest(LearnIQModel):
    """Voice transcript confidence analysis payload."""

    transcript: str
    node_title: str = "the concept"
    question: str = ""
    stutter_detected: bool = False
    silence_ratio: float = 0.0
    word_count: int = 0
    session_id: str = ""


class APIResponse(LearnIQModel):
    """Standard API envelope for non-streaming responses."""

    ok: bool
    data: Any = None
    error: str | None = None


def ok_response(data: Any) -> dict[str, Any]:
    """Wrap successful response data in the standard envelope."""
    return {"ok": True, "data": data, "error": None}


def err_response(msg: str) -> dict[str, Any]:
    """Wrap error message in the standard envelope."""
    return {"ok": False, "data": None, "error": msg}

