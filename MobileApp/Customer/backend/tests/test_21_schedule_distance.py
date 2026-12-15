"""Slice B: scheduled delivery + live distances.

Structured schedule at checkout, legacy note parsing, straight-line
live distances from real coordinates only, fare Rs 100 + Rs 10/km.
"""
from app.services import delivery_schedule, pricing_service


def test_structured_schedule_label():
    fields = delivery_schedule.schedule_fields({
        "delivery_timing": "schedule",
        "scheduled_date": "2026-12-18",
        "scheduled_time_slot": "9 AM – 12 PM",
    })
    assert fields["delivery_timing"] == "schedule"
    assert fields["scheduled_date"] == "2026-12-18"
    assert fields["scheduled_time_slot"] == "9 AM – 12 PM"
    assert fields["scheduled_label"] == "Fri 18 Dec 2026 · 9 AM – 12 PM"


def test_legacy_note_schedule_parsed():
    fields = delivery_schedule.schedule_fields({
        "note": "Fulfilment: Delivery — 5.0 km, fee Rs 150 | "
                "Delivery: Scheduled — Thu 18 Dec, 3 PM – 6 PM",
    })
    assert fields["delivery_timing"] == "schedule"
    assert fields["scheduled_time_slot"] == "3 PM – 6 PM"
    assert fields["scheduled_label"] == "Thu 18 Dec · 3 PM – 6 PM"


def test_no_schedule_is_null_not_invented():
    fields = delivery_schedule.schedule_fields({"note": "Delivery: Now (immediate)"})
    assert fields["delivery_timing"] == "now"
    assert fields["scheduled_date"] is None
    assert fields["scheduled_label"] is None
    assert delivery_schedule.schedule_fields({})["delivery_timing"] is None


def test_live_distance_real_coords_only():
    # ~1.1 km apart in Islamabad; missing pin -> None, never guessed.
    km = delivery_schedule.distance_km(33.6844, 73.0479, 33.6944, 73.0479)
    assert km is not None and 1.0 <= km <= 1.2
    assert delivery_schedule.distance_km(None, None, 33.69, 73.04) is None
    assert delivery_schedule.distance_km(999, 73.04, 33.69, 73.04) is None


def test_fare_formula_unchanged():
    assert pricing_service.BASE_FARE_RS == 100
    assert pricing_service.delivery_fee_for_distance(0) == 100
    assert pricing_service.delivery_fee_for_distance(5) == 150
