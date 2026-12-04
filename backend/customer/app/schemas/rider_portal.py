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


class RideOut(BaseModel):
    id: str
    order_id: Optional[str] = None
    delivery_id: Optional[str] = None
    status: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    pickup_address: Optional[str] = None
    delivery_address: Optional[str] = None
    total_amount: float = 0
    payment_method: Optional[str] = None
    live_latitude: Optional[float] = None
    live_longitude: Optional[float] = None
    live_updated_at: Optional[str] = None
    created_at: Optional[str] = None
    accepted_at: Optional[str] = None
    picked_up_at: Optional[str] = None
    delivered_at: Optional[str] = None


class AvailableRideOut(BaseModel):
    delivery_id: str
    order_id: Optional[str] = None
    customer_name: Optional[str] = None
    pickup_address: Optional[str] = None
    delivery_address: Optional[str] = None
    total_amount: float = 0
    payment_method: Optional[str] = None
    created_at: Optional[str] = None


class RideStatusIn(BaseModel):
    status: Literal["picked_up", "delivered"]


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
    # Sum of real order totals on delivered rides. NOT rider pay: no rider
    # payout/commission rule exists yet, so no earnings figure is returned.
    delivered_order_value: float = 0


class RiderNotificationOut(BaseModel):
    id: str
    ride_id: Optional[str] = None
    order_id: Optional[str] = None
    type: str
    title: str
    message: str
    created_at: Optional[str] = None
