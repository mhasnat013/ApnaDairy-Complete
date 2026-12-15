"""Order schemas: order cards, detail (items + delivery timeline), cancel, reorder.

Binds to the real mobile tables:
- customer_orders: id, customer_id, area_manager_id, address_id, status,
  customer_checkout (JSON), total_amount, currency, web_order_id,
  created_at, updated_at
- customer_order_items: id, order_id, product_id, product_name,
  quantity, unit_price
- customer_deliveries: id, order_id, customer_id, ..., events (JSON), status

Statuses: pending, accepted, preparing, dispatched, delivered,
cancelled, rejected. (The web Board maps accepted -> pending,
dispatched -> out_for_delivery, rejected -> cancelled.)
"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

OrderStatus = Literal[
    "pending",
    "accepted",
    "preparing",
    "dispatched",
    "delivered",
    "cancelled",
    "rejected",
]


class OrderItemOut(BaseModel):
    id: str
    order_id: str
    product_id: str
    product_name: str = ""
    quantity: int = 0
    unit_price: float = 0.0
    line_total: float = 0.0


class TimelineEvent(BaseModel):
    """One entry of a delivery timeline (from customer_deliveries.events JSON).

    Parsed defensively: plain strings become the message; dicts keep
    whatever keys they carry (type / message / created_at).
    """

    type: str = ""
    message: str = ""
    created_at: Optional[str] = None


class OrderOut(BaseModel):
    id: str
    customer_id: str
    area_manager_id: str
    address_id: str
    status: str = "pending"
    payment_method: str = ""
    note: Optional[str] = None
    total_amount: float = 0.0
    currency: str = "PKR"
    created_at: Optional[str] = None
    # Per-customer order number: this customer's Nth order across all shops
    # (first order ever is #1). manager_name is the shop's center_name.
    order_number: Optional[int] = None
    manager_name: Optional[str] = None
    # Additive shop badges for the order card: same derivation as the
    # marketplace manager flags (area_managers.verification_status and
    # an accepted milk_collections row with a device_serial).
    manager_is_verified: bool = False
    manager_has_iot_device: bool = False
    # v4: bank-transfer receipt path (mirror of customer_payments.receipt_path;
    # a storage path, NOT a viewable URL — the signed URL comes from
    # GET /payments/by-order/{id}) + fulfilment (pickup/delivery, distance,
    # fee). Additive; null on orders placed before v4.
    payment_receipt_path: Optional[str] = None
    fulfilment_type: Optional[str] = None
    distance_km: Optional[float] = None
    delivery_fee: Optional[float] = None
    # Scheduled delivery (structured at checkout; legacy orders parsed
    # from the note). scheduled_label is the ready-to-show date + time.
    delivery_timing: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time_slot: Optional[str] = None
    scheduled_label: Optional[str] = None
    # ONE unified 4-digit code (pickup + delivery), generated at
    # checkout into customer_checkout JSON; rider/manager verifies
    # the same code. None on orders placed before it existed.
    delivery_code: Optional[str] = None
    items: list[OrderItemOut] = Field(default_factory=list)
    timeline: list[TimelineEvent] = Field(default_factory=list)


class OrderListOut(BaseModel):
    orders: list[OrderOut]
    page: int
    page_size: int
    total: int


class ReorderOut(BaseModel):
    """Result of copying an order's items back into the caller's cart.

    added_items = total quantity copied; total_amount = value of the
    copied lines (unit_price * quantity each).
    """

    added_items: int
    total_amount: float
