"""Haystack Cloud REST client for file upload, chat querying, and file listing."""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from typing import Any

import httpx

logger = logging.getLogger(__name__)


class HaystackClient:
    """HTTP client wrapper for Haystack Cloud workspace and pipeline endpoints."""

    def __init__(self) -> None:
        """Initialize API base settings and request timeout."""
        self.base_url = "https://api.cloud.deepset.ai"
        self.timeout = httpx.Timeout(120.0)

    @property
    def api_key(self) -> str:
        """Return the Haystack API key from environment."""
        return os.getenv("HAYSTACK_API_KEY", "").strip()

    @property
    def workspace(self) -> str:
        """Return workspace name from environment or default."""
        return os.getenv("HAYSTACK_WORKSPACE", "default").strip()

    @property
    def pipeline_name(self) -> str:
        """Return pipeline name from environment or default."""
        return os.getenv("HAYSTACK_PIPELINE_NAME", "artimes-rag").strip()

    @property
    def configured(self) -> bool:
        """Return True when required Haystack environment variables are present."""
        return bool(self.api_key and self.workspace)

    def _headers(self) -> dict[str, str]:
        """Build authenticated JSON headers for Haystack requests."""
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json",
        }

    def _error_payload(self, status_code: int, fallback: str) -> dict[str, Any]:
        """Map Haystack HTTP status codes into normalized error payloads."""
        if status_code == 591:
            return {"error": "Pipeline warming up", "retryable": True, "status_code": 591}
        if status_code == 413:
            return {"error": "File too large 200MB", "retryable": False, "status_code": 413}
        if status_code == 429:
            return {"error": "Rate limit exceeded", "retryable": True, "status_code": 429}
        if status_code == 401:
            return {
                "error": "Haystack auth failed. Check HAYSTACK_API_KEY permissions.",
                "retryable": False,
                "status_code": 401,
            }
        if status_code == 403:
            return {
                "error": (
                    "Haystack upload forbidden. Your API key likely has read-only access. "
                    "Create/use a key with file write permissions for this workspace."
                ),
                "retryable": False,
                "status_code": 403,
            }
        if status_code == 404:
            return {
                "error": (
                    "Haystack resource not found. Verify HAYSTACK_WORKSPACE and "
                    "HAYSTACK_PIPELINE_NAME exist in deepset Cloud."
                ),
                "retryable": False,
                "status_code": 404,
            }
        return {"error": fallback, "retryable": False, "status_code": status_code}

    def _response_error_message(self, response: httpx.Response, fallback: str) -> str:
        """Extract a useful error message from non-200 Haystack responses."""
        detail = ""
        try:
            payload = response.json()
            if isinstance(payload, dict):
                for key in ("error", "message", "detail", "title"):
                    value = payload.get(key)
                    if isinstance(value, str) and value.strip():
                        detail = value.strip()
                        break
                if not detail:
                    errors = payload.get("errors")
                    if isinstance(errors, list) and errors:
                        first = errors[0]
                        if isinstance(first, str) and first.strip():
                            detail = first.strip()
                        if isinstance(first, dict):
                            value = first.get("message") or first.get("detail")
                            if isinstance(value, str) and value.strip():
                                detail = value.strip()
        except Exception:
            detail = ""

        if not detail:
            raw = response.text.strip()
            if raw:
                detail = raw[:280]

        return f"{fallback}: {detail}" if detail else fallback

    def _extract_file_id(self, payload: Any) -> str | None:
        """Extract a file identifier from common Haystack response shapes."""
        if isinstance(payload, dict):
            direct = payload.get("id") or payload.get("file_id")
            if isinstance(direct, str) and direct:
                return direct

            data = payload.get("data")
            if isinstance(data, dict):
                nested = data.get("id") or data.get("file_id")
                if isinstance(nested, str) and nested:
                    return nested
            if isinstance(data, list):
                for item in data:
                    found = self._extract_file_id(item)
                    if found:
                        return found
        return None

    async def _list_files_with_metadata(self) -> list[dict[str, Any]]:
        """Return full file metadata list from Haystack, or empty list on failure."""
        if not self.configured:
            return []

        url = f"{self.base_url}/api/v1/workspaces/{self.workspace}/files"
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await asyncio.wait_for(
                    client.get(url, headers=self._headers()),
                    timeout=120.0,
                )

            if response.status_code != 200:
                message = self._response_error_message(response, "Failed to list files")
                error = self._error_payload(response.status_code, message)
                logger.warning(
                    "Haystack list_files failed: %s (status=%s)",
                    error["error"],
                    response.status_code,
                )
                return []

            payload = response.json()
            if isinstance(payload, list):
                return [item for item in payload if isinstance(item, dict)]
            if isinstance(payload, dict):
                data = payload.get("data")
                if isinstance(data, list):
                    return [item for item in data if isinstance(item, dict)]
                files = payload.get("files")
                if isinstance(files, list):
                    return [item for item in files if isinstance(item, dict)]
            return []
        except Exception as e:
            logger.error("Haystack list_files metadata request failed: %s", e, exc_info=True)
            return []

    async def index_pdf(self, file_bytes: bytes, filename: str) -> dict[str, Any]:
        """
        Upload a PDF file to Haystack files endpoint and return normalized file_id.

        Args:
            file_bytes: Raw file bytes.
            filename: Original file name to preserve in upload metadata.

        Returns:
            Dict containing file_id and status on success, or error metadata on failure.
        """
        if not self.configured:
            return {"error": "Haystack not configured. Set HAYSTACK_API_KEY and HAYSTACK_WORKSPACE."}
        if not file_bytes:
            return {"error": "Cannot upload empty file."}
        if not filename.strip():
            return {"error": "Filename is required."}

        url = f"{self.base_url}/api/v1/workspaces/{self.workspace}/files"
        files = {"file": (filename, file_bytes, "application/pdf")}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await asyncio.wait_for(
                    client.post(url, headers=self._headers(), files=files),
                    timeout=120.0,
                )

            if response.status_code == 201:
                payload = response.json()
                file_id = self._extract_file_id(payload)
                if not file_id:
                    logger.warning("Haystack upload succeeded but file id was missing in response")
                    return {"error": "Upload succeeded but file_id was not returned."}
                return {"file_id": file_id, "status": "uploaded"}

            if response.status_code == 409:
                existing_files = await self._list_files_with_metadata()
                target_name = filename.strip().lower()
                for item in existing_files:
                    name = item.get("name") or item.get("filename") or item.get("file_name")
                    if isinstance(name, str) and name.strip().lower() == target_name:
                        file_id = self._extract_file_id(item)
                        if file_id:
                            return {"file_id": file_id, "status": "existing"}
                logger.warning("Duplicate upload detected but existing file id could not be resolved for '%s'", filename)
                return {"error": "Duplicate file detected but existing file_id could not be resolved.", "status_code": 409}

            message = self._response_error_message(response, "Failed to upload file")
            error = self._error_payload(response.status_code, message)
            logger.warning("Haystack upload failed for '%s': %s", filename, error)
            return error
        except Exception as e:
            logger.error("Haystack index_pdf failed for '%s': %s", filename, e, exc_info=True)
            return {"error": f"Failed to upload file: {e}"}

    async def chat(
        self,
        question: str,
        history: list[dict[str, str]] | None = None,
    ) -> dict[str, Any]:
        """
        Send a chat query to the Haystack pipeline and normalize the response.

        Args:
            question: User question text.
            history: Optional prior chat messages with role/content keys.

        Returns:
            Dict with keys:
              - answer: str
              - documents: list
            Or a normalized error payload with empty answer/documents.
        """
        if not self.configured:
            return {"answer": "", "documents": [], "error": "Haystack not configured."}
        if not self.pipeline_name:
            return {"answer": "", "documents": [], "error": "HAYSTACK_PIPELINE_NAME is missing."}
        if not question.strip():
            return {"answer": "", "documents": [], "error": "Question cannot be empty."}

        url = f"{self.base_url}/api/v1/workspaces/{self.workspace}/pipelines/{self.pipeline_name}/chat"

        messages: list[dict[str, str]] = []
        if history:
            for item in history:
                role = item.get("role")
                content = item.get("content")
                if isinstance(role, str) and isinstance(content, str) and role and content:
                    messages.append({"role": role, "content": content})
        messages.append({"content": question, "role": "user"})
        payload = {
            "messages": messages,
            # Newer Haystack Cloud chat schema requires these fields.
            "queries": [question],
            "search_session_id": str(uuid.uuid4()),
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response: httpx.Response | None = None
                for attempt in range(3):
                    response = await asyncio.wait_for(
                        client.post(url, headers=self._headers(), json=payload),
                        timeout=120.0,
                    )
                    # 591 means pipeline is spinning up; retry with short backoff.
                    if response.status_code != 591:
                        break
                    if attempt < 2:
                        await asyncio.sleep(1.0 + attempt)

                if response is None:
                    return {"answer": "", "documents": [], "error": "Haystack chat request failed"}

            if response.status_code != 200:
                message = self._response_error_message(response, "Haystack chat request failed")
                error = self._error_payload(response.status_code, message)
                logger.warning("Haystack chat failed (status=%s): %s", response.status_code, error["error"])
                return {"answer": "", "documents": [], **error}

            raw = response.json()
            answer = ""
            documents: list[Any] = []

            if isinstance(raw, dict):
                if isinstance(raw.get("answer"), str):
                    answer = raw["answer"]
                elif isinstance(raw.get("reply"), str):
                    answer = raw["reply"]
                elif isinstance(raw.get("content"), str):
                    answer = raw["content"]
                elif isinstance(raw.get("message"), dict):
                    message = raw["message"]
                    if isinstance(message.get("content"), str):
                        answer = message["content"]
                elif isinstance(raw.get("messages"), list):
                    for msg in reversed(raw["messages"]):
                        if isinstance(msg, dict) and msg.get("role") in {"assistant", "system"}:
                            content = msg.get("content")
                            if isinstance(content, str):
                                answer = content
                                break

                # Haystack Cloud chat commonly returns text in results[].answers[].answer.
                if not answer and isinstance(raw.get("results"), list) and raw["results"]:
                    first_result = raw["results"][0]
                    if isinstance(first_result, dict):
                        answers = first_result.get("answers")
                        if isinstance(answers, list) and answers:
                            first_answer = answers[0]
                            if isinstance(first_answer, dict):
                                maybe_answer = first_answer.get("answer")
                                if isinstance(maybe_answer, str):
                                    answer = maybe_answer

                        if not documents:
                            result_docs = first_result.get("documents")
                            if isinstance(result_docs, list):
                                documents = result_docs

                for key in ("documents", "docs", "retrieved_documents", "sources"):
                    val = raw.get(key)
                    if isinstance(val, list):
                        documents = val
                        break

                # Additional fallback for some pipeline responses.
                if not answer and isinstance(raw.get("extra_outputs"), dict):
                    extra = raw["extra_outputs"]
                    msgs = extra.get("messages") if isinstance(extra, dict) else None
                    if isinstance(msgs, list):
                        for msg in reversed(msgs):
                            if not isinstance(msg, dict):
                                continue
                            if msg.get("_role") != "assistant":
                                continue
                            content_items = msg.get("_content")
                            if isinstance(content_items, list) and content_items:
                                first_item = content_items[0]
                                if isinstance(first_item, dict):
                                    text = first_item.get("text")
                                    if isinstance(text, str) and text.strip():
                                        answer = text.strip()
                                        break

            return {"answer": answer, "documents": documents}
        except Exception as e:
            logger.error("Haystack chat failed: %s", e, exc_info=True)
            return {"answer": "", "documents": [], "error": f"Haystack chat failed: {e}"}

    async def list_files(self) -> list[str]:
        """
        List uploaded filenames in the configured Haystack workspace.

        Returns:
            A list of file names. Returns [] on any error.
        """
        records = await self._list_files_with_metadata()
        filenames: list[str] = []
        for item in records:
            name = item.get("name") or item.get("filename") or item.get("file_name")
            if isinstance(name, str) and name.strip():
                filenames.append(name.strip())
        return filenames


haystack_client = HaystackClient()

