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

# Only COD and JazzCash are accepted (Easypaisa/bank/card are out).
PaymentMethod = Literal["cod", "jazzcash"]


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
    # 'delivery' (rider brings it home).
    # Rider v2: for delivery the SERVER computes distance_km +
    # delivery_fee itself (variable pricing, app.services.pricing_service:
    # Rs 100 base + Rs 10/km, nearest Rs 10) from the shop coordinates and
    # the delivery address coordinates, per area manager, and ignores the
    # client-quoted values below. The client fields stay accepted for
    # older app builds and are only kept as a fallback while the shop
    # coordinates are not set up yet (quote basis "unavailable") — null
    # then means the manager confirms the fee manually, never a guess.
    fulfilment_type: Optional[Literal["pickup", "delivery"]] = None
    distance_km: Optional[float] = Field(default=None, ge=0)
    delivery_fee: Optional[float] = Field(default=None, ge=0)
    # Customer coordinates (device/address pin) the app already sends:
    # the server quotes shop -> customer from these when the saved
    # address carries no pin, so distance/fee are real, not dropped.
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    # Scheduled delivery, structured (was note-only, so manager/rider
    # could not show the chosen date/time properly). 'schedule' requires
    # scheduled_date (YYYY-MM-DD) + scheduled_time_slot.
    delivery_timing: Optional[Literal["now", "fast", "schedule"]] = None
    scheduled_date: Optional[str] = Field(default=None, max_length=10)
    scheduled_time_slot: Optional[str] = Field(default=None, max_length=40)


class CheckoutOut(BaseModel):
    orders: list[OrderOut]


class DeliveryQuoteIn(BaseModel):
    """POST /checkout/delivery-quote body: one shop + the customer's
    coordinates (the delivery address pin)."""

    manager_id: str = Field(min_length=1)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class DeliveryQuoteOut(BaseModel):
    """Variable delivery quote. basis: "road" (Google road distance),
    "estimated" (haversine x road factor), or "unavailable" (shop or
    customer coordinates missing — distance/fee null, never guessed;
    the manager confirms the fee manually)."""

    distance_km: Optional[float] = None
    delivery_fee: Optional[float] = None
    basis: Literal["road", "estimated", "unavailable"]
