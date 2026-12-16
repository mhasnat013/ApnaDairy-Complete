"""Expo push notifications: token store + send hook.

Tokens live in mobile.push_tokens (database/54_push_tokens.sql — run it
in the Supabase SQL editor; until then every function here fails open
and in-app notifications keep working).

Sending uses the Expo Push Service (https://exp.host/--/api/v2/push/send),
which relays to FCM (Android) / APNs (iOS). That relay only works once
the EAS project has FCM V1 credentials uploaded — see the note in
54_push_tokens.sql. No key is needed here: Expo tokens are the address,
and an optional EXPO_ACCESS_TOKEN env var enables Expo's enhanced
security when set.

Every public function is best-effort and never raises: a push failure
must never break an order, a ride, or a delivery.
"""

import logging
import os
from datetime import datetime, timezone
from typing import Optional

import httpx

from app.db.supabase_client import get_mobile_client

logger = logging.getLogger(__name__)

TABLE = "push_tokens"
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
_CHUNK = 100  # Expo accepts at most 100 messages per request.


def _valid_token(token: str) -> bool:
    return isinstance(token, str) and token.startswith(
        ("ExponentPushToken[", "ExpoPushToken[")
    )


def register_token(user_id: str, role: str, token: str, platform: str) -> dict:
    """Upsert one device token for a customer/rider profile id."""
    if not _valid_token(token):
        raise ValueError("Not an Expo push token.")
    row = {
        "user_id": user_id,
        "role": role if role in ("customer", "rider") else "customer",
        "token": token,
        "platform": platform if platform in ("android", "ios") else "android",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    res = (
        get_mobile_client()
        .table(TABLE)
        .upsert(row, on_conflict="token")
        .execute()
    )
    rows = list(res.data or [])
    return rows[0] if rows else row


def unregister_token(user_id: str, token: str) -> dict:
    """Remove one device token (logout / permission revoked)."""
    res = (
        get_mobile_client()
        .table(TABLE)
        .delete()
        .eq("user_id", user_id)
        .eq("token", token)
        .execute()
    )
    return {"deleted": bool(res.data)}


def _tokens_for(user_id: str) -> list[str]:
    res = (
        get_mobile_client()
        .table(TABLE)
        .select("token")
        .eq("user_id", user_id)
        .execute()
    )
    return [r["token"] for r in (res.data or []) if _valid_token(r.get("token", ""))]


def _prune(token: str) -> None:
    try:
        get_mobile_client().table(TABLE).delete().eq("token", token).execute()
    except Exception:  # noqa: BLE001 - pruning is housekeeping only
        pass


def send_push(
    tokens: list[str],
    title: str,
    body: str,
    kind: str = "general",
    data: Optional[dict] = None,
) -> int:
    """Send one notification to many Expo tokens. Returns accepted count."""
    tokens = [t for t in dict.fromkeys(tokens) if _valid_token(t)]
    if not tokens:
        return 0
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    access = os.environ.get("EXPO_ACCESS_TOKEN", "").strip()
    if access:
        headers["Authorization"] = f"Bearer {access}"
    sent = 0
    for i in range(0, len(tokens), _CHUNK):
        chunk = tokens[i : i + _CHUNK]
        messages = [
            {
                "to": t,
                "title": title,
                "body": body,
                "sound": "default",
                "channelId": "default",
                "priority": "high",
                "data": {"kind": kind, **(data or {})},
            }
            for t in chunk
        ]
        try:
            resp = httpx.post(EXPO_PUSH_URL, json=messages, headers=headers, timeout=10)
            tickets = (resp.json() or {}).get("data") or []
        except Exception as exc:  # noqa: BLE001 - push must never break callers
            logger.warning("expo push send failed: %s", exc)
            continue
        for token, ticket in zip(chunk, tickets):
            if ticket.get("status") == "ok":
                sent += 1
            elif (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                _prune(token)
            else:
                logger.warning("expo push ticket error: %s", ticket.get("message"))
    return sent


def push_to_user(
    user_id: Optional[str],
    title: str,
    body: str,
    kind: str = "general",
    data: Optional[dict] = None,
) -> int:
    """Best-effort push to every device of one customer/rider. Never raises."""
    if not user_id:
        return 0
    try:
        return send_push(_tokens_for(str(user_id)), title, body, kind, data)
    except Exception as exc:  # noqa: BLE001 - e.g. push_tokens table not run yet
        logger.warning("push_to_user failed: %s", exc)
        return 0


def push_to_online_riders(
    title: str,
    body: str,
    kind: str = "new_request",
    data: Optional[dict] = None,
) -> int:
    """Best-effort push to every approved, online rider (new delivery
    order broadcast, inDrive style). Never raises; fails open until
    SQL 54 push_tokens is run and FCM credentials exist."""
    try:
        client = get_mobile_client()
        riders = (
            client.table("rider_profiles")
            .select("id")
            .eq("is_online", True)
            .eq("verification_status", "approved")
            .limit(200)
            .execute()
        )
        ids = [str(r["id"]) for r in (riders.data or []) if r.get("id")]
        if not ids:
            return 0
        rows = (
            client.table(TABLE)
            .select("token")
            .eq("role", "rider")
            .in_("user_id", ids)
            .execute()
        )
        return send_push(
            [r["token"] for r in (rows.data or [])], title, body, kind, data
        )
    except Exception as exc:  # noqa: BLE001 - push must never break orders
        logger.warning("push_to_online_riders failed: %s", exc)
        return 0
