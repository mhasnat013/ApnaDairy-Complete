"""/checkout — place orders from the cart, or directly for one product
(Order Now), plus the variable delivery-fee quote.

POST /checkout/ {address_id, payment_method, note?, items?}
- Cart mode (no items): lines come from the caller's cart, cleared after.
- Direct mode (items: [{product_id, quantity}]): the cart is never
  read or touched.
Optional Idempotency-Key header: repeating a request with the same key
returns the already-created orders instead of duplicating them.

POST /checkout/delivery-quote {manager_id, latitude, longitude}
- Variable delivery pricing (rider v2): Rs 100 base + Rs 10/km of road
  distance, nearest Rs 10 — see app.services.pricing_service. Returns
  {distance_km, delivery_fee, basis}; basis "unavailable" (null fee)
  when shop/customer coordinates are missing, never a guessed fee.
  Checkout recomputes the same quote server-side per manager, so the
  fee charged never depends on what the client claims.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Header

from app.core.deps import get_current_customer
from app.schemas.checkout import (
    CheckoutIn,
    CheckoutOut,
    DeliveryQuoteIn,
    DeliveryQuoteOut,
)
from app.services import order_service as svc
from app.services import pricing_service

router = APIRouter(prefix="/checkout", tags=["checkout"])


@router.post("/delivery-quote", response_model=DeliveryQuoteOut)
def delivery_quote(
    payload: DeliveryQuoteIn,
    customer_id: str = Depends(get_current_customer),
):
    return pricing_service.quote_delivery(
        payload.manager_id, payload.latitude, payload.longitude
    )


@router.post("/", response_model=CheckoutOut)
def place_order(
    payload: CheckoutIn,
    customer_id: str = Depends(get_current_customer),
    idempotency_key: Optional[str] = Header(default=None),
):
    orders = svc.checkout(
        customer_id=customer_id,
        address_id=payload.address_id,
        payment_method=payload.payment_method,
        note=payload.note,
        fulfilment_type=payload.fulfilment_type,
        distance_km=payload.distance_km,
        delivery_fee=payload.delivery_fee,
        latitude=payload.latitude,
        longitude=payload.longitude,
        delivery_timing=payload.delivery_timing,
        scheduled_date=payload.scheduled_date,
        scheduled_time_slot=payload.scheduled_time_slot,
        idempotency_key=idempotency_key,
        items=[item.model_dump() for item in payload.items]
        if payload.items is not None
        else None,
    )
    return CheckoutOut(orders=orders)
