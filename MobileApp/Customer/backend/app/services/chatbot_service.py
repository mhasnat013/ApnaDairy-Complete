"""AI chatbot service: dairy-assistant proxy via Groq.

Real-ready contract (v1.0.8):
- ``GROQ_API_KEY`` (server env only, never in the app/repo) enables the
  real Groq call; ``GROQ_MODEL`` overrides the model and
  ``GROQ_TIMEOUT_SECONDS`` the request timeout (clamped 5-60s).
- No key -> honest labelled demo reply (demo=True, rule-based dairy
  FAQ, EN or UR by the user's script — never presented as AI).
- Key present but the call fails/times out/returns empty -> same honest
  labelled demo reply (demo=True, rule-based FAQ). A fallback reply is
  never returned as demo=False / real AI, and no raw provider error or
  status text is shown.
Never invents order data — order-aware answers only use real rows from
the mobile project, and the quoted total is items + delivery fee.
"""
import logging
import os
import re
from typing import Any, Dict, Optional

import httpx
from fastapi import HTTPException

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "llama-3.3-70b-versatile"
UNAVAILABLE = "The assistant is temporarily unavailable. Please try again later."

SYSTEM_PROMPT = (
    "You are the ApnaDairy customer assistant, a helpful dairy-shop helper for "
    "a Pakistani milk delivery app. Answer in the user's language: English if "
    "they write English, Urdu if they write Urdu (Urdu script or Roman Urdu). "
    "Keep answers short and practical: milk freshness, orders, deliveries, "
    "payments, complaints. Never invent order numbers, prices, or account "
    "details — if asked about the user's own data, say you can only see what "
    "the app shows and suggest checking the Orders tab. Delivery fee is "
    "Rs 100 plus Rs 10 per km, quoted at checkout; pickup has no fee. "
    "Payments are cash on delivery (COD) or JazzCash with the receipt "
    "screenshot uploaded at checkout for the manager to verify. No card, "
    "bank transfer or Easypaisa."
)


def _timeout_seconds() -> float:
    try:
        return min(60.0, max(5.0, float(os.environ.get("GROQ_TIMEOUT_SECONDS", "20"))))
    except ValueError:
        return 20.0


def _order_context(customer_id: Optional[str], order_id: Optional[str]) -> str:
    if not customer_id or not order_id:
        return ""
    try:
        from app.db.supabase_client import get_mobile_client

        client = get_mobile_client()
        # delivery_fee included so a quoted COD total is items + fee,
        # matching checkout/order detail. Older schemas without the
        # column fall back to the items-only select (fee then unknown,
        # never guessed).
        row = None
        for columns in (
            "id,status,total_amount,delivery_fee,fulfilment_type,created_at",
            "id,status,total_amount,created_at",
        ):
            try:
                r = (
                    client.table("customer_orders")
                    .select(columns)
                    .eq("id", order_id)
                    .eq("customer_id", customer_id)
                    .limit(1)
                    .execute()
                )
                row = r.data[0] if r.data else None
                break
            except Exception:
                continue
        if row:
            items = float(row.get("total_amount") or 0)
            fee = row.get("delivery_fee")
            if isinstance(fee, (int, float)):
                total = items + float(fee)
                return (
                    f"\nUser's order context: id={row['id']}, status={row['status']}, "
                    f"items_total=Rs {items:.2f}, delivery_fee=Rs {float(fee):.2f}, "
                    f"payable_total=Rs {total:.2f}."
                )
            if row.get("fulfilment_type") == "pickup":
                return (
                    f"\nUser's order context: id={row['id']}, status={row['status']}, "
                    f"pickup order, payable_total=Rs {items:.2f} (no delivery fee)."
                )
            return (
                f"\nUser's order context: id={row['id']}, status={row['status']}, "
                f"items_total=Rs {items:.2f} (delivery fee not recorded; do not "
                "quote a payable total)."
            )
    except Exception:
        pass
    return ""


def _is_urdu(message: str) -> bool:
    return bool(re.search(r"[\u0600-\u06FF]", message or ""))


def _assistant_reply(message: str) -> str:
    """Rule-based dairy FAQ used only when no AI key is configured.

    never invents prices or order data.
    """
    m = (message or "").lower()
    urdu = _is_urdu(message)
    prefix = ""
    if any(k in m for k in ("fresh", "taza", "smell", "sour", "khatta", "expire", "expiry", "تازہ", "کھٹا", "بو")):
        return prefix + (
            "تازہ دودھ کی بو ہلکی اور میٹھی ہوتی ہے، اس میں گٹھلیاں نہیں ہوتیں اور ابالنے پر پھٹتا نہیں۔ اسے 4°C یا اس سے کم پر فریج میں رکھیں اور ڈیلیوری کے 3 دن کے اندر استعمال کریں۔ اگر بو کھٹی ہو یا دودھ پھٹ جائے تو استعمال نہ کریں — پروفائل سے شکایت درج کریں۔"
            if urdu else
            "fresh milk smells mild and sweet, pours smoothly without lumps, "
            "and does not curdle when boiled. Keep it refrigerated at or below "
            "4°C and use it within 3 days of delivery. If it smells sour or "
            "curdles, do not use it — file a complaint from your Profile."
        )
    if any(k in m for k in ("order", "delivery", "deliver", "rider", "track", "where", "آرڈر", "ڈیلیوری", "رائیڈر")):
        return prefix + (
            "آپ اپنے آرڈر اور رائیڈر کی صورتحال آرڈر اور رائیڈر ٹیبز میں دیکھ سکتے ہیں۔ ڈیلیوری فیس 100 روپے جمع 10 روپے فی کلومیٹر ہے، جو چیک آؤٹ پر بتائی جاتی ہے۔"
            if urdu else
            "you can see your order status and rider in the Order and Rider "
            "tabs. Delivery fee is Rs 100 plus Rs 10 per km, quoted at "
            "checkout."
        )
    if any(k in m for k in ("price", "ghee", "butter", "cheese", "yogurt", "cream", "cost", "rate", "قیمت", "گھی", "مکھن")):
        return prefix + (
            "موجودہ قیمتیں کیٹیگری ٹیب میں ہر پروڈکٹ پر درج ہیں — یہ آپ کے ایریا مینیجر کی دکان مقرر کرتی ہے، اس لیے میں یہاں قیمت کا اندازہ نہیں لگاؤں گا۔"
            if urdu else
            "current prices are shown on each product in the Category tab — "
            "they are set by your area manager's shop, so I will not guess a "
            "price here."
        )
    if any(k in m for k in ("pay", "payment", "cash", "jazzcash", "jazz", "bank", "card", "dues", "ادائیگی", "نقد", "جاز")):
        return prefix + (
            "آپ ڈیلیوری پر نقد (COD) یا جاز کیش سے ادائیگی کر سکتے ہیں — جاز کیش کی رسید کا اسکرین شاٹ چیک آؤٹ پر اپ لوڈ کریں، مینیجر اس کی تصدیق کرے گا۔ نیا آرڈر دینے سے پہلے واجب الادا رقم ادا کرنا ضروری ہے۔"
            if urdu else
            "you can pay cash on delivery (COD), or by JazzCash — upload the "
            "receipt screenshot at checkout and the manager verifies it. "
            "Unpaid dues must be cleared before a new "
            "order can be placed."
        )
    if any(k in m for k in ("complaint", "complain", "problem", "refund", "شکایت", "مسئلہ", "ریفنڈ")):
        return prefix + (
            "معذرت — براہ کرم پروفائل > شکایات سے شکایت درج کریں تاکہ آپ کا ایریا مینیجر اسے حل کر سکے۔"
            if urdu else
            "sorry about that — please file a complaint from Profile > "
            "Complaints so your area manager can resolve it."
        )
    return prefix + (
        "میں دودھ کی تازگی، آرڈرز، ڈیلیوری، ادائیگی اور شکایات میں مدد کر سکتا ہوں۔ ان میں سے کسی بارے میں پوچھیں، یا ایپ میں کیٹیگری اور آرڈر ٹیبز دیکھیں۔"
        if urdu else
        "I can help with milk freshness, orders, delivery, payments and "
        "complaints. Ask me about any of those, or check the Category and "
        "Order tabs in the app."
    )


def chat_reply(
    message: str, customer_id: Optional[str] = None, order_id: Optional[str] = None
) -> Dict[str, Any]:
    text = (message or "").strip()
    if not text:
        raise HTTPException(status_code=422, detail="Please type a question first.")
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not api_key:
        # No Groq key on this deployment: rule-based assistant
        # (rule-based dairy FAQ) instead of a 503 that left the app's AI
        # Assistant showing "No response received" (2026-12-14).
        return {"reply": _assistant_reply(text), "demo": True}
    model = os.environ.get("GROQ_MODEL", "").strip() or DEFAULT_MODEL
    context = _order_context(customer_id, order_id)
    try:
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT + context},
                    {"role": "user", "content": text},
                ],
                "max_tokens": 400,
                "temperature": 0.6,
            },
            timeout=_timeout_seconds(),
        )
        resp.raise_for_status()
        data = resp.json()
        reply = data["choices"][0]["message"]["content"].strip()
        if not reply:
            raise ValueError("empty reply")
        return {"reply": reply, "demo": False}
    except Exception as exc:
        # Log the failure class only — never the key, message, or body.
        logger.warning("Groq chat call failed: %s", type(exc).__name__)
        return {"reply": _assistant_reply(text), "demo": True}
