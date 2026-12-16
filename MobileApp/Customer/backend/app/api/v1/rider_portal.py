""" /rider-portal — the rider role's own API (v4, third role).

Distinct from app/api/v1/rider.py, which is the CUSTOMER view of a
delivery (rider card, live location, chat, rating). This router is the
RIDER's side: profile/documents, available rides, the one-active-ride
lifecycle, live location from the rider's phone, and chat with the
customer. All state changes go through rider_portal_service, which
enforces one active ride server-side and mirrors status onto
customer_deliveries so the customer's tracking/chat screens keep working.

Auth: every endpoint validates the Supabase JWT server-side (same
validate_supabase_jwt as the other B2C routers) and resolves the rider
from rider_profiles.auth_user_id. The rider signs up through the existing
POST /auth/signup with role='rider'.

Two routers live here and share the service, so behaviour cannot drift:
- ``router`` (/rider-portal): the rider's portal surface — profile,
  documents, available/active/history rides, status, cancel, location,
  chat, performance, notifications.
- ``dispatch_router`` (/rider): the inDrive-style dispatch API —
  availability, incoming offers (accept/decline by order), current ride,
  the Foodpanda-style status flow, live location posts, live ride view.
  NOTE: /rider is also the prefix of app/api/v1/rider.py (the CUSTOMER
  view: /rider/order/{id}, /rider/deliveries/...). The sub-paths do not
  overlap, so both routers coexist.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile

from app.core.deps import require_staff
from app.core.security import validate_supabase_jwt
from app.db.supabase_client import get_mobile_client
from app.schemas.rider_portal import (
    AvailabilityIn,
    AvailableRideOut,
    LiveRideOut,
    RideCancelIn,
    RideLocationIn,
    RideMessageIn,
    RideOut,
    RiderDocumentOut,
    RiderMeOut,
    RiderNotificationOut,
    RiderPerformanceOut,
    RiderProfileOut,
    RiderProfileUpdate,
    RideStatusIn,
)
from app.services import rider_portal_service
from app.services import rider_service

router = APIRouter(prefix="/rider-portal", tags=["rider-portal"])


def get_current_rider(request: Request) -> dict:
    """Validate the Bearer token and return {auth_user_id, email}.

    Mirrors app/core/deps.py get_current_customer, but resolves the rider
    identity instead of a customer_profiles row: the profile row itself
    (rider_profiles) is looked up per-endpoint, because onboarding creates
    it after signup. Kept in this module so core/deps.py needs no edit.
    """
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Login required.")
    claims = validate_supabase_jwt(token)
    sub = claims.get("sub")
    if not sub:
        raise HTTPException(status_code=401, detail="Invalid login token.")
    return {"auth_user_id": sub, "email": claims.get("email")}


def _require_profile(rider: dict) -> dict:
    row = rider_portal_service.get_rider_by_auth(rider["auth_user_id"])
    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Rider profile not found. Complete onboarding first.",
        )
    if row.get("verification_status") not in ("approved", "submitted", "pending", "rejected"):
        raise HTTPException(status_code=403, detail="Rider account is not active.")
    return row


# ---------------------------------------------------------------- profile

@router.get("/me", response_model=RiderMeOut)
def me(rider: dict = Depends(get_current_rider)):
    return rider_portal_service.get_me(rider["auth_user_id"], rider.get("email"))


@router.put("/profile", response_model=RiderProfileOut)
def update_profile(
    payload: RiderProfileUpdate,
    rider: dict = Depends(get_current_rider),
):
    # A rider whose customer_profiles row exists with a non-rider role
    # cannot open a rider profile on the same account.
    client = get_mobile_client()
    existing = (
        client.table("customer_profiles")
        .select("role")
        .eq("auth_user_id", rider["auth_user_id"])
        .limit(1)
        .execute()
    )
    rows = existing.data or []
    if rows and rows[0].get("role") not in (None, "rider"):
        raise HTTPException(
            status_code=403, detail="This account is not a rider account."
        )
    return rider_portal_service.upsert_profile(
        rider["auth_user_id"],
        rider.get("email"),
        payload.model_dump(exclude_none=True),
    )


# -------------------------------------------------------------- documents

@router.get("/documents", response_model=list[RiderDocumentOut])
def list_documents(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    docs = {
        d.get("doc_type"): d.get("path")
        for d in rider_portal_service.list_documents(profile["id"])
    }
    return [
        {"doc_type": kind, "path": docs.get(kind)}
        for kind in rider_portal_service.DOC_TYPES
    ]


@router.post("/documents", response_model=RiderDocumentOut)
def upload_document(
    file: Annotated[UploadFile, File()],
    doc_type: Annotated[str, Form()],
    rider: dict = Depends(get_current_rider),
):
    profile = _require_profile(rider)
    try:
        contents = file.file.read()
        path = rider_portal_service.store_document(
            profile["id"], contents, file.filename or "document", doc_type
        )
    except HTTPException:
        raise
    except Exception as exc:
        if "not found" in str(exc).lower():
            raise HTTPException(
                status_code=503, detail="Document storage not configured yet."
            ) from exc
        raise HTTPException(status_code=500, detail="Document upload failed.") from exc
    return {"doc_type": doc_type, "path": path}


@router.post("/submit-verification")
def submit_verification(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    status = rider_portal_service.submit_verification(profile["id"])
    return {"status": status}


# ------------------------------------------------------------------- rides

@router.get("/rides/available", response_model=list[AvailableRideOut])
def available_rides(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    if profile.get("verification_status") != "approved":
        return []
    return rider_portal_service.list_available_rides()


@router.get("/rides/active", response_model=RideOut | None)
def active_ride(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    row = rider_portal_service.get_active_ride_row(profile["id"])
    if row is None:
        return None
    return rider_portal_service._ride_out(row)


@router.get("/rides", response_model=list[RideOut])
def ride_history(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    return rider_portal_service.list_rides(profile["id"])


@router.post("/rides/{delivery_id}/accept", response_model=RideOut)
def accept_ride(delivery_id: str, rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    if profile.get("verification_status") != "approved":
        raise HTTPException(
            status_code=403,
            detail="Your documents must be approved before you can accept rides.",
        )
    return rider_portal_service.accept_ride(profile, delivery_id)


@router.post("/rides/{ride_id}/status", response_model=RideOut)
def ride_status(
    ride_id: str,
    payload: RideStatusIn,
    rider: dict = Depends(get_current_rider),
):
    profile = _require_profile(rider)
    return rider_portal_service.update_ride_status(
        profile["id"],
        ride_id,
        payload.status,
        pickup_code=payload.pickup_code,
        delivery_code=payload.delivery_code,
        cancel_reason=payload.cancel_reason,
    )


@router.post("/rides/{ride_id}/cancel", response_model=RideOut)
def cancel_ride(
    ride_id: str,
    payload: RideCancelIn,
    rider: dict = Depends(get_current_rider),
):
    profile = _require_profile(rider)
    return rider_portal_service.cancel_ride(profile["id"], ride_id, payload.reason)


@router.post("/rides/{ride_id}/location")
def ride_location(
    ride_id: str,
    payload: RideLocationIn,
    rider: dict = Depends(get_current_rider),
):
    """Live coordinates from the rider's phone (same delivery row the
    customer tracking screen reads)."""
    profile = _require_profile(rider)
    rider_portal_service.post_location(
        profile["id"], ride_id, payload.latitude, payload.longitude
    )
    return {"ok": True}


# -------------------------------------------------------------------- chat

@router.get("/rides/{ride_id}/messages")
def ride_messages(ride_id: str, rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    row = rider_portal_service._get_ride(profile["id"], ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    try:
        delivery = rider_service.get_delivery_by_id(row.get("delivery_id") or "")
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        raise HTTPException(
            status_code=503, detail="Chat could not be loaded. Try again."
        ) from exc
    # Chat exists only on an active ride: delivered AND cancelled
    # purge it. Gate on ride + delivery status; delete leftovers.
    closed = str(row.get("status")) in rider_service.CHAT_CLOSED_STATUSES or (
        rider_service.chat_closed(delivery)
    )
    if closed:
        if delivery and delivery.get("messages"):
            rider_service.purge_delivery_chat(str(delivery.get("id")))
        return {"messages": [], "chat_closed": True, "closed": True}
    # Read receipts: opening the chat marks customer/manager messages read.
    if delivery and isinstance(delivery.get("messages"), list):
        changed = False
        for m in delivery["messages"]:
            if isinstance(m, dict) and (m.get("sender_role") or m.get("from")) != "rider" and not m.get("read_by_rider"):
                m["read_by_rider"] = True
                changed = True
        if changed:
            try:
                from app.db.supabase_client import get_mobile_client as _gmc
                _gmc().table("customer_deliveries").update(
                    {"messages": delivery["messages"]}
                ).eq("id", delivery.get("id")).execute()
            except Exception:  # noqa: BLE001 - receipts never break chat
                pass
    messages = delivery.get("messages") if delivery else None
    normalized = []
    for m in messages if isinstance(messages, list) else []:
        if isinstance(m, dict):
            out = dict(m)
            out["created_at"] = out.get("created_at") or out.get("at")
            normalized.append(out)
    info = {}
    try:
        info = rider_portal_service._order_info(row.get("order_id"))
    except Exception:  # noqa: BLE001 - header names are nice-to-have
        info = {}
    return {
        "messages": normalized,
        "chat_closed": False,
        "closed": False,
        "customer_name": info.get("customer_name"),
        "shop_name": info.get("shop_name"),
        "items_summary": info.get("items_summary"),
        "order_total": info.get("order_total"),
        "order_id": row.get("order_id"),
    }


@router.post("/rides/{ride_id}/messages")
def send_ride_message(
    ride_id: str,
    payload: RideMessageIn,
    rider: dict = Depends(get_current_rider),
):
    profile = _require_profile(rider)
    row = rider_portal_service._get_ride(profile["id"], ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if str(row.get("status")) in rider_service.CHAT_CLOSED_STATUSES:
        if row.get("delivery_id"):
            rider_service.purge_delivery_chat(str(row["delivery_id"]))
        raise HTTPException(
            status_code=410, detail="This chat is closed. The order is finished."
        )
    try:
        messages = rider_service.append_rider_message(
            row.get("delivery_id") or "", payload.text
        )
    except ValueError as exc:
        if str(exc) == "chat_closed":
            raise HTTPException(
                status_code=410,
                detail="This chat is closed. The order is finished.",
            )
        raise
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        raise HTTPException(
            status_code=503, detail="Message could not be sent. Try again."
        ) from exc
    if messages is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    normalized = []
    for m in messages:
        out = dict(m)
        out["created_at"] = out.get("created_at") or out.get("at")
        normalized.append(out)
    return {"messages": normalized}


# ------------------------------------------------------------- performance

@router.get("/performance", response_model=RiderPerformanceOut)
def performance(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    return rider_portal_service.get_performance(profile["id"])


@router.get("/notifications", response_model=list[RiderNotificationOut])
def notifications(rider: dict = Depends(get_current_rider)):
    profile = _require_profile(rider)
    return [
        {"id": n["id"], "ride_id": n["ride_id"], "order_id": n["order_id"],
         "type": n["type"], "title": n["title"], "message": n["message"],
         "created_at": n["created_at"]}
        for n in rider_portal_service.list_notifications(profile["id"])
    ]


# ------------------------------------------- dispatch (/rider, inDrive) ----

dispatch_router = APIRouter(prefix="/rider", tags=["rider-dispatch"])


@dispatch_router.post("/availability", response_model=RiderProfileOut)
def set_availability(
    payload: AvailabilityIn,
    rider: dict = Depends(get_current_rider),
):
    """Go online/offline for dispatch. Going online needs a valid phone
    + WhatsApp on the profile (422 otherwise)."""
    profile = _require_profile(rider)
    return rider_portal_service.set_availability(profile, payload.online)


@dispatch_router.get("/incoming", response_model=list[AvailableRideOut])
def incoming_rides(rider: dict = Depends(get_current_rider)):
    """Unassigned delivery orders broadcast to this rider — only while
    the rider is approved AND online, and never an offer they declined
    or a pickup order."""
    profile = _require_profile(rider)
    if profile.get("verification_status") != "approved":
        return []
    if not profile.get("is_online"):
        return []
    return rider_portal_service.list_available_rides(profile["id"])


@dispatch_router.post("/incoming/{order_id}/accept", response_model=RideOut)
def accept_incoming(order_id: str, rider: dict = Depends(get_current_rider)):
    """Atomically claim an incoming delivery order (one rider wins;
    the rest get 409 already-taken) and create the ride. 409 while the
    rider already has an active ride."""
    profile = _require_profile(rider)
    if profile.get("verification_status") != "approved":
        raise HTTPException(
            status_code=403,
            detail="Your documents must be approved before you can accept rides.",
        )
    return rider_portal_service.accept_ride_by_order(profile, order_id)


@dispatch_router.post("/incoming/{order_id}/decline")
def decline_incoming(order_id: str, rider: dict = Depends(get_current_rider)):
    """Decline an incoming offer — it stops showing to this rider only."""
    profile = _require_profile(rider)
    return rider_portal_service.decline_offer(profile["id"], order_id)


@dispatch_router.get("/current", response_model=RideOut | None)
def current_ride(rider: dict = Depends(get_current_rider)):
    """The rider's active ride, or null."""
    profile = _require_profile(rider)
    row = rider_portal_service.get_active_ride_row(profile["id"])
    if row is None:
        return None
    return rider_portal_service._ride_out(row)


@dispatch_router.post("/rides/{ride_id}/status", response_model=RideOut)
def dispatch_ride_status(
    ride_id: str,
    payload: RideStatusIn,
    rider: dict = Depends(get_current_rider),
):
    """Foodpanda-style flow: accepted -> picked_up -> on_the_way ->
    delivered; cancelled only before pickup, with a reason. Delivered
    needs the customer's 4-digit delivery code when the delivery has
    one. Every transition notifies the customer and mirrors
    picked_up/delivered onto the web shop_orders row."""
    profile = _require_profile(rider)
    return rider_portal_service.update_ride_status(
        profile["id"],
        ride_id,
        payload.status,
        pickup_code=payload.pickup_code,
        delivery_code=payload.delivery_code,
        cancel_reason=payload.cancel_reason,
    )


@dispatch_router.post("/rides/{ride_id}/location")
def dispatch_ride_location(
    ride_id: str,
    payload: RideLocationIn,
    rider: dict = Depends(get_current_rider),
):
    """Live coordinates from the rider's phone during an active ride
    (same store as /rider-portal/rides/{ride_id}/location; the stamp is
    location_updated_at, SQL 14)."""
    profile = _require_profile(rider)
    rider_portal_service.post_location(
        profile["id"], ride_id, payload.latitude, payload.longitude
    )
    return {"ok": True}


def get_live_ride_caller(request: Request) -> dict:
    """Resolve who is asking for a live ride: rider JWT, customer JWT,
    or staff key — in that order. A Bearer token is validated as a
    Supabase JWT and then matched to a rider_profiles row first, then a
    customer_profiles row; without a token, a valid X-Staff-Key is
    accepted (same require_staff as the other /staff reads)."""
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if token:
        claims = validate_supabase_jwt(token)
        sub = claims.get("sub")
        if not sub:
            raise HTTPException(status_code=401, detail="Invalid login token.")
        client = get_mobile_client()
        prof = (
            client.table("rider_profiles")
            .select("id")
            .eq("auth_user_id", sub)
            .limit(1)
            .execute()
        )
        rows = prof.data or []
        if rows:
            return {"kind": "rider", "rider_id": rows[0]["id"]}
        cust = (
            client.table("customer_profiles")
            .select("id")
            .eq("auth_user_id", sub)
            .limit(1)
            .execute()
        )
        crows = cust.data or []
        if crows:
            return {"kind": "customer", "customer_id": crows[0]["id"]}
        raise HTTPException(
            status_code=403,
            detail="No rider or customer profile for this account.",
        )
    if request.headers.get("x-staff-key"):
        require_staff(request)
        return {"kind": "staff"}
    raise HTTPException(status_code=401, detail="Login required.")


@dispatch_router.get("/rides/{ride_id}/live", response_model=LiveRideOut)
def dispatch_ride_live(ride_id: str, caller: dict = Depends(get_live_ride_caller)):
    """Ride + live positions for the track screens: rider lat/lng +
    freshness stamp, customer lat/lng where the order has them. Nulls
    are returned honestly when nothing is posted/stored yet — and rider
    coordinates are null once the ride is delivered (rider info ends
    on completion, 2026-12-09 rule 2).

    Who can read it (2026-12-09 rule 4 — was rider-auth only):
    - the rider who owns the ride (Supabase JWT, rider profile),
    - the customer who owns the order (Supabase JWT, customer profile),
    - staff/manager (X-Staff-Key header, same pattern as
      GET /staff/unassigned-deliveries). The manager web detail
      (ShopOrderDetail RiderSection) must send the X-Staff-Key header.
    """
    if caller["kind"] == "rider":
        return rider_portal_service.get_live_ride(caller["rider_id"], ride_id)
    if caller["kind"] == "customer":
        return rider_portal_service.get_live_ride_for_customer(
            ride_id, caller["customer_id"]
        )
    return rider_portal_service.get_live_ride_for_staff(ride_id)
