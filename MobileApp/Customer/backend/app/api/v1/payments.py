"""/payments — COD, bank-transfer proof upload, demo card charge."""
import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.core.deps import get_current_customer
from app.db.supabase_client import get_web_client
from app.schemas.payments import (
    DuesOut,
    DueOrder,
    PaymentHistoryOut,
    PaymentOut,
    PaymentWithReceiptUrlOut,
)
from app.services import payment_service, storage_service

router = APIRouter(prefix="/payments", tags=["payments"])

logger = logging.getLogger(__name__)

ALLOWED_METHODS = ("cod", "jazzcash", "bank_transfer", "test_card")


def _mirror_payment_proof_to_web(order: dict, receipt_path: str, client, details: dict | None = None) -> None:
    """Best-effort: signed receipt URL onto the mirrored web shop order.

    The manager sees the screenshot through web shop_orders.payment_proof_url
    (web SQL 46). The mobile order's web_order_id is the back-reference to
    that row (set by order_service._sync_order_row_to_web at checkout).
    No-op when the order has no web mirror. Fail-open: a missing column
    (SQL 46 not yet applied) or any web error must never fail the payment
    that was just recorded.
    """
    web_order_id = order.get("web_order_id")
    if not web_order_id:
        return
    signed_url = storage_service.receipt_proof_url(client, receipt_path)
    if not signed_url:
        logger.warning(
            "payment proof mirror skipped for order %s: could not sign receipt",
            order.get("id"),
        )
        return
    try:
        patch = {"payment_proof_url": signed_url, "payment_status": "pending"}
        if details:
            patch["payment_details"] = details
        try:
            get_web_client().table("shop_orders").update(patch).eq("id", str(web_order_id)).execute()
        except Exception:
            get_web_client().table("shop_orders").update({"payment_proof_url": signed_url}).eq("id", str(web_order_id)).execute()
    except Exception as exc:  # noqa: BLE001 - mirror must never break payments
        logger.warning(
            "payment proof mirror failed for web order %s: %s", web_order_id, exc
        )


@router.post("/", response_model=PaymentOut, status_code=201)
async def create_payment(
    order_id: str = Form(...),
    method: str = Form(...),
    receipt: Optional[UploadFile] = File(None),
    sender_name: str = Form(""),
    sender_number: str = Form(""),
    sender_amount: str = Form(""),
    sender_account: str = Form(""),
    tracking_id: str = Form(""),
    customer_id: str = Depends(get_current_customer),
):
    if method not in ALLOWED_METHODS:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid method. Use one of: {', '.join(ALLOWED_METHODS)}.",
        )

    client = payment_service.get_mobile_client()

    order = payment_service.get_order(client, order_id)
    if order is None or str(order.get("customer_id")) != customer_id:
        raise HTTPException(status_code=404, detail="Order not found.")

    if payment_service.get_active_payment_for_order(client, order_id):
        raise HTTPException(
            status_code=409, detail="A payment already exists for this order."
        )

    # Goods + delivery fee: paying dues must clear the fee too, else
    # the recorded payment underpays what compute_dues reports.
    amount = round(
        float(order.get("total_amount") or 0)
        + payment_service.order_delivery_fee(order),
        2,
    )
    receipt_path: Optional[str] = None

    if method in ("jazzcash", "bank_transfer"):
        if receipt is None:
            raise HTTPException(status_code=422, detail="Receipt picture is required for JazzCash payment.")
        if method == "jazzcash" and not all([sender_name.strip(), sender_number.strip(), sender_amount.strip(), sender_account.strip(), tracking_id.strip()]):
            raise HTTPException(status_code=422, detail="Fill sender name, number, amount, account and tracking ID.")

    if method == "test_card":
        # DEV ONLY: no real card processing exists in this build.
        if not payment_service.test_mode_enabled():
            raise HTTPException(
                status_code=403, detail="Card payments are disabled."
            )
        status = "paid"
    elif method in ("jazzcash", "bank_transfer"):
        status = "submitted"  # payment pending manager verification
    else:  # cod
        status = "pending"  # cash collected on delivery, staff verifies later

    # Create the payment row with a client-generated id so the receipt upload
    # path ({customer_id}/{payment_id}.jpg) is known before inserting.
    import uuid as _uuid

    payment_id = str(_uuid.uuid4())
    if method in ("jazzcash", "bank_transfer"):
        contents = await receipt.read()
        receipt_path = payment_service.upload_receipt(
            client, customer_id, payment_id, contents, receipt.content_type
        )

    row = payment_service.create_payment(
        client,
        order_id=str(order.get("id")),
        customer_id=customer_id,
        amount=amount,
        method=method,
        status=status,
        receipt_path=receipt_path,
        payment_id=payment_id,
    )
    # Mirror the screenshot path onto the order record so the order itself
    # carries it (customer_orders.payment_receipt_path) for the manager side.
    # Best-effort: the payment row above is the source of truth.
    if receipt_path:
        payment_service.set_order_receipt_path(client, str(order.get("id")), receipt_path)
        try:
            checkout = dict(order.get("customer_checkout") or {})
            checkout["payment_details"] = {"method": method, "sender_name": sender_name, "sender_number": sender_number, "amount": sender_amount, "account": sender_account, "tracking_id": tracking_id, "status": "pending"}
            client.table("customer_orders").update({"customer_checkout": checkout}).eq("id", str(order.get("id"))).execute()
        except Exception:
            pass
        _mirror_payment_proof_to_web(order, receipt_path, client, {"method": method, "sender_name": sender_name, "sender_number": sender_number, "amount": sender_amount, "account": sender_account, "tracking_id": tracking_id, "status": "pending"})
    row["test_mode"] = payment_service.test_mode_enabled()
    return row


@router.get("/by-order/{order_id}", response_model=PaymentWithReceiptUrlOut)
def payment_for_order(
    order_id: str, customer_id: str = Depends(get_current_customer)
):
    """The caller's active payment for one order, with a signed receipt URL.

    Lets the order screens show the bank-transfer screenshot without
    waiting for the order payload to carry it: receipt_url is a 1-hour
    signed URL for the private payment-receipts bucket (None when the
    payment has no receipt, e.g. COD).
    """
    client = payment_service.get_mobile_client()
    order = payment_service.get_order(client, order_id)
    if order is None or str(order.get("customer_id")) != customer_id:
        raise HTTPException(status_code=404, detail="Order not found.")
    payment = payment_service.get_active_payment_for_order(client, order_id)
    if payment is None:
        raise HTTPException(status_code=404, detail="No payment found for this order.")
    out = dict(payment)
    out["test_mode"] = payment_service.test_mode_enabled()
    receipt_path = payment.get("receipt_path")
    out["receipt_url"] = (
        payment_service.receipt_signed_url(client, str(receipt_path))
        if receipt_path
        else None
    )
    return out


@router.get("/history", response_model=List[PaymentHistoryOut])
def payment_history(customer_id: str = Depends(get_current_customer)):
    client = payment_service.get_mobile_client()
    payments = payment_service.list_payments(client, customer_id)
    orders = payment_service.list_customer_orders(client, customer_id)
    totals = {str(o.get("id")): float(o.get("total_amount") or 0) for o in orders}
    return [
        {
            "id": str(p.get("id")),
            "order_id": str(p.get("order_id")),
            "order_total": totals.get(str(p.get("order_id"))),
            "customer_id": str(p.get("customer_id")),
            "amount": float(p.get("amount") or 0),
            "method": str(p.get("method")),
            "status": str(p.get("status")),
            "receipt_path": p.get("receipt_path"),
            "created_at": p.get("created_at"),
        }
        for p in payments
    ]


@router.get("/dues", response_model=DuesOut)
def payment_dues(customer_id: str = Depends(get_current_customer)):
    client = payment_service.get_mobile_client()
    unpaid, total = payment_service.compute_dues(client, customer_id)
    return {"unpaid_orders": [DueOrder(**o) for o in unpaid], "total_dues": total}


@router.get("/{payment_id}", response_model=PaymentOut)
def payment_detail(
    payment_id: str, customer_id: str = Depends(get_current_customer)
):
    client = payment_service.get_mobile_client()
    payment = payment_service.get_payment(client, payment_id)
    if payment is None or str(payment.get("customer_id")) != customer_id:
        raise HTTPException(status_code=404, detail="Payment not found.")
    return payment
