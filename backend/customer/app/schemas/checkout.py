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


class CheckoutOut(BaseModel):
    orders: list[OrderOut]
