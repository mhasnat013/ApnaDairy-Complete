"""COD / bank-transfer proof / demo card handling + verification workflow.

Reads and writes the MOBILE project only (customer_orders, customer_payments).
The WEB project is never touched here.

Bank-transfer screenshots: the receipt file goes to the private
`payment-receipts` bucket as {customer_id}/{payment_id}.jpg and its path is
stored on the customer_payments row (receipt_path, the source of truth).
The same path is mirrored onto customer_orders.payment_receipt_path (see
database/customer/12_order_payment_screenshot.sql) so the order record
itself carries the screenshot for the area-manager side.
"""
import logging
import os
import uuid

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client

logger = logging.getLogger(__name__)

RECEIPT_BUCKET = "payment-receipts"

# A payment is "active" (blocks duplicates) unless it failed.
ACTIVE_BLOCKING_STATUSES = ("pending", "submitted", "paid", "verified")

# Orders in these states are closed out and never counted as dues.
CLOSED_ORDER_STATUSES = ("delivered", "cancelled", "rejected")

# Payments in these states mean the order's money is settled.
SETTLED_PAYMENT_STATUSES = ("paid", "verified")


def test_mode_enabled() -> bool:
    """True only when the server explicitly enables the dev-only demo card.

    Default is False: production must never process demo card charges.
    """
    return os.environ.get("PAYMENTS_TEST_MODE", "false").strip().lower() == "true"


def get_order(client, order_id: str):
    """Fetch a single customer_orders row, or None."""
    resp = (
        client.table("customer_orders")
        .select("*")
        .eq("id", order_id)
        .execute()
    )
    rows = getattr(resp, "data", None) or []
    return rows[0] if rows else None


def get_active_payment_for_order(client, order_id: str):
    """Return the latest non-failed payment for an order, or None."""
    resp = (
        client.table("customer_payments")
        .select("*")
        .eq("order_id", order_id)
        .execute()
    )
    for row in getattr(resp, "data", None) or []:
        if str(row.get("status")) != "failed":
            return row
    return None


def get_payment(client, payment_id: str):
    resp = (
        client.table("customer_payments")
        .select("*")
        .eq("id", payment_id)
        .execute()
    )
    rows = getattr(resp, "data", None) or []
    return rows[0] if rows else None


def list_payments(client, customer_id: str):
    """All of the caller's payments, newest first."""
    resp = (
        client.table("customer_payments")
        .select("*")
        .eq("customer_id", customer_id)
        .order("created_at", desc=True)
        .execute()
    )
    return list(getattr(resp, "data", None) or [])


def list_customer_orders(client, customer_id: str):
    resp = (
        client.table("customer_orders")
        .select("*")
        .eq("customer_id", customer_id)
        .execute()
    )
    return list(getattr(resp, "data", None) or [])


def upload_receipt(
    client, customer_id: str, payment_id: str, contents: bytes, content_type: str
) -> str:
    """Upload a bank-transfer screenshot to the private payment-receipts bucket."""
    path = f"{customer_id}/{payment_id}.jpg"
    client.storage.from_(RECEIPT_BUCKET).upload(
        path,
        contents,
        file_options={"content-type": content_type or "image/jpeg"},
    )
    return path


def set_order_receipt_path(client, order_id: str, receipt_path: str) -> None:
    """Mirror a payment receipt path onto customer_orders.payment_receipt_path.

    Best-effort and never raises: the customer_payments row is the source of
    truth, so a missing column (migration 12 not yet applied) must never
    fail the payment that was just recorded.
    """
    try:
        client.table("customer_orders").update(
            {"payment_receipt_path": receipt_path}
        ).eq("id", order_id).execute()
    except Exception as exc:  # noqa: BLE001 - mirror must never break payments
        logger.warning(
            "payment receipt mirror failed for order %s: %s", order_id, exc
        )


def receipt_signed_url(
    client, receipt_path: str, expires_in: int = 3600
) -> str | None:
    """Short-lived view URL for a receipt in the private payment-receipts bucket.

    The bucket is service_role only, so the raw path is never viewable on
    its own — callers (customer order screens, manager side) must use a
    signed URL. Returns None when signing fails.
    """
    try:
        res = client.storage.from_(RECEIPT_BUCKET).create_signed_url(
            receipt_path, expires_in
        )
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signed_url")
        signed = getattr(res, "signed_url", None) or getattr(res, "signedURL", None)
        return str(signed) if signed else None
    except Exception as exc:  # noqa: BLE001 - a failed sign is a missing URL
        logger.warning("receipt signed URL failed for %s: %s", receipt_path, exc)
        return None


def create_payment(
    client,
    order_id: str,
    customer_id: str,
    amount: float,
    method: str,
    status: str,
    receipt_path: str | None = None,
    payment_id: str | None = None,
):
    payload = {
        "id": payment_id or str(uuid.uuid4()),
        "order_id": order_id,
        "customer_id": customer_id,
        "amount": amount,
        "method": method,
        "status": status,
    }
    if receipt_path:
        payload["receipt_path"] = receipt_path
    resp = client.table("customer_payments").insert(payload).execute()
    rows = getattr(resp, "data", None) or []
    if not rows:
        raise HTTPException(status_code=500, detail="Could not record payment.")
    return rows[0]


def order_delivery_fee(order) -> float:
    """Delivery fee for an order: typed column first, checkout JSON
    fallback (orders placed while SQL 13 lagged). total_amount is
    goods only, so dues/payment amounts must add this on top."""
    fee = order.get("delivery_fee")
    if fee is None:
        checkout = order.get("customer_checkout") or {}
        fee = checkout.get("delivery_fee") if isinstance(checkout, dict) else None
    try:
        return float(fee or 0)
    except (TypeError, ValueError):
        return 0.0


def compute_dues(client, customer_id: str):
    """Orders still awaiting money: open orders with no paid/verified
    payment. Amount due per order = total_amount (goods) +
    delivery_fee; total_dues sums amount_due."""
    orders = list_customer_orders(client, customer_id)
    payments = list_payments(client, customer_id)
    settled_order_ids = {
        str(p.get("order_id"))
        for p in payments
        if str(p.get("status")) in SETTLED_PAYMENT_STATUSES
    }
    unpaid = []
    for order in orders:
        status = str(order.get("status"))
        if status in CLOSED_ORDER_STATUSES:
            continue
        if str(order.get("id")) in settled_order_ids:
            continue
        goods = float(order.get("total_amount") or 0)
        fee = order_delivery_fee(order)
        unpaid.append(
            {
                "order_id": str(order.get("id")),
                "total_amount": goods,
                "delivery_fee": fee,
                "amount_due": round(goods + fee, 2),
                "status": status,
            }
        )
    total = round(sum(o["amount_due"] for o in unpaid), 2)
    return unpaid, total
