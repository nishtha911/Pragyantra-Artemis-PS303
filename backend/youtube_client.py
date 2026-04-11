"""YouTube retrieval utilities with chapter parsing and GPT timestamp estimation."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)


def parse_youtube_chapters(description: str) -> list[dict[str, str]]:
    """
    Parse YouTube chapter timestamps from video description.

    Pattern: lines starting with M:SS or H:MM:SS followed by topic text.

    Args:
        description: Full YouTube video description text.

    Returns:
        List of chapter dictionaries ({time, topic}), max 5 entries.
        Returns an empty list when no chapters are found.
    """
    pattern = r"(?:^|\n)(\d{1,2}:\d{2}(?::\d{2})?)\s+([^\n]{3,80})"
    matches = re.findall(pattern, description or "", re.MULTILINE)
    return [{"time": match[0], "topic": match[1].strip()} for match in matches[:5]]


def parse_iso_duration(duration: str) -> int:
    """
    Convert ISO 8601 duration string (for example, PT12M34S) into total seconds.

    Args:
        duration: ISO 8601 duration from YouTube contentDetails.duration.

    Returns:
        Duration in seconds. Returns 0 for invalid or unsupported formats.
    """
    if not duration or not duration.startswith("PT"):
        return 0

    match = re.match(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", duration)
    if not match:
        return 0

    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    seconds = int(match.group(3) or 0)
    return hours * 3600 + minutes * 60 + seconds


def _seconds_to_timestamp(seconds: int) -> str:
    """Convert seconds to M:SS format."""
    total = max(0, int(seconds))
    minutes, secs = divmod(total, 60)
    return f"{minutes}:{secs:02d}"


def _seconds_to_duration_str(seconds: int) -> str:
    """Convert seconds into H:MM:SS or M:SS display format."""
    total = max(0, int(seconds))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def _fallback_timestamps(duration_seconds: int) -> list[dict[str, str]]:
    """Build deterministic fallback timestamps for short and long videos."""
    duration = max(duration_seconds, 180)
    marks = [
        max(30, int(duration * 0.15)),
        max(60, int(duration * 0.45)),
        max(90, int(duration * 0.75)),
    ]
    return [
        {"time": _seconds_to_timestamp(marks[0]), "topic": "Core concept overview"},
        {"time": _seconds_to_timestamp(marks[1]), "topic": "Worked example and intuition"},
        {"time": _seconds_to_timestamp(marks[2]), "topic": "Common mistakes and takeaways"},
    ]


async def estimate_timestamps_with_gpt(
    video_title: str,
    description: str,
    duration_seconds: int,
    target_concept: str,
    openai_client: Any,
    prompt_template: str,
) -> list[dict[str, str]]:
    """
    Estimate 3 timestamps using GPT-4o when no chapters exist.

    Args:
        video_title: Video title.
        description: Video description.
        duration_seconds: Video duration in seconds.
        openai_client: AsyncOpenAI client instance.
        prompt_template: User prompt template with placeholders.

    Returns:
        Exactly three timestamp dicts on success; fallback 3-item list on errors.
    """
    fallback = _fallback_timestamps(duration_seconds)
    try:
        prompt = prompt_template.format(
            target_concept=target_concept,
            video_title=video_title,
            video_description=(description or "")[:2000],
            duration_seconds=max(0, duration_seconds),
        )

        completion = await asyncio.wait_for(
            openai_client.chat.completions.create(
                model="gpt-4o",
                temperature=0.2,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Return ONLY a valid JSON array with exactly 3 objects. "
                            "Each object must contain keys 'time' (M:SS) and 'topic' (string)."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
            ),
            timeout=6.0,
        )

        content = completion.choices[0].message.content if completion.choices else None
        if not content:
            return fallback

        parsed = json.loads(content)
        if not isinstance(parsed, list) or len(parsed) != 3:
            return fallback

        cleaned: list[dict[str, str]] = []
        for item in parsed:
            if not isinstance(item, dict):
                return fallback
            time_val = str(item.get("time", "")).strip()
            topic_val = str(item.get("topic", "")).strip()
            if not re.match(r"^\d{1,2}:\d{2}$", time_val) or not topic_val:
                return fallback
            cleaned.append({"time": time_val, "topic": topic_val[:120]})
        return cleaned
    except Exception as e:
        logger.warning("Timestamp estimation failed for '%s': %s", video_title, e)
        return fallback


async def fetch_youtube_resources(
    concept_title: str,
    node_id: str,
    openai_client: Any,
    timestamp_prompt_template: str,
) -> list[dict[str, Any]]:
    """
    Fetch YouTube resources for a concept and annotate each with timestamps.

    Flow:
      1. Search YouTube videos (3 results).
      2. Request video details (description and duration).
      3. Parse chapters; if absent, estimate timestamps with GPT-4o.
      4. Return up to 2 curated resources.

    Args:
        concept_title: Human-readable concept title for query.
        node_id: Knowledge graph node id.
        openai_client: AsyncOpenAI client for timestamp estimation.
        timestamp_prompt_template: Prompt template for GPT timestamp estimation.

    Returns:
        List of up to two resource dicts with:
            {title, channel, url, thumbnail, duration_str, timestamps}
        Returns [] on API failure.
    """
    del node_id  # Node id reserved for caller-side caching and traceability.

    api_key = os.getenv("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        logger.warning("YOUTUBE_API_KEY is missing; returning no resources")
        return []

    search_url = "https://www.googleapis.com/youtube/v3/search"
    details_url = "https://www.googleapis.com/youtube/v3/videos"
    query = f"{concept_title} machine learning tutorial"

    try:
        async with httpx.AsyncClient(timeout=12.0) as http:
            search_resp = await asyncio.wait_for(
                http.get(
                    search_url,
                    params={
                        "part": "snippet",
                        "q": query,
                        "type": "video",
                        "maxResults": 3,
                        "key": api_key,
                    },
                ),
                timeout=10.0,
            )
            if search_resp.status_code != 200:
                logger.warning("YouTube search failed (%s): %s", search_resp.status_code, search_resp.text)
                return []

            search_data = search_resp.json()
            search_items = search_data.get("items", [])
            if not isinstance(search_items, list) or not search_items:
                return []

            video_ids: list[str] = []
            for item in search_items:
                item_id = item.get("id", {})
                if isinstance(item_id, dict):
                    video_id = item_id.get("videoId")
                    if isinstance(video_id, str) and video_id:
                        video_ids.append(video_id)

            if not video_ids:
                return []

            details_resp = await asyncio.wait_for(
                http.get(
                    details_url,
                    params={
                        "part": "snippet,contentDetails",
                        "id": ",".join(video_ids),
                        "key": api_key,
                    },
                ),
                timeout=10.0,
            )
            if details_resp.status_code != 200:
                logger.warning("YouTube details failed (%s): %s", details_resp.status_code, details_resp.text)
                return []

            details_data = details_resp.json()
            detail_items = details_data.get("items", [])
            if not isinstance(detail_items, list):
                return []

            resources: list[dict[str, Any]] = []
            for video in detail_items:
                snippet = video.get("snippet", {})
                content_details = video.get("contentDetails", {})
                video_id = video.get("id")
                if not isinstance(snippet, dict) or not isinstance(content_details, dict) or not isinstance(video_id, str):
                    continue

                title = str(snippet.get("title", "")).strip()
                channel = str(snippet.get("channelTitle", "")).strip()
                description = str(snippet.get("description", "")).strip()
                thumbnails = snippet.get("thumbnails", {})
                thumbnail = ""
                if isinstance(thumbnails, dict):
                    high = thumbnails.get("high", {})
                    default = thumbnails.get("default", {})
                    if isinstance(high, dict) and isinstance(high.get("url"), str):
                        thumbnail = high["url"]
                    elif isinstance(default, dict) and isinstance(default.get("url"), str):
                        thumbnail = default["url"]

                duration_seconds = parse_iso_duration(str(content_details.get("duration", "")))
                chapter_timestamps = parse_youtube_chapters(description)
                if chapter_timestamps:
                    keywords = [k for k in re.split(r"[^a-z0-9]+", concept_title.lower()) if len(k) > 2]
                    matched = []
                    for chapter in chapter_timestamps:
                        topic_text = str(chapter.get("topic", "")).lower()
                        if any(key in topic_text for key in keywords):
                            matched.append(chapter)
                    timestamps = (matched[:3] if matched else chapter_timestamps[:3])
                else:
                    timestamps = await estimate_timestamps_with_gpt(
                        video_title=title,
                        description=description,
                        duration_seconds=duration_seconds,
                        target_concept=concept_title,
                        openai_client=openai_client,
                        prompt_template=timestamp_prompt_template,
                    )

                if title and channel:
                    resources.append(
                        {
                            "title": title,
                            "channel": channel,
                            "url": f"https://www.youtube.com/watch?v={video_id}",
                            "thumbnail": thumbnail,
                            "duration_str": _seconds_to_duration_str(duration_seconds),
                            "timestamps": timestamps,
                        }
                    )

                if len(resources) >= 2:
                    break

            return resources
    except Exception as e:
        logger.error("Failed to fetch YouTube resources for '%s': %s", concept_title, e, exc_info=True)
        return []

