"""Chat service (rider v2): 3-way order chat + customer<->manager chat.

Two threads, both on this backend only:

1. ORDER thread (during an active delivery): customer + rider + area
   manager share the existing customer_deliveries.messages JSON thread.
   The manager reads/posts through the staff endpoints
   (GET/POST /staff/orders/{order_id}/chat, X-Staff-Key) with
   sender_role "manager". Existing rules stand: on delivered the
   thread is purged, sends return 410 and reads return chat_closed.

2. DIRECT customer<->manager chat (outside delivery): chat_threads +
   chat_messages in the MOBILE project (staged SQL
   database/customer/16_manager_chat.sql — not applied yet). Customer:
   GET/POST /chat/manager/{manager_id} + GET /chat/threads. Manager
   (staff key): GET /staff/chat, GET/POST /staff/chat/{thread_id}.
   Until SQL 16 is applied the tables do not exist; every direct-chat
   call then fails honestly with 503 "Chat is not set up yet." —
   never a crash and never a raw database error in the detail.

manager_id is a WEB-project area_managers id (no cross-project FK is
possible). A customer opening a thread is checked against the web
project: a manager id that definitively does not exist is a 404, but a
web lookup failure never blocks chat (fail-open).
"""
import logging
from typing import Any, Optional

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client, get_web_client
from app.services import rider_service

logger = logging.getLogger(__name__)

_THREADS = "chat_threads"
_MESSAGES = "chat_messages"
_ORDERS = "customer_orders"

_NOT_SET_UP = "Chat is not set up yet."
_UNAVAILABLE = "Chat is unavailable right now. Please try again later."


# ------------------------------------------------------- message shaping

def _normalize_order_message(message: Any) -> Any:
    """Order-thread message with the aliases every chat screen reads:
    from + sender_role (older rows only carry `from`), text, at +
    created_at (older rows only carry `at`)."""
    if not isinstance(message, dict):
        return message
    out = dict(message)
    role = out.get("sender_role") or out.get("from")
    out["sender_role"] = role
    out["from"] = out.get("from") or role
    out["created_at"] = out.get("created_at") or out.get("at")
    return out


def _normalize_order_messages(messages: Any) -> list:
    if not isinstance(messages, list):
        return []
    return [_normalize_order_message(m) for m in messages]


def _message_out(row: dict) -> dict:
    """Direct-chat message: body is the stored column; text is the alias
    the existing chat screens render."""
    return {
        "id": str(row.get("id")) if row.get("id") is not None else None,
        "thread_id": str(row.get("thread_id")) if row.get("thread_id") else None,
        "sender_role": row.get("sender_role"),
        "from": row.get("sender_role"),
        "body": row.get("body"),
        "text": row.get("body"),
        "created_at": row.get("created_at"),
    }


def _thread_out(row: dict, messages: Optional[list] = None) -> dict:
    out = {
        "thread_id": str(row.get("id")) if row.get("id") is not None else None,
        "customer_id": str(row.get("customer_id")) if row.get("customer_id") else None,
        "manager_id": str(row.get("manager_id")) if row.get("manager_id") else None,
        "created_at": row.get("created_at"),
    }
    if messages is not None:
        out["messages"] = messages
    return out


# --------------------------------------------------------- 3-way order chat

def _order_or_404(order_id: str) -> dict:
    res = (
        get_mobile_client()
        .table(_ORDERS)
        .select("id,status")
        .eq("id", order_id)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=404, detail="Order not found.")
    return rows[0]


def _order_delivery_or_404(order_id: str) -> dict:
    order = _order_or_404(order_id)
    delivery = rider_service.get_latest_delivery_by_order(order_id)
    if delivery is None:
        raise HTTPException(
            status_code=404, detail="Delivery not found for this order."
        )
    delivery["_order_status"] = order.get("status")
    return delivery


def get_order_chat(order_id: str) -> dict:
    """Manager view of the order thread. Delivered OR cancelled ->
    purged thread: empty messages with chat_closed True (same rule as
    customer/rider). Any leftover messages are deleted on read."""
    delivery = _order_delivery_or_404(order_id)
    closed = rider_service.chat_closed(delivery) or str(
        delivery.get("_order_status")
    ) in rider_service.CHAT_CLOSED_STATUSES
    if closed and delivery.get("messages"):
        rider_service.purge_delivery_chat(str(delivery.get("id")))
    return {
        "order_id": str(order_id),
        "delivery_id": str(delivery.get("id")),
        "messages": []
        if closed
        else _normalize_order_messages(delivery.get("messages")),
        "chat_closed": closed,
        # Alias the web manager chat client reads.
        "closed": closed,
    }


def post_order_chat(order_id: str, text: str) -> dict:
    """Manager posts into the order thread. 410 once delivered/cancelled."""
    delivery = _order_delivery_or_404(order_id)
    if str(delivery.get("_order_status")) in rider_service.CHAT_CLOSED_STATUSES:
        rider_service.purge_delivery_chat(str(delivery.get("id")))
        raise HTTPException(
            status_code=410,
            detail="This chat is closed. The order is finished.",
        )
    try:
        messages = rider_service.append_manager_message(
            str(delivery.get("id")), text
        )
    except ValueError as exc:
        if str(exc) == "chat_closed":
            raise HTTPException(
                status_code=410,
                detail="This chat is closed. The order is finished.",
            ) from exc
        raise
    if messages is None:
        raise HTTPException(
            status_code=404, detail="Delivery not found for this order."
        )
    return {
        "order_id": str(order_id),
        "delivery_id": str(delivery.get("id")),
        "messages": _normalize_order_messages(messages),
        "chat_closed": False,
        "closed": False,
    }


# ------------------------------------------------- direct chat: DB guard

def _is_missing_table(exc: Exception) -> bool:
    text = str(exc).lower()
    if _THREADS not in text and _MESSAGES not in text:
        return False
    return any(
        marker in text
        for marker in (
            "does not exist",
            "could not find",
            "schema cache",
            "not found",
            "42p01",
            "pgrst205",
        )
    )


def _guarded(fn):
    """Run a direct-chat DB call; map failures to simple 503 details.

    Missing table (SQL 16 not applied yet) -> "Chat is not set up yet."
    Anything else -> a plain unavailable message. The raw database
    error is only logged, never returned to the caller.
    """
    try:
        return fn()
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - mapped to a simple detail
        if _is_missing_table(exc):
            logger.warning("direct chat tables missing (SQL 16 pending)")
            raise HTTPException(status_code=503, detail=_NOT_SET_UP) from exc
        logger.warning("direct chat failed: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from exc


def _require_manager(manager_id: str) -> None:
    """404 when the manager id definitively is not a web area manager.

    Fail-open: a web lookup error (env, network) never blocks chat —
    only a successful lookup with no row is a 404.
    """
    try:
        res = (
            get_web_client()
            .table("area_managers")
            .select("id")
            .eq("id", str(manager_id))
            .limit(1)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - fail-open, see docstring
        logger.warning("manager lookup failed: %s", type(exc).__name__)
        return
    if not (res.data or []):
        raise HTTPException(status_code=404, detail="Shop not found.")


def _find_thread(customer_id: str, manager_id: str) -> Optional[dict]:
    def _query():
        res = (
            get_mobile_client()
            .table(_THREADS)
            .select("*")
            .eq("customer_id", str(customer_id))
            .eq("manager_id", str(manager_id))
            .limit(1)
            .execute()
        )
        rows = res.data or []
        return rows[0] if rows else None

    return _guarded(_query)


def _get_or_create_thread(customer_id: str, manager_id: str) -> dict:
    existing = _find_thread(customer_id, manager_id)
    if existing is not None:
        return existing

    def _insert():
        res = (
            get_mobile_client()
            .table(_THREADS)
            .insert(
                {"customer_id": str(customer_id), "manager_id": str(manager_id)}
            )
            .execute()
        )
        rows = res.data or []
        return rows[0] if rows else None

    try:
        created = _guarded(_insert)
    except HTTPException:
        # Unique (customer_id, manager_id) race: another request created
        # the thread first — return that row instead of failing.
        existing = _find_thread(customer_id, manager_id)
        if existing is not None:
            return existing
        raise
    if created is None:
        existing = _find_thread(customer_id, manager_id)
        if existing is not None:
            return existing
        raise HTTPException(status_code=503, detail=_UNAVAILABLE)
    return created


def _thread_messages(thread_id: str) -> list:
    def _query():
        res = (
            get_mobile_client()
            .table(_MESSAGES)
            .select("*")
            .eq("thread_id", str(thread_id))
            .order("created_at", desc=False)
            .execute()
        )
        return [_message_out(r) for r in (res.data or [])]

    return _guarded(_query)


def _append_message(thread_id: str, sender_role: str, text: str) -> None:
    def _insert():
        get_mobile_client().table(_MESSAGES).insert(
            {
                "thread_id": str(thread_id),
                "sender_role": sender_role,
                "body": text,
            }
        ).execute()

    _guarded(_insert)


def _list_threads(
    customer_id: Optional[str] = None, manager_id: Optional[str] = None
) -> list:
    """Threads (newest first) with a last-message preview for list UIs."""

    def _query():
        query = get_mobile_client().table(_THREADS).select("*")
        if customer_id:
            query = query.eq("customer_id", str(customer_id))
        if manager_id:
            query = query.eq("manager_id", str(manager_id))
        res = query.order("created_at", desc=True).execute()
        return res.data or []

    rows = _guarded(_query)
    out = [_thread_out(r) for r in rows]
    if not out:
        return out

    def _previews():
        res = (
            get_mobile_client()
            .table(_MESSAGES)
            .select("*")
            .in_("thread_id", [t["thread_id"] for t in out])
            .order("created_at", desc=False)
            .execute()
        )
        return res.data or []

    last: dict[str, dict] = {}
    for row in _guarded(_previews):
        last[str(row.get("thread_id"))] = row  # ascending: last write wins
    for thread in out:
        preview = last.get(thread["thread_id"])
        thread["last_message"] = preview.get("body") if preview else None
        thread["last_message_at"] = preview.get("created_at") if preview else None
        thread["last_sender_role"] = (
            preview.get("sender_role") if preview else None
        )

    # The staff inbox needs a real display name, not just the opaque
    # customer UUID (the web client deliberately falls back to “Customer”).
    # Customer IDs in chat_threads are customer_profiles.id in the mobile
    # Supabase project, so resolve those names in one batched query.
    customer_ids = list(
        dict.fromkeys(
            str(thread["customer_id"])
            for thread in out
            if thread.get("customer_id")
        )
    )
    if customer_ids:
        def _customer_profiles():
            res = (
                get_mobile_client()
                .table("customer_profiles")
                .select("id,first_name,last_name,email,phone")
                .in_("id", customer_ids)
                .execute()
            )
            return res.data or []

        profiles = {
            str(row.get("id")): row for row in _guarded(_customer_profiles)
        }
        for thread in out:
            profile = profiles.get(str(thread.get("customer_id")))
            if not profile:
                continue
            full_name = " ".join(
                str(profile.get(part) or "").strip()
                for part in ("first_name", "last_name")
                if str(profile.get(part) or "").strip()
            )
            thread["customer_name"] = full_name or profile.get("email")
            thread["customer_phone"] = profile.get("phone")

    # A thread may be old while its latest message is new. Sort the inbox
    # by conversation activity so the newest customer message rises to top.
    out.sort(
        key=lambda thread: (
            thread.get("last_message_at") or thread.get("created_at") or ""
        ),
        reverse=True,
    )
    return out


# --------------------------------------------------- direct chat: customer

def customer_list_threads(customer_id: str) -> list:
    return _list_threads(customer_id=customer_id)



def _require_order_with_manager(customer_id: str, manager_id: str) -> None:
    """Chat unlocks only after the customer places an order with this
    manager's shop (Hasnat 2026-12-16: no chat before ordering)."""
    try:
        res = (
            get_mobile_client().table(_ORDERS).select("id,status")
            .eq("customer_id", str(customer_id))
            .eq("area_manager_id", str(manager_id))
            .limit(20).execute()
        )
        rows = [r for r in (res.data or [])
                if str(r.get("status") or "").lower() not in ("cancelled", "canceled", "rejected")]
    except Exception as exc:  # noqa: BLE001
        logger.warning("manager chat order gate failed: %s", exc)
        raise HTTPException(status_code=503, detail=_UNAVAILABLE) from exc
    if not rows:
        raise HTTPException(
            status_code=403,
            detail="Place an order first to chat with this manager.",
        )

def customer_get_manager_chat(customer_id: str, manager_id: str) -> dict:
    """The caller's thread with one manager. No thread yet -> an empty
    thread shape with thread_id None (GET never creates a thread;
    the first POST does)."""
    _require_manager(manager_id)
    _require_order_with_manager(customer_id, manager_id)
    thread = _find_thread(customer_id, manager_id)
    if thread is None:
        return {
            "thread_id": None,
            "customer_id": str(customer_id),
            "manager_id": str(manager_id),
            "created_at": None,
            "messages": [],
        }
    return _thread_out(thread, messages=_thread_messages(str(thread.get("id"))))


def customer_post_manager_chat(customer_id: str, manager_id: str, text: str) -> dict:
    _require_manager(manager_id)
    _require_order_with_manager(customer_id, manager_id)
    thread = _get_or_create_thread(customer_id, manager_id)
    _append_message(str(thread.get("id")), "customer", text)
    return _thread_out(thread, messages=_thread_messages(str(thread.get("id"))))


# ------------------------------------------------------ direct chat: staff

def staff_list_threads(manager_id: Optional[str] = None) -> list:
    return _list_threads(manager_id=manager_id)


def _thread_or_404(thread_id: str) -> dict:
    def _query():
        res = (
            get_mobile_client()
            .table(_THREADS)
            .select("*")
            .eq("id", str(thread_id))
            .limit(1)
            .execute()
        )
        rows = res.data or []
        return rows[0] if rows else None

    thread = _guarded(_query)
    if thread is None:
        raise HTTPException(status_code=404, detail="Chat not found.")
    return thread


def staff_get_thread(thread_id: str) -> dict:
    thread = _thread_or_404(thread_id)
    return _thread_out(thread, messages=_thread_messages(str(thread.get("id"))))


def staff_post_thread(thread_id: str, text: str) -> dict:
    thread = _thread_or_404(thread_id)
    _append_message(str(thread.get("id")), "manager", text)
    return _thread_out(thread, messages=_thread_messages(str(thread.get("id"))))
