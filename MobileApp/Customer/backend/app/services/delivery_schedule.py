"""Scheduled-delivery + live-distance fields shared by every surface.

One source of truth so customer, rider and area-manager web all show the
same date/time and distances for an order:

- Schedule is stored structured in the checkout JSON at order time
  (delivery_timing / scheduled_date / scheduled_time_slot). Orders placed
  before that only carry it inside the human note
  ("Delivery: Scheduled — Thu 18 Dec, 9 AM – 12 PM"), so the note is
  parsed as a fallback — the real chosen date/time is shown, never a
  guessed one. No schedule anywhere -> all fields None.
- Distances are straight-line (haversine) kilometres, rounded to 1dp,
  computed only from real stored/live coordinates. The fare distance
  (shop -> customer) stays the server quote in pricing_service
  (Rs 100 base + Rs 10/km); live rider distances are display-only.
"""
from __future__ import annotations

import math
import re
from datetime import date
from typing import Any, Optional

_SCHEDULED_NOTE = re.compile(
    r"Delivery:\s*Scheduled\s*[—-]\s*([^,|]+?)\s*,\s*([^|]+?)\s*(?:\||$)",
    re.IGNORECASE,
)
_FAST_NOTE = re.compile(r"Delivery:\s*Fast", re.IGNORECASE)
_NOW_NOTE = re.compile(r"Delivery:\s*Now", re.IGNORECASE)


def _clean(value: Any) -> Optional[str]:
    text = str(value).strip() if value is not None else ""
    return text or None


def scheduled_label(scheduled_date: Optional[str], slot: Optional[str]) -> Optional[str]:
    """'Thu 18 Dec 2026 · 9 AM – 12 PM' from an ISO date + slot."""
    if not scheduled_date and not slot:
        return None
    day = scheduled_date
    if scheduled_date:
        try:
            day = date.fromisoformat(str(scheduled_date)[:10]).strftime("%a %d %b %Y")
        except ValueError:
            day = scheduled_date
    return " · ".join(part for part in (day, slot) if part) or None


def schedule_fields(checkout: Any, note: Any = None) -> dict[str, Optional[str]]:
    """delivery_timing / scheduled_date / scheduled_time_slot /
    scheduled_label for one order, from checkout JSON or legacy note."""
    data = checkout if isinstance(checkout, dict) else {}
    timing = _clean(data.get("delivery_timing"))
    sdate = _clean(data.get("scheduled_date"))
    slot = _clean(data.get("scheduled_time_slot"))
    label = _clean(data.get("scheduled_label"))
    text = _clean(note) or _clean(data.get("note")) or ""
    if timing is None and text:
        match = _SCHEDULED_NOTE.search(text)
        if match:
            timing = "schedule"
            label = label or f"{match.group(1).strip()} · {match.group(2).strip()}"
            slot = slot or match.group(2).strip()
        elif _FAST_NOTE.search(text):
            timing = "fast"
        elif _NOW_NOTE.search(text):
            timing = "now"
    if timing == "schedule":
        label = label or scheduled_label(sdate, slot)
    else:
        sdate = slot = label = None
    return {
        "delivery_timing": timing,
        "scheduled_date": sdate,
        "scheduled_time_slot": slot,
        "scheduled_label": label,
    }


def _coord(lat: Any, lng: Any) -> Optional[tuple[float, float]]:
    try:
        lat_f, lng_f = float(lat), float(lng)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat_f) and math.isfinite(lng_f)):
        return None
    if not (-90 <= lat_f <= 90 and -180 <= lng_f <= 180):
        return None
    return lat_f, lng_f


def distance_km(
    from_lat: Any, from_lng: Any, to_lat: Any, to_lng: Any
) -> Optional[float]:
    """Straight-line km between two real points; None if either missing."""
    start, end = _coord(from_lat, from_lng), _coord(to_lat, to_lng)
    if start is None or end is None:
        return None
    from app.services import pricing_service

    return round(pricing_service.haversine_km(*start, *end), 1)
