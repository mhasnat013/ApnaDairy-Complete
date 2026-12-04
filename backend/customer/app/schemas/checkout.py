"""Checkout schemas: place an order from the caller's cart, or directly
for one product (Order Now).

Checkout always creates ONE customer_orders row PER area_manager
(never merged). Cart mode reads the cart from mobile customer_cart_items;
direct mode uses the caller-supplied items list instead and writes
nothing to the cart. Product names / manager mapping / prices come from
the WEB products table (read-only) in both modes.
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.orders import OrderOut

PaymentMethod = Literal["cod", "bank_transfer", "test_card"]


class DirectCheckoutItem(BaseModel):
    """One line for a direct (Order Now) checkout: product + quantity.

    The price is never sent by the client; the server snapshots it from
    the WEB catalog at checkout time.
    """

    product_id: str = Field(min_length=1)
    quantity: int = Field(gt=0)


class CheckoutIn(BaseModel):
    address_id: str = Field(min_length=1)
    payment_method: PaymentMethod
    note: Optional[str] = Field(default=None, max_length=500)
    # Direct (Order Now) mode: when present, checkout uses these lines
    # instead of the cart. Absent means cart mode.
    items: Optional[list[DirectCheckoutItem]] = Field(default=None, min_length=1)
    # v4: pickup vs delivery. 'pickup' (customer collects it, fee Rs 0) or
    # 'delivery' (rider brings it home). distance_km is the shop-to-home
    # haversine distance (1 decimal); delivery_fee is max(Rs 90,
    # distance_km x Rs 15), Rs 0 for pickup. All optional: null when the
    # distance could not be calculated (shop coordinates missing) — the
    # app shows "not available", never a guessed fee.
    fulfilment_type: Optional[Literal["pickup", "delivery"]] = None
    distance_km: Optional[float] = Field(default=None, ge=0)
    delivery_fee: Optional[float] = Field(default=None, ge=0)


class CheckoutOut(BaseModel):
    orders: list[OrderOut]
