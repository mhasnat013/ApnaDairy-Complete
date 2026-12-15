"""Staff (web-admin) schemas: order status changes, rider assignment, payment
verification, complaint responses, customer verification."""
from typing import Optional

from pydantic import BaseModel, Field


class StaffOrderStatusIn(BaseModel):
    status: str = Field(..., description="Target order status.")
    note: Optional[str] = Field(default=None, description="Optional staff note.")


class AssignRiderIn(BaseModel):
    rider_name: str
    rider_phone: str
    # App rider (rider_profiles.id) when staff picks a registered rider;
    # omitted for an external rider, who is then matched by phone.
    rider_id: Optional[str] = None
    vehicle_label: Optional[str] = None
    vehicle_plate: Optional[str] = None


class VerifyPaymentIn(BaseModel):
    verified: bool = False
    approved: bool | None = None
    payment_status: str | None = None
    note: Optional[str] = None


class RespondComplaintIn(BaseModel):
    text: str
    status: Optional[str] = Field(
        default=None, description="open | in_review | resolved | rejected"
    )


class VerifyCustomerIn(BaseModel):
    approved: bool
    rejection_reason: Optional[str] = None
    area_manager_id: Optional[str] = None


class VerifyRiderIn(BaseModel):
    approved: bool
    rejection_reason: Optional[str] = None


class PermanentReviewIn(BaseModel):
    rejection_reason: Optional[str] = None
