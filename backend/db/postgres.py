"""
PostgreSQL connection pool and table management using asyncpg.

Tables:
  assessment_events    - every confidence+answer event across all features
  calibration_history  - snapshot of calibration score over time
  grill_performance    - per-grill-session analytics summary

All tables created with CREATE TABLE IF NOT EXISTS on startup (idempotent).
"""

from __future__ import annotations

import logging
import os

import asyncpg

logger = logging.getLogger(__name__)

_pool: asyncpg.Pool | None = None


async def connect_postgres() -> None:
    """Create asyncpg connection pool and verify connection."""
    global _pool
    uri = os.getenv("POSTGRES_URI", "postgresql://postgres:password@localhost:5432/learniq")
    _pool = await asyncpg.create_pool(uri, min_size=2, max_size=10)
    async with _pool.acquire() as conn:
        await conn.fetchval("SELECT 1")
    logger.info("PostgreSQL connected successfully")


async def disconnect_postgres() -> None:
    """Close asyncpg pool on application shutdown."""
    global _pool
    if _pool is not None:
        await _pool.close()
        logger.info("PostgreSQL disconnected")
    _pool = None


def get_pool() -> asyncpg.Pool:
    """Return the active asyncpg pool. Raises RuntimeError if not initialized."""
    if _pool is None:
        raise RuntimeError("PostgreSQL not connected. Call connect_postgres() first.")
    return _pool


async def create_tables() -> None:
    """
    Create all required PostgreSQL tables and indexes.

    Safe to re-run because all statements use IF NOT EXISTS.
    """
    pool = get_pool()
    async with pool.acquire() as conn:
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS assessment_events (
                id BIGSERIAL PRIMARY KEY,
                session_id VARCHAR(36) NOT NULL,
                node_id VARCHAR(20) NOT NULL,
                node_title VARCHAR(100) NOT NULL,
                is_correct BOOLEAN NOT NULL,
                predicted_confidence INTEGER NOT NULL CHECK (predicted_confidence BETWEEN 1 AND 5),
                mastery_state VARCHAR(20) NOT NULL,
                actual_score INTEGER NOT NULL CHECK (actual_score BETWEEN 1 AND 5),
                calibration_delta FLOAT NOT NULL,
                created_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS calibration_history (
                id BIGSERIAL PRIMARY KEY,
                session_id VARCHAR(36) NOT NULL,
                calibration_score INTEGER NOT NULL,
                calibration_rank VARCHAR(20) NOT NULL,
                nodes_assessed INTEGER NOT NULL,
                recorded_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE TABLE IF NOT EXISTS grill_performance (
                id BIGSERIAL PRIMARY KEY,
                session_id VARCHAR(36) NOT NULL,
                node_id VARCHAR(20) NOT NULL,
                node_title VARCHAR(100) NOT NULL,
                grill_score INTEGER NOT NULL,
                streak_achieved INTEGER NOT NULL,
                misconception_detected BOOLEAN NOT NULL,
                rounds_taken INTEGER NOT NULL,
                final_verdict VARCHAR(10) NOT NULL,
                completed_at TIMESTAMPTZ DEFAULT NOW()
            );

            CREATE INDEX IF NOT EXISTS idx_ae_session ON assessment_events(session_id);
            CREATE INDEX IF NOT EXISTS idx_ae_node ON assessment_events(node_id);
            CREATE INDEX IF NOT EXISTS idx_ch_session ON calibration_history(session_id, recorded_at DESC);
            CREATE INDEX IF NOT EXISTS idx_gp_session ON grill_performance(session_id);
            """
        )
    logger.info("PostgreSQL tables and indexes created successfully")


async def insert_assessment_event(
    session_id: str,
    node_id: str,
    node_title: str,
    is_correct: bool,
    predicted_confidence: int,
    mastery_state: str,
    actual_score: int,
) -> None:
    """
    Insert one row into assessment_events.

    Args:
        session_id: User session UUID.
        node_id: Concept node identifier (for example, "ml_5").
        node_title: Human-readable concept name.
        is_correct: Whether the student answered correctly.
        predicted_confidence: Self-rated confidence 1-5 declared before answering.
        mastery_state: mastered/review_needed/misconception/beginner.
        actual_score: Numeric score mapped from mastery state.
    """
    calibration_delta = float(predicted_confidence - actual_score)
    pool = get_pool()
    await pool.execute(
        """
        INSERT INTO assessment_events
            (session_id, node_id, node_title, is_correct, predicted_confidence,
             mastery_state, actual_score, calibration_delta)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        """,
        session_id,
        node_id,
        node_title,
        is_correct,
        predicted_confidence,
        mastery_state,
        actual_score,
        calibration_delta,
    )


async def insert_calibration_history(
    session_id: str,
    calibration_score: int,
    calibration_rank: str,
    nodes_assessed: int,
) -> None:
    """
    Insert one row into calibration_history.

    Args:
        session_id: User session UUID.
        calibration_score: Overall metacognitive accuracy score.
        calibration_rank: Rank derived from calibration score.
        nodes_assessed: Number of nodes included in the score.
    """
    pool = get_pool()
    await pool.execute(
        """
        INSERT INTO calibration_history (session_id, calibration_score, calibration_rank, nodes_assessed)
        VALUES ($1, $2, $3, $4)
        """,
        session_id,
        calibration_score,
        calibration_rank,
        nodes_assessed,
    )


async def insert_grill_performance(
    session_id: str,
    node_id: str,
    node_title: str,
    grill_score: int,
    streak_achieved: int,
    misconception_detected: bool,
    rounds_taken: int,
    final_verdict: str,
) -> None:
    """
    Insert one row into grill_performance.

    Args:
        session_id: User session UUID.
        node_id: Concept node identifier.
        node_title: Human-readable concept name.
        grill_score: Final grill score.
        streak_achieved: Consecutive success streak in session.
        misconception_detected: Whether misconception was detected.
        rounds_taken: Number of rounds in grill.
        final_verdict: passed/failed/partial.
    """
    pool = get_pool()
    await pool.execute(
        """
        INSERT INTO grill_performance
            (session_id, node_id, node_title, grill_score, streak_achieved,
             misconception_detected, rounds_taken, final_verdict)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        """,
        session_id,
        node_id,
        node_title,
        grill_score,
        streak_achieved,
        misconception_detected,
        rounds_taken,
        final_verdict,
    )
