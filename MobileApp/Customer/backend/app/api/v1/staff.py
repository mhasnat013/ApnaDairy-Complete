"""/staff — staff (web-admin) API: orders, payments, complaints, customers.

Every endpoint is gated by ``require_staff`` from ``app.core.deps``
(X-Staff-Key header == STAFF_API_KEY env; 401 missing, 403 wrong).
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.deps import require_staff
from app.schemas.chat import ChatMessageIn
from app.schemas.rider import MessageIn
from app.schemas.staff import (
    AssignRiderIn,
    PermanentReviewIn,
    RespondComplaintIn,
    StaffOrderStatusIn,
    VerifyCustomerIn,
    VerifyPaymentIn,
    VerifyRiderIn,
)
from app.services import chat_service, permanent_service, rider_service, staff_service


router = APIRouter(
    prefix="/staff", tags=["staff"], dependencies=[Depends(require_staff)]
)


# ---------------------------------------------------------------- orders ----


@router.get("/orders")
def staff_list_orders(
    area_manager_id: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    return staff_service.list_orders(area_manager_id, status, page, page_size)


@router.post("/orders/{order_id}/status")
def staff_set_order_status(order_id: str, body: StaffOrderStatusIn):
    return staff_service.set_order_status(order_id, body.status, body.note)


@router.post("/orders/{order_id}/assign-rider")
def staff_assign_rider(order_id: str, body: AssignRiderIn):
    return staff_service.assign_rider(
        order_id,
        body.rider_name,
        body.rider_phone,
        body.vehicle_label,
        body.vehicle_plate,
        rider_id=body.rider_id,
    )


@router.get("/orders/{order_id}/chat")
def staff_get_order_chat(order_id: str):
    """3-way order chat (rider v2): the area manager reads the SAME
    thread as customer + rider during an active delivery. Once
    delivered the thread is purged: messages empty, chat_closed true."""
    return chat_service.get_order_chat(order_id)


@router.post("/orders/{order_id}/chat")
def staff_post_order_chat(order_id: str, payload: ChatMessageIn):
    """Manager posts into the order thread (sender_role "manager").
    410 once the order is delivered."""
    return chat_service.post_order_chat(order_id, payload.text)


@router.get("/unassigned-deliveries")
def staff_unassigned_deliveries():
    """Delivery orders still waiting for a rider (inDrive dispatch:
    no rider accepted yet). Staff-keyed, same as the other /staff reads."""
    return staff_service.list_unassigned_deliveries()


# --------------------------------------------------------------- payments ----


@router.get("/payments")
def staff_list_payments(status: Optional[str] = Query(default=None)):
    return staff_service.list_payments(status)


@router.post("/payments/{payment_id}/verify")
def staff_verify_payment(payment_id: str, body: VerifyPaymentIn):
    return staff_service.verify_payment(payment_id, body.verified, body.note)


@router.post("/orders/{order_id}/verify-payment")
def staff_verify_order_payment(order_id: str, body: VerifyPaymentIn):
    verified = body.approved if body.approved is not None else (body.payment_status == "verified" if body.payment_status else body.verified)
    return staff_service.verify_order_payment(order_id, verified, body.note)


# ------------------------------------------------------------- complaints ----


@router.get("/complaints")
def staff_list_complaints(status: Optional[str] = Query(default=None)):
    return staff_service.list_complaints(status)


@router.post("/complaints/{complaint_id}/respond")
def staff_respond_complaint(complaint_id: str, body: RespondComplaintIn):
    return staff_service.respond_complaint(complaint_id, body.text, body.status)


# -------------------------------------------------------------- customers ----


@router.get("/customers")
def staff_list_customers(
    verification_status: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    return staff_service.list_customers(verification_status, page, page_size)


@router.post("/customers/{customer_id}/verify")
def staff_verify_customer(customer_id: str, body: VerifyCustomerIn):
    return staff_service.verify_customer(
        customer_id, body.approved, body.rejection_reason, body.area_manager_id
    )


# ----------------------------------------------------------------- riders ----
# SuperAdmin rider approval acts on the MOBILE rider_profiles row the app
# itself checks (incoming/accept gate) — no web mirror in between.


@router.get("/riders")
def staff_list_riders(
    verification_status: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    return staff_service.list_riders(verification_status, page, page_size)


@router.post("/riders/{rider_id}/verify")
def staff_verify_rider(rider_id: str, body: VerifyRiderIn):
    return staff_service.verify_rider(
        rider_id, body.approved, body.rejection_reason
    )


# ------------------------------------------------------ permanent requests ----


@router.post("/permanent/{request_id}/approve")
def staff_approve_permanent(request_id: str):
    row = permanent_service.get_request_by_id(request_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Subscription request not found.")
    if row.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Only a pending request can be approved.")
    updated = permanent_service.set_status(request_id, "approved")
    if updated is None:
        raise HTTPException(status_code=404, detail="Subscription request not found.")
    return updated


@router.post("/permanent/{request_id}/reject")
def staff_reject_permanent(request_id: str, body: PermanentReviewIn | None = None):
    row = permanent_service.get_request_by_id(request_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Subscription request not found.")
    if row.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Only a pending request can be rejected.")
    updated = permanent_service.set_status(
        request_id,
        "rejected",
        rejection_reason=body.rejection_reason if body else None,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Subscription request not found.")
    return updated


# ------------------------------------------------- direct manager chat ----


@router.get("/chat")
def staff_list_chat_threads(
    manager_id: Optional[str] = Query(default=None),
):
    """Direct customer<->manager threads (rider v2), newest first with
    a last-message preview. Optional ?manager_id= narrows to one shop.
    503 until SQL 16 (chat_threads/chat_messages) is applied."""
    return {"threads": chat_service.staff_list_threads(manager_id)}


@router.get("/chat/{thread_id}")
def staff_get_chat_thread(thread_id: str):
    return chat_service.staff_get_thread(thread_id)


@router.post("/chat/{thread_id}")
def staff_post_chat_thread(thread_id: str, payload: ChatMessageIn):
    """Manager replies in a direct thread (sender_role "manager")."""
    return chat_service.staff_post_thread(thread_id, payload.text)


# --------------------------------------------------------------- deliveries ----


@router.post("/deliveries/{delivery_id}/message")
def staff_send_delivery_message(delivery_id: str, payload: MessageIn):
    """Legacy staff post into a delivery thread (stored as "rider").
    Kept for compatibility; the area manager's own voice in the 3-way
    order chat is POST /staff/orders/{order_id}/chat (sender_role
    "manager")."""
    try:
        messages = rider_service.append_rider_message(delivery_id, payload.text)
    except ValueError as exc:
        if str(exc) == "chat_closed":
            raise HTTPException(
                status_code=410,
                detail="This chat is closed. The order was delivered.",
            )
        raise
    if messages is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    return {"messages": messages}
