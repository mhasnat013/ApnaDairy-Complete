"""Pydantic schemas for the /notifications endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

NotificationKind = Literal[
    "order", "payment", "complaint", "delivery", "ride", "promo",
    "verification", "subscription", "general",
]


class NotificationOut(BaseModel):
    id: str
    customer_id: str
    title: str
    body: str | None = None
    kind: NotificationKind
    is_read: bool = False
    created_at: datetime | None = None


class NotificationListOut(BaseModel):
    items: list[NotificationOut]
    unread_count: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)


class ReadAllOut(BaseModel):
    marked: int = Field(ge=0)


class DeleteOut(BaseModel):
    deleted: bool = True


class PushTokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=512)
    platform: Literal["android", "ios"] = "android"


class PushTokenOut(BaseModel):
    registered: bool = True
    role: str = "customer"


class PromoOut(BaseModel):
    recipients: int = Field(ge=0)
    notified: int = Field(ge=0)
