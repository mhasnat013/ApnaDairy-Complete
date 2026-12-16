"""Rider-portal schemas (pydantic v2): rider profile, documents, rides.

The rider is the third role (v4). A rider signs up through the existing
POST /auth/signup with role='rider' (SignupIn Literal must allow it —
coordinator edit, see report); everything rider-specific lives here.
"""
from typing import Literal, Optional

from pydantic import BaseModel, Field


class RiderProfileUpdate(BaseModel):
    """PUT /rider-portal/profile body. All fields optional; only the
    fields sent are changed. WhatsApp + phone are validated server-side
    (Pakistani 03XXXXXXXXX) when present."""

    full_name: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=20)
    whatsapp_number: Optional[str] = Field(default=None, max_length=20)
    bike_model: Optional[str] = Field(default=None, max_length=100)
    bike_plate: Optional[str] = Field(default=None, max_length=30)
    city: Optional[str] = Field(default=None, max_length=100)


class RiderProfileOut(BaseModel):
    id: str
    full_name: Optional[str] = None
    phone: Optional[str] = None
    whatsapp_number: Optional[str] = None
    email: Optional[str] = None
    bike_model: Optional[str] = None
    bike_plate: Optional[str] = None
    city: Optional[str] = None
    verification_status: str = "pending"
    rejection_reason: Optional[str] = None
    # inDrive dispatch: only online riders are offered deliveries
    # (POST /rider/availability; SQL 15 rider_profiles.is_online).
    is_online: bool = False
    # Uploaded selfie (rider_documents) as signed URL — profile/drawer photo.
    photo_url: Optional[str] = None


class AvailabilityIn(BaseModel):
    """POST /rider/availability body: go online/offline for dispatch."""

    online: bool


class RiderMeOut(BaseModel):
    user_id: str
    email: Optional[str] = None
    rider_profile: Optional[RiderProfileOut] = None
    verification_status: str = "pending"
    has_active_ride: bool = False


class RiderDocumentOut(BaseModel):
    doc_type: str
    path: Optional[str] = None


RiderDocType = Literal[
    "bike_front",
    "bike_back",
    "bike_copy_front",
    "bike_copy_back",
    "cnic_front",
    "cnic_back",
    "selfie",
]


class RideStep(BaseModel):
    """One step of the ride workflow (2026-12-09 rule 1): the full
    placed -> accepted -> picked_up -> on_the_way -> delivered chain,
    plus cancelled when the ride was cancelled. The frontend marks the
    step whose key == RideOut.current_step."""

    key: str
    label: str


class RideOut(BaseModel):
    id: str
    order_id: Optional[str] = None
    delivery_id: Optional[str] = None
    status: str
    # Full workflow steps + current step, derived from the ride status
    # in rider_portal_service.ride_steps (never stored).
    steps: list[RideStep] = Field(default_factory=list)
    current_step: str = "placed"
    customer_name: Optional[str] = None
    last_message: Optional[str] = None
    last_message_at: Optional[str] = None
    last_message_from: Optional[str] = None
    last_message_read: bool = False
    customer_phone: Optional[str] = None
    shop_name: Optional[str] = None
    pickup_address: Optional[str] = None
    pickup_latitude: Optional[float] = None
    pickup_longitude: Optional[float] = None
    delivery_address: Optional[str] = None
    customer_latitude: Optional[float] = None
    customer_longitude: Optional[float] = None
    total_amount: float = 0
    payment_method: Optional[str] = None
    # Rider v2: shop->customer distance + the variable delivery fee for
    # this ride (server-computed at checkout, SQL 13 columns). The
    # rider's earnings for the ride ARE the delivery fee; `earnings`
    # is the same value under the name the rider screens use. Null
    # when the fee could not be calculated (coordinates missing).
    distance_km: Optional[float] = None
    delivery_fee: Optional[float] = None
    earnings: Optional[float] = None
    ride_fare: Optional[float] = None
    # Live straight-line distances from the rider's last GPS fix
    # (display only; fare stays shop -> customer Rs 100 + Rs 10/km).
    rider_to_shop_distance_km: Optional[float] = None
    rider_to_customer_distance_km: Optional[float] = None
    # Scheduled delivery date/time chosen by the customer, if any.
    delivery_timing: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time_slot: Optional[str] = None
    scheduled_label: Optional[str] = None
    order_total: float = 0
    is_cod: bool = False
    cash_to_collect: float = 0
    items_summary: Optional[str] = None
    item_image_url: Optional[str] = None
    live_latitude: Optional[float] = None
    live_longitude: Optional[float] = None
    live_updated_at: Optional[str] = None
    created_at: Optional[str] = None
    accepted_at: Optional[str] = None
    picked_up_at: Optional[str] = None
    delivered_at: Optional[str] = None
    cancelled_at: Optional[str] = None
    cancel_reason: Optional[str] = None


class AvailableRideOut(BaseModel):
    """One unassigned delivery offer (GET /rider-portal/rides/available
    and GET /rider/incoming). distance_km / delivery_fee come from the
    order's SQL 13 fulfilment columns; items_summary is a short
    "Product x2, ..." line built from customer_order_items."""

    delivery_id: str
    order_id: Optional[str] = None
    order_number: Optional[int] = None
    customer_name: Optional[str] = None
    shop_name: Optional[str] = None
    pickup_address: Optional[str] = None
    pickup_latitude: Optional[float] = None
    pickup_longitude: Optional[float] = None
    delivery_address: Optional[str] = None
    customer_latitude: Optional[float] = None
    customer_longitude: Optional[float] = None
    drop_address: Optional[str] = None  # alias of delivery_address
    distance_km: Optional[float] = None
    delivery_fee: Optional[float] = None
    delivery_timing: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time_slot: Optional[str] = None
    scheduled_label: Optional[str] = None
    # Rider earnings for accepting this offer = the delivery fee.
    earnings: Optional[float] = None
    ride_fare: Optional[float] = None
    order_total: float = 0
    is_cod: bool = False
    cash_to_collect: float = 0
    items_summary: Optional[str] = None
    item_image_url: Optional[str] = None
    total_amount: float = 0
    payment_method: Optional[str] = None
    created_at: Optional[str] = None


class LiveRideOut(BaseModel):
    """GET /rider/rides/{ride_id}/live: the ride plus live positions.

    Rider coordinates are null until the rider's phone posts its first
    fix; customer coordinates are null when the order's address has none
    stored — never invented."""

    ride: RideOut
    rider_latitude: Optional[float] = None
    rider_longitude: Optional[float] = None
    rider_updated_at: Optional[str] = None
    customer_latitude: Optional[float] = None
    customer_longitude: Optional[float] = None


class RideStatusIn(BaseModel):
    """POST /rider/rides/{ride_id}/status (and the /rider-portal twin).

    accepted -> picked_up -> on_the_way -> delivered; cancelled only
    from accepted, with a reason. delivered requires delivery_code when
    the delivery row carries one (4-digit code issued at checkout)."""

    status: Literal["picked_up", "on_the_way", "delivered", "cancelled"]
    # Manager's random 4-digit pickup code, entered by rider at shop.
    pickup_code: Optional[str] = None
    # Customer's separate random 4-digit delivery code, entered at door.
    delivery_code: Optional[str] = None
    cancel_reason: Optional[str] = None


class RideCancelIn(BaseModel):
    reason: Optional[str] = None


class RideLocationIn(BaseModel):
    """Live coordinates from the rider's own phone."""

    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


class RideMessageIn(BaseModel):
    text: str = Field(..., min_length=1)


class RiderPerformanceOut(BaseModel):
    delivered_count: int = 0
    active_count: int = 0
    cancelled_count: int = 0
    available_count: int = 0
    # Sum of real order totals on delivered rides (goods value, not pay).
    delivered_order_value: float = 0
    # Rider v2 earnings: sum of the delivery_fee on delivered rides —
    # the rider earns the delivery fee per ride. Rides whose fee could
    # not be calculated (null) contribute 0; no fee is ever invented.
    total_earnings: float = 0


class RiderNotificationOut(BaseModel):
    id: str
    ride_id: Optional[str] = None
    order_id: Optional[str] = None
    type: str
    title: str
    message: str
    created_at: Optional[str] = None
