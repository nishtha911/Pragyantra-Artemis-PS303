"""
Redis connection and helper methods using redis.asyncio client.

Key patterns:
  llm:question:{hash}     -> cached LLM question response    TTL: 86400s (24h)
  llm:explain:{hash}      -> cached misconception response   TTL: 43200s (12h)
  session:active:{id}     -> active session state JSON       TTL: 7200s (2h, rolling)
  rate:grill:{id}         -> grill request counter           TTL: 60s

Redis is a cache layer. If unavailable, callers must fall through to MongoDB or direct LLM call.
Never let a Redis failure crash a route.
"""

from __future__ import annotations

import json
import logging
import os
from typing import Any

import redis.asyncio as aioredis

logger = logging.getLogger(__name__)

_redis: aioredis.Redis | None = None


async def connect_redis() -> None:
    """Initialize redis.asyncio client and ping Redis to verify connection."""
    global _redis
    url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    _redis = aioredis.from_url(url, encoding="utf-8", decode_responses=True)
    await _redis.ping()
    logger.info("Redis connected successfully")


async def disconnect_redis() -> None:
    """Close Redis connection on application shutdown."""
    global _redis
    if _redis is not None:
        await _redis.close()
        logger.info("Redis disconnected")
    _redis = None


def get_redis() -> aioredis.Redis:
    """Return the active Redis client. Raises RuntimeError if not connected."""
    if _redis is None:
        raise RuntimeError("Redis not connected. Call connect_redis() first.")
    return _redis


async def cache_get(key: str) -> dict[str, Any] | None:
    """
    Get a JSON-encoded value from Redis cache.

    Args:
        key: Redis key string.

    Returns:
        Parsed dict if key exists and value is valid JSON, else None.
        Never raises; returns None on any error.
    """
    try:
        raw = await get_redis().get(key)
        if raw is None:
            return None
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
        logger.warning("Redis cache_get returned non-dict JSON for key %s", key)
        return None
    except Exception as e:
        logger.warning("Redis cache_get failed for key %s: %s", key, e)
        return None


async def cache_set(key: str, value: dict[str, Any], ttl_seconds: int) -> None:
    """
    Store a dict as JSON in Redis with a TTL.

    Args:
        key: Redis key string.
        value: Dict to serialize and store.
        ttl_seconds: Expiry time in seconds.

    Never raises; logs warning on failure.
    """
    try:
        await get_redis().setex(key, ttl_seconds, json.dumps(value))
    except Exception as e:
        logger.warning("Redis cache_set failed for key %s: %s", key, e)


async def session_set(session_id: str, data: dict[str, Any]) -> None:
    """Store active session state JSON in Redis with 2-hour rolling TTL."""
    await cache_set(f"session:active:{session_id}", data, 7200)


async def session_get(session_id: str) -> dict[str, Any] | None:
    """Retrieve active session state from Redis."""
    return await cache_get(f"session:active:{session_id}")


async def rate_limit_check(
    session_id: str,
    action: str,
    max_requests: int,
    window_seconds: int,
) -> bool:
    """
    Increment and check rate limit counter.

    Args:
        session_id: User session identifier.
        action: Action name (for example, "grill").
        max_requests: Maximum allowed in the window.
        window_seconds: Rolling window duration in seconds.

    Returns:
        True if within limit, False if exceeded. Returns True on Redis failure (fail open).
    """
    key = f"rate:{action}:{session_id}"
    try:
        redis_client = get_redis()
        current = await redis_client.incr(key)
        if current == 1:
            await redis_client.expire(key, window_seconds)
        return current <= max_requests
    except Exception as e:
        logger.warning("Rate limit check failed for key %s: %s. Allowing request.", key, e)
        return True
