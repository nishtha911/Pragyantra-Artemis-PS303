"""
MongoDB connection and collection management using Motor async driver.

Provides:
- get_db(): returns Motor database instance
- get_collection(name): returns a collection
- create_indexes(): creates all required indexes on startup
"""

from __future__ import annotations

import logging
import os
from urllib.parse import urlparse

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

logger = logging.getLogger(__name__)

_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None


def _resolve_db_name(uri: str) -> str:
    """Extract database name from MongoDB URI with a safe fallback."""
    parsed = urlparse(uri)
    path = parsed.path.lstrip("/")
    if path:
        return path.split("?")[0]
    return "learniq"


async def connect_mongo() -> None:
    """Initialize Motor client and ping MongoDB to verify connection."""
    global _client, _db
    uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017/learniq")
    db_name = _resolve_db_name(uri)
    _client = AsyncIOMotorClient(uri)
    _db = _client[db_name]
    await _client.admin.command("ping")
    logger.info("MongoDB connected successfully")


async def disconnect_mongo() -> None:
    """Close Motor client on application shutdown."""
    global _client, _db
    if _client is not None:
        _client.close()
        logger.info("MongoDB disconnected")
    _client = None
    _db = None


def get_db() -> AsyncIOMotorDatabase:
    """Return the active Motor database. Raises RuntimeError if not connected."""
    if _db is None:
        raise RuntimeError("MongoDB not connected. Call connect_mongo() first.")
    return _db


def get_collection(name: str):
    """Return a Motor collection by name."""
    return get_db()[name]


async def create_indexes() -> None:
    """
    Create all required MongoDB indexes.

    Called once on startup. Safe to re-run (uses create_index which is idempotent).
    """
    db = get_db()

    # users: unique on session_id for fast lookups
    await db.users.create_index("session_id", unique=True)
    await db.users.create_index("created_at")

    # grill_sessions: compound for session+node lookups
    await db.grill_sessions.create_index([("session_id", 1), ("node_id", 1)])
    await db.grill_sessions.create_index("started_at")

    # misconception_log: session + resolution status for filtered queries
    await db.misconception_log.create_index([("session_id", 1), ("resolved", 1)])
    await db.misconception_log.create_index("detected_at")

    # fsrs_states: unique compound — one state per (session, node)
    await db.fsrs_states.create_index([("session_id", 1), ("node_id", 1)], unique=True)
    await db.fsrs_states.create_index("next_review_at")

    # dynamic_graphs: cached generated graphs with TTL cleanup
    await db.dynamic_graphs.create_index([("session_id", 1), ("domain", 1)], unique=True)
    await db.dynamic_graphs.create_index("expires_at", expireAfterSeconds=0)

    # youtube_cache: node_id for lookups, expires_at for cleanup queries
    await db.youtube_cache.create_index("node_id")
    await db.youtube_cache.create_index("expires_at")

    logger.info("MongoDB indexes created successfully")
