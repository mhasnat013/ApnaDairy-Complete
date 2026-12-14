"""/chat/manager — direct customer<->area-manager chat (rider v2).

Outside-delivery chat between a customer and one shop's area manager,
stored in chat_threads/chat_messages (SQL 16, staged — until it is
applied these endpoints answer 503 "Chat is not set up yet.").

NOTE: the /chat prefix is shared with the AI chatbot router
(POST /chat/ in chatbot.py); the sub-paths do not overlap, so both
routers coexist — same pattern as the two /rider routers.

The manager side is staff-keyed: GET /staff/chat,
GET/POST /staff/chat/{thread_id} (see staff.py). Chat DURING a
delivery is the 3-way order thread instead:
GET/POST /staff/orders/{order_id}/chat.
"""
from fastapi import APIRouter, Depends

from app.core.deps import get_current_customer
from app.schemas.chat import ChatMessageIn
from app.services import chat_service

router = APIRouter(prefix="/chat", tags=["manager-chat"])


@router.get("/threads")
def list_my_threads(customer_id: str = Depends(get_current_customer)):
    """The caller's manager-chat threads, newest first, with a
    last-message preview per thread."""
    return {"threads": chat_service.customer_list_threads(customer_id)}


@router.get("/manager/{manager_id}")
def get_manager_chat(
    manager_id: str, customer_id: str = Depends(get_current_customer)
):
    """Thread with one manager (empty, thread_id null, until the first
    message is posted)."""
    return chat_service.customer_get_manager_chat(customer_id, manager_id)


@router.post("/manager/{manager_id}")
def post_manager_chat(
    manager_id: str,
    payload: ChatMessageIn,
    customer_id: str = Depends(get_current_customer),
):
    """Send a message to a manager; creates the thread on first send.
    Returns the full thread."""
    return chat_service.customer_post_manager_chat(
        customer_id, manager_id, payload.text
    )
