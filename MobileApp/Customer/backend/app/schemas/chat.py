"""Chat schemas (rider v2): direct customer<->manager chat and the
manager's post into the 3-way order thread.

Responses are plain dicts built by app.services.chat_service (same
pattern as the /staff endpoints): thread_id, customer_id, manager_id,
created_at, messages[{id, thread_id, sender_role, from, body, text,
created_at}]. `text`/`from` alias `body`/`sender_role` so the existing
chat screens render direct-chat messages without a shape change.
"""
from pydantic import BaseModel, Field


class ChatMessageIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
