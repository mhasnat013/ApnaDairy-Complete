"""AI chatbot service: dairy-assistant proxy via Groq (llama-3.3-70b-versatile).

When GROQ_API_KEY is not configured, returns an honest labeled demo
reply (demo=True, rule-based dairy FAQ — never presented as AI). When
the Groq API call
fails at runtime, returns an honest, labeled error message (demo=True) —
never fake AI content. Never invents order data — order-aware answers only
use real rows from the mobile project.
"""
import os
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException

SYSTEM_PROMPT = (
    "You are the ApnaDairy customer assistant, a helpful dairy-shop helper for "
    "a Pakistani milk delivery app. Always answer in formal, professional "
    "English. Keep answers short and practical: milk freshness, orders, "
    "deliveries, payments, complaints. Never invent order numbers, prices, or "
    "account details — if asked about the user's own data, say you can only "
    "see what the app shows and suggest checking the Orders tab."
)


def _order_context(customer_id: Optional[str], order_id: Optional[str]) -> str:
    if not customer_id or not order_id:
        return ""
    try:
        from app.db.supabase_client import get_mobile_client

        client = get_mobile_client()
        r = (
            client.table("customer_orders")
            .select("id,status,total_amount,created_at")
            .eq("id", order_id)
            .eq("customer_id", customer_id)
            .limit(1)
            .execute()
        )
        if r.data:
            o = r.data[0]
            return f"\nUser's order context: id={o['id']}, status={o['status']}, total={o['total_amount']}."
    except Exception:
        pass
    return ""

def _demo_reply(message: str) -> str:
    """Rule-based dairy FAQ used only when no AI key is configured.

    Always labeled demo by the caller; never invents prices or order data.
    """
    m = (message or "").lower()
    prefix = "Demo assistant: "
    if any(k in m for k in ("fresh", "taza", "smell", "sour", "khatta", "expire", "expiry")):
        return prefix + (
            "fresh milk smells mild and sweet, pours smoothly without lumps, "
            "and does not curdle when boiled. Keep it refrigerated at or below "
            "4°C and use it within 3 days of delivery. If it smells sour or "
            "curdles, do not use it — file a complaint from your Profile."
        )
    if any(k in m for k in ("order", "delivery", "deliver", "rider", "track", "where")):
        return prefix + (
            "you can see your order status and rider in the Order and Rider "
            "tabs. Delivery fee is Rs 100 plus Rs 10 per km, quoted at "
            "checkout. I cannot see your personal orders in demo mode."
        )
    if any(k in m for k in ("price", "ghee", "butter", "cheese", "yogurt", "cream", "cost", "rate")):
        return prefix + (
            "current prices are shown on each product in the Category tab — "
            "they are set by your area manager's shop, so I will not guess a "
            "price here."
        )
    if any(k in m for k in ("pay", "payment", "cash", "bank", "card", "dues")):
        return prefix + (
            "you can pay cash on delivery, by bank transfer with a screenshot, "
            "or by card at checkout. Unpaid dues must be cleared before a new "
            "order can be placed."
        )
    if any(k in m for k in ("complaint", "complain", "problem", "refund")):
        return prefix + (
            "sorry about that — please file a complaint from Profile > "
            "Complaints so your area manager can resolve it."
        )
    return prefix + (
        "I can help with milk freshness, orders, delivery, payments and "
        "complaints. Ask me about any of those, or check the Category and "
        "Order tabs in the app."
    )


def chat_reply(
    message: str, customer_id: Optional[str] = None, order_id: Optional[str] = None
) -> Dict[str, Any]:
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    context = _order_context(customer_id, order_id)
    if not api_key:
        # No Groq key on this deployment: honest labeled demo fallback
        # (rule-based dairy FAQ) instead of a 503 that left the app's AI
        # Assistant showing "No response received" (2026-12-14).
        return {"reply": _demo_reply(message), "demo": True}
    try:
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": "llama-3.3-70b-versatile",
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT + context},
                    {"role": "user", "content": message},
                ],
                "max_tokens": 400,
                "temperature": 0.6,
            },
            timeout=30.0,
        )
        resp.raise_for_status()
        data = resp.json()
        reply = data["choices"][0]["message"]["content"].strip()
        return {"reply": reply, "demo": False}
    except Exception:
        return {
            "reply": (
                "Sorry — the assistant could not be reached. Please try again "
                "or check your order in the Orders tab."
            ),
            "demo": True,
        }
