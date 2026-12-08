"""/staff — staff (web-admin) API: orders, payments, complaints, customers.

Every endpoint is gated by ``require_staff`` from ``app.core.deps``
(X-Staff-Key header == STAFF_API_KEY env; 401 missing, 403 wrong).
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.deps import require_staff
from app.schemas.rider import MessageIn
from app.schemas.staff import (
    AssignRiderIn,
    PermanentReviewIn,
    RespondComplaintIn,
    StaffOrderStatusIn,
    VerifyCustomerIn,
    VerifyPaymentIn,
)
from app.services import permanent_service, rider_service, staff_service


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
    )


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


# --------------------------------------------------------------- deliveries ----


@router.post("/deliveries/{delivery_id}/message")
def staff_send_delivery_message(delivery_id: str, payload: MessageIn):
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
