"""Rider/delivery tracking schemas: RiderInfo, DeliveryOut, MessageIn, RateIn."""
from typing import Any, Optional

from pydantic import BaseModel, Field

from app.schemas.rider_portal import RideStep


class RiderInfo(BaseModel):
    """Public rider card. Every field is nullable; when the rider is not
    assigned yet the router returns rider=None instead of fabricating one."""

    name: Optional[str] = None
    phone: Optional[str] = None
    rating: Optional[float] = None
    photo_path: Optional[str] = None
    vehicle_label: Optional[str] = None
    vehicle_plate: Optional[str] = None


class MessageIn(BaseModel):
    text: str = Field(..., min_length=1)


class LocationIn(BaseModel):
    """Live coordinates posted by the rider's device (staff-keyed)."""

    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


class RateIn(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None


class DeliveryOut(BaseModel):
    delivery_id: str
    order_id: str
    status: Optional[str] = None
    rider: Optional[RiderInfo] = None
    message: Optional[str] = None  # e.g. "Rider not assigned yet." when rider is None
    live: dict[str, Optional[float]] = {"latitude": None, "longitude": None}
    # Map pins for the customer track screen (rider v2 live map): shop
    # and customer-home coordinates, null when not stored — never
    # invented. Null after delivery (rule 2: location info ends).
    shop_latitude: Optional[float] = None
    shop_longitude: Optional[float] = None
    customer_latitude: Optional[float] = None
    customer_longitude: Optional[float] = None
    # Shop -> customer distance + fare (Rs 100 + Rs 10/km) and the live
    # rider -> customer straight-line distance; null when coordinates
    # are missing, never invented.
    distance_km: Optional[float] = None
    delivery_fee: Optional[float] = None
    rider_to_customer_distance_km: Optional[float] = None
    rider_to_shop_distance_km: Optional[float] = None
    delivery_timing: Optional[str] = None
    scheduled_date: Optional[str] = None
    scheduled_time_slot: Optional[str] = None
    scheduled_label: Optional[str] = None
    # Stamp of the latest live-location update (None until migration 09
    # adds customer_deliveries.updated_at); the app shows "updated HH:MM"
    # only when this is present.
    live_updated_at: Optional[str] = None
    # 4-digit delivery code issued at checkout for delivery orders
    # (SQL 15 customer_deliveries.delivery_code). The customer reads it
    # to the rider at the door; the rider must send it back with the
    # delivered status. None on orders placed before the code exists.
    delivery_code: Optional[str] = None
    messages: list[dict[str, Any]] = Field(default_factory=list)
    events: list[dict[str, Any]] = Field(default_factory=list)  # timeline
    # Full workflow steps + current step, derived from the delivery
    # status in rider_portal_service.delivery_steps (2026-12-09 rule 1).
    steps: list[RideStep] = Field(default_factory=list)
    current_step: str = "placed"
    # True once the order is delivered: the chat is closed and its
    # messages were deleted (2026-12-09 rule 3).
    chat_closed: bool = False
