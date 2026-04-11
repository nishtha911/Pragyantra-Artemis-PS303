"""Pure adaptive learning math for mastery, calibration, and FSRS updates."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any


def calculate_mastery(is_correct: bool, confidence: int) -> str:
    """
    Compute 4-state mastery from correctness x confidence.

    Args:
        is_correct: Whether the student answered correctly.
        confidence: Self-rated confidence from 1 to 5 declared before answering.

    Returns:
        One of: "mastered", "review_needed", "misconception", "beginner".
    """
    if confidence < 1 or confidence > 5:
        raise ValueError("confidence must be between 1 and 5")

    if is_correct and confidence >= 4:
        return "mastered"
    if is_correct and confidence <= 3:
        return "review_needed"
    if (not is_correct) and confidence >= 4:
        return "misconception"
    return "beginner"


def compute_graph_state(
    mastery_map: dict[str, str],
    knowledge_graph: dict[str, dict[str, Any]],
) -> dict[str, str]:
    """
    Derive visual node state for knowledge graph rendering.

    Args:
        mastery_map: Mapping from node_id to mastery state.
        knowledge_graph: Full graph dictionary keyed by node_id.

    Returns:
        Mapping of {node_id: "mastered"|"in_progress"|"locked"} for all nodes.
        mastered = concept finished
        in_progress = concept is available to learn now
        locked = prerequisites are not yet mastered
        Nodes with no prereqs default to in_progress if not yet mastered.
    """
    states: dict[str, str] = {}
    mastered = {node_id for node_id, state in mastery_map.items() if state == "mastered"}

    for node_id, node in knowledge_graph.items():
        if mastery_map.get(node_id) == "mastered":
            states[node_id] = "mastered"
            continue

        prereqs = node.get("prereqs", [])
        if not prereqs or all(prereq in mastered for prereq in prereqs):
            states[node_id] = "in_progress"
        else:
            states[node_id] = "locked"

    return states


def normalize_graph_state_map(graph_state: Any) -> dict[str, str]:
    """Normalize legacy graph state labels into the canonical frontend/backend shape."""
    aliases = {
        "amber": "in_progress",
        "gray": "locked",
        "green": "mastered",
        "in_progress": "in_progress",
        "locked": "locked",
        "mastered": "mastered",
    }
    if not isinstance(graph_state, dict):
        return {}

    normalized: dict[str, str] = {}
    for node_id, state in graph_state.items():
        normalized[str(node_id)] = aliases.get(str(state), "locked")
    return normalized


def compute_metacognition(
    mastery_map: dict[str, str],
    confidence_map: dict[str, int],
    knowledge_graph: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Compute confidence-vs-actual-performance gap per assessed node.

    Args:
        mastery_map: Mapping from node_id to mastery state.
        confidence_map: Mapping from node_id to declared confidence 1-5.
        knowledge_graph: Full graph dictionary keyed by node_id.

    Returns:
        List of dict entries:
            {
              "node_id": str,
              "node_title": str,
              "user_confidence": int,
              "actual_score": int,
              "gap": int,
              "verdict": "overconfident"|"underconfident"|"calibrated"
            }
    """
    score_map = {
        "mastered": 5,
        "review_needed": 3,
        "misconception": 1,
        "beginner": 2,
    }

    metacognition: list[dict[str, Any]] = []
    for node_id, mastery in mastery_map.items():
        if node_id not in confidence_map:
            continue
        if mastery not in score_map:
            continue

        confidence = confidence_map[node_id]
        actual_score = score_map[mastery]
        gap = int(confidence - actual_score)

        if gap > 1:
            verdict = "overconfident"
        elif gap < -1:
            verdict = "underconfident"
        else:
            verdict = "calibrated"

        node_title = knowledge_graph.get(node_id, {}).get("title", node_id)
        metacognition.append(
            {
                "node_id": node_id,
                "node_title": node_title,
                "user_confidence": confidence,
                "actual_score": actual_score,
                "gap": gap,
                "verdict": verdict,
            }
        )

    return metacognition


def compute_calibration_score(metacognition_list: list[dict[str, Any]]) -> int:
    """
    Return percentage of calibrated nodes on a 0-100 scale.

    Args:
        metacognition_list: Output list from compute_metacognition.

    Returns:
        Rounded integer percentage where verdict == "calibrated"; 0 if input is empty.
    """
    if not metacognition_list:
        return 0
    calibrated = sum(1 for item in metacognition_list if item.get("verdict") == "calibrated")
    return int(round((calibrated / len(metacognition_list)) * 100))


def get_calibration_rank(score: int) -> str:
    """
    Convert calibration score into a rank label.

    Args:
        score: Calibration score from 0 to 100.

    Returns:
        One of: "Sage", "Analyst", "Learner", "Guesser".
    """
    if score >= 80:
        return "Sage"
    if score >= 60:
        return "Analyst"
    if score >= 40:
        return "Learner"
    return "Guesser"


def update_fsrs(stability: float, difficulty: float, grade: int) -> tuple[float, int]:
    """
    Update FSRS-4 memory state after a review.

    Args:
        stability: Current memory stability value.
        difficulty: Difficulty estimate (lower means easier).
        grade: 1=again(FAILED), 2=hard, 3=good(PASSED with hints), 4=easy(PASSED first try).

    Returns:
        Tuple (new_stability, interval_days) where interval_days is max(1, round(new_stability)).
    """
    if grade < 1 or grade > 4:
        raise ValueError("grade must be between 1 and 4")

    safe_stability = max(1.0, stability)
    safe_difficulty = max(0.0, min(5.0, difficulty))

    if grade >= 3:
        new_stability = safe_stability * (1 + 0.1 * (5 - safe_difficulty) * grade)
    else:
        new_stability = max(1.0, safe_stability * 0.5)

    interval_days = max(1, round(new_stability))
    return float(round(new_stability, 3)), int(interval_days)


def calculate_retention(stability: float, days_elapsed: float) -> float:
    """
    Estimate retention percentage using exponential decay.

    Args:
        stability: Memory stability parameter.
        days_elapsed: Days since the last review.

    Returns:
        Retention percentage in [0.0, 100.0].
    """
    safe_stability = max(stability, 0.001)
    safe_days = max(days_elapsed, 0.0)
    retention = math.exp(-safe_days / safe_stability) * 100
    bounded = max(0.0, min(100.0, retention))
    return round(bounded, 1)


def compute_memory_shield(stability: float, last_reviewed_at_iso: str) -> float:
    """
    Compute current retention percentage from FSRS stability and last review timestamp.

    Args:
        stability: Memory stability value used by FSRS.
        last_reviewed_at_iso: ISO datetime string for the last review timestamp.

    Returns:
        Retention percentage in [0.0, 100.0].
    """
    normalized_iso = last_reviewed_at_iso.replace("Z", "+00:00")
    last_reviewed_at = datetime.fromisoformat(normalized_iso)
    if last_reviewed_at.tzinfo is None:
        last_reviewed_at = last_reviewed_at.replace(tzinfo=timezone.utc)

    now_utc = datetime.now(timezone.utc)
    delta_days = (now_utc - last_reviewed_at.astimezone(timezone.utc)).total_seconds() / 86400
    return calculate_retention(stability=stability, days_elapsed=delta_days)
