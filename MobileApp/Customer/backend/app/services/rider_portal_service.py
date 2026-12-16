"""Rider-portal data access for the B2C customer backend.

Binds to the real MOBILE Supabase project (service-role client, same as
the other B2C services). New tables come from migration
database/customer/11_rider_tables.sql (NOT applied here — stage only):
    rider_profiles, rider_documents, rides.
Existing tables read (defensively — column names are read with .get, so
an order row missing an address/total degrades to null/0, never a crash):
    customer_deliveries (unassigned offers + live location + chat thread),
    customer_orders (totals, payment method, addresses),
    customer_profiles (customer name/phone for the rider's screens).

One active ride is enforced here, not just in the app: accept fails while
the rider has an accepted/picked-up/on_the_way ride, and every status
change checks the ride belongs to the rider and follows accepted ->
picked_up -> on_the_way -> delivered (cancel only from accepted, with a
reason). The accept claim is atomic: the delivery UPDATE only matches
while rider_id IS NULL, so exactly one rider wins a race.
"""
from datetime import datetime, timezone
import logging
import re
from typing import Any, Optional

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client, get_web_client
from app.services import delivery_schedule, pricing_service, rider_service
from app.services import push_service
from app.services.order_service import _sync_mirror_status, customer_order_number

logger = logging.getLogger(__name__)

_PROFILES = "rider_profiles"
_DOCUMENTS = "rider_documents"
_RIDES = "rides"
_DELIVERIES = "customer_deliveries"
_ORDERS = "customer_orders"
_CUSTOMERS = "customer_profiles"
_NOTIFICATIONS = "customer_notifications"
_DECLINES = "rider_offer_declines"  # SQL 15: offers a rider declined
_ADDRESSES = "customer_addresses"
_ITEMS = "customer_order_items"

BUCKET = "rider-documents"  # private bucket; create in Supabase Storage first
MAX_UPLOAD_BYTES = 5 * 1024 * 1024

DOC_TYPES = {
    "bike_front",
    "bike_back",
    "bike_copy_front",
    "bike_copy_back",
    "cnic_front",
    "cnic_back",
    "selfie",
}

ACTIVE_STATUSES = ("accepted", "picked_up", "on_the_way")
# Delivery-row states that are still offerable to riders. NOTE: these
# must never be sent to PostgREST as a status=in.(...) filter — the
# customer_deliveries.status column does not accept every value here
# (accepted/preparing are ORDER statuses), and Postgres rejects the
# whole query for an invalid enum value, which 500s every caller
# (performance, incoming, staff board). Filter in Python instead.
OFFER_STATUSES = ("pending", "accepted", "preparing", "dispatched")
_PHONE_RE = re.compile(r"^03\d{9}$")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _as_list(value: Any) -> list[dict[str, Any]]:
    return value if isinstance(value, list) else []


def _offer_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rows still in a dispatchable state (see OFFER_STATUSES note)."""
    return [r for r in rows if r.get("status") in OFFER_STATUSES]


def _checkout_dict(row: dict[str, Any]) -> dict[str, Any]:
    """customer_checkout JSON as a dict; {} for null/non-dict legacy rows."""
    value = row.get("customer_checkout")
    return value if isinstance(value, dict) else {}


def _as_float(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _as_float_or_none(value: Any) -> Optional[float]:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _valid_pk_phone(value: str) -> bool:
    return bool(_PHONE_RE.match(re.sub(r"\D", "", value)))


# ------------------------------------------------------- dispatch helpers

def _order_row(order_id: Optional[str]) -> dict[str, Any]:
    """Raw customer_orders row, or {} when missing. Read defensively."""
    if not order_id:
        return {}
    client = get_mobile_client()
    resp = (
        client.table(_ORDERS).select("*").eq("id", order_id).limit(1).execute()
    )
    rows = resp.data or []
    return rows[0] if rows else {}


# ---------------------------------------------------------------- profiles

def get_rider_by_auth(auth_user_id: str) -> Optional[dict[str, Any]]:
    """rider_profiles row for the auth user, or None (onboarding not done)."""
    client = get_mobile_client()
    resp = (
        client.table(_PROFILES)
        .select("*")
        .eq("auth_user_id", auth_user_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def _require_rider(auth_user_id: str) -> dict[str, Any]:
    row = get_rider_by_auth(auth_user_id)
    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Rider profile not found. Complete onboarding first.",
        )
    return row


def upsert_profile(
    auth_user_id: str, email: Optional[str], data: dict[str, Any]
) -> dict[str, Any]:
    """Create the rider_profiles row on first save, update it afterwards.
    WhatsApp + phone are compulsory for going online; both are validated
    here (the app validates too, but the server is the authority)."""
    for key in ("phone", "whatsapp_number"):
        value = data.get(key)
        if value is not None and not _valid_pk_phone(str(value)):
            raise HTTPException(
                status_code=422,
                detail=f"Enter a valid {key.replace('_', ' ')} (03XXXXXXXXX).",
            )
    client = get_mobile_client()
    existing = get_rider_by_auth(auth_user_id)
    clean = {k: v for k, v in data.items() if v is not None}
    try:
        if existing is None:
            row = {"auth_user_id": auth_user_id, "email": email, **clean}
            resp = client.table(_PROFILES).insert(row).execute()
            rows = resp.data or []
            if not rows:
                raise HTTPException(status_code=500, detail="Could not save the rider profile.")
            return rows[0]
        resp = (
            client.table(_PROFILES)
            .update({**clean, "updated_at": _now_iso()})
            .eq("id", existing["id"])
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        logger.warning("rider profile save failed for %s: %s", auth_user_id, exc)
        raise HTTPException(
            status_code=500, detail="Could not save the rider profile."
        ) from exc
    rows = resp.data or []
    return rows[0] if rows else existing



def _with_photo(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Attach photo_url = signed URL of the rider's uploaded selfie
    document, so profile/drawer/chat show their real picture."""
    if not row or row.get("photo_url"):
        return row
    try:
        docs = list_documents(str(row["id"]))
        selfie = next((d for d in docs if d.get("doc_type") == "selfie"), None)
        path = (selfie or {}).get("path")
        if path:
            signed = get_mobile_client().storage.from_(BUCKET).create_signed_url(path, 60 * 60 * 24 * 7)
            url = signed.get("signedURL") or signed.get("signed_url") if isinstance(signed, dict) else None
            if url:
                row = {**row, "photo_url": url}
    except Exception as exc:  # noqa: BLE001 - photo is nice-to-have
        logger.warning("rider photo lookup failed: %s", exc)
    return row

def get_me(auth_user_id: str, email: Optional[str]) -> dict[str, Any]:
    row = get_rider_by_auth(auth_user_id)
    active = get_active_ride_row(row["id"]) if row else None
    return {
        "user_id": auth_user_id,
        "email": email,
        "rider_profile": _with_photo(row),
        "verification_status": (row or {}).get("verification_status", "pending"),
        "has_active_ride": active is not None,
    }


def set_availability(rider: dict[str, Any], online: bool) -> dict[str, Any]:
    """Go online/offline for inDrive-style dispatch (SQL 15
    rider_profiles.is_online). Going online needs a valid phone +
    WhatsApp — the same compulsory pair as onboarding. Verification is
    NOT gated here: an unapproved rider can toggle online, but the
    incoming list stays empty until approval (see list_available_rides).
    503 while migration 15 has not been applied yet."""
    if online:
        for key, label in (("phone", "phone"), ("whatsapp_number", "WhatsApp")):
            value = rider.get(key)
            if not value or not _valid_pk_phone(str(value)):
                raise HTTPException(
                    status_code=422,
                    detail=f"Add a valid {label} number (03XXXXXXXXX) before going online.",
                )
    client = get_mobile_client()
    try:
        resp = (
            client.table(_PROFILES)
            .update({"is_online": bool(online), "updated_at": _now_iso()})
            .eq("id", rider["id"])
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Rider dispatch is not set up yet. Try again later.",
        ) from exc
    rows = resp.data or []
    return rows[0] if rows else {**rider, "is_online": bool(online)}


def items_summary(order_id: Optional[str]) -> Optional[str]:
    """Short "Fresh Milk x2, Desi Ghee x1" line for the incoming offer.
    None when the order has no readable lines — never guessed."""
    if not order_id:
        return None
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ITEMS)
            .select("product_name,quantity")
            .eq("order_id", order_id)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - summary is nice-to-have only
        logger.warning("items summary failed for order %s: %s", order_id, exc)
        return None
    parts = []
    for r in resp.data or []:
        name = (r.get("product_name") or "").strip()
        if not name:
            continue
        parts.append(f"{name} x{r.get('quantity') or 1}")
    return ", ".join(parts) if parts else None


def _customer_coords(order_id: Optional[str]) -> tuple[Optional[float], Optional[float]]:
    """Customer home coordinates for the live view: the order's address
    row first, then the checkout address snapshot. (None, None) when
    neither stores coordinates — never invented."""
    try:
        row = _order_row(order_id)
    except Exception as exc:  # noqa: BLE001 - coordinates are best-effort
        logger.warning("customer coords order lookup failed for %s: %s", order_id, exc)
        return None, None
    if not row:
        return None, None
    address_id = row.get("address_id")
    if address_id:
        try:
            client = get_mobile_client()
            resp = (
                client.table(_ADDRESSES)
                .select("latitude,longitude")
                .eq("id", address_id)
                .limit(1)
                .execute()
            )
            rows = resp.data or []
            if rows:
                lat = _as_float_or_none(rows[0].get("latitude"))
                lng = _as_float_or_none(rows[0].get("longitude"))
                if lat is not None and lng is not None:
                    return lat, lng
        except Exception as exc:  # noqa: BLE001 - coordinates are best-effort
            logger.warning("customer coords lookup failed for %s: %s", order_id, exc)
    snapshot = _checkout_dict(row)
    addr = snapshot.get("address_snapshot") or {}
    lat = _as_float_or_none(addr.get("latitude"))
    lng = _as_float_or_none(addr.get("longitude"))
    if lat is None or lng is None:
        # Pin the fee was quoted to at checkout (device pin when the
        # saved address had none) — same point the customer chose.
        lat = _as_float_or_none(snapshot.get("delivery_latitude"))
        lng = _as_float_or_none(snapshot.get("delivery_longitude"))
    return lat, lng


def delivery_map_coords(order_id: Optional[str]) -> dict[str, Optional[float]]:
    """Shop + customer-home coordinates for the customer track map.

    Fail-open: any lookup problem returns nulls (the app then shows the
    rider pin only) — coordinates are never invented."""
    out: dict[str, Optional[float]] = {
        "shop_latitude": None,
        "shop_longitude": None,
        "customer_latitude": None,
        "customer_longitude": None,
    }
    try:
        cust_lat, cust_lng = _customer_coords(order_id)
        out["customer_latitude"] = cust_lat
        out["customer_longitude"] = cust_lng
        # customer_orders carries area_manager_id (there is no
        # manager_id column — reading it always gave None, so the shop
        # pin never showed on the track map).
        manager_id = _order_row(order_id).get("area_manager_id")
        if manager_id:
            from app.services import pricing_service

            shop = pricing_service.shop_coordinates(str(manager_id))
            if shop:
                out["shop_latitude"], out["shop_longitude"] = shop
    except Exception as exc:  # noqa: BLE001 - map pins are best-effort
        logger.warning("delivery map coords lookup failed for %s: %s", order_id, exc)
    return out


def order_delivery_fields(order_id: Optional[str]) -> dict[str, Any]:
    """Distance/fee/schedule for the customer track payload, from the
    same _order_info the rider sees — one truth on every surface."""
    info = _order_info(order_id)
    return {
        "distance_km": info.get("distance_km"),
        "delivery_fee": info.get("delivery_fee"),
        "delivery_timing": info.get("delivery_timing"),
        "scheduled_date": info.get("scheduled_date"),
        "scheduled_time_slot": info.get("scheduled_time_slot"),
        "scheduled_label": info.get("scheduled_label"),
    }


def _declined_delivery_ids(rider_id: str) -> set[str]:
    """Delivery ids this rider declined (SQL 15 rider_offer_declines).
    Fail-open: a missing table just means no filtering yet."""
    try:
        client = get_mobile_client()
        resp = (
            client.table(_DECLINES)
            .select("delivery_id")
            .eq("rider_id", rider_id)
            .execute()
        )
        return {str(r.get("delivery_id")) for r in (resp.data or []) if r.get("delivery_id")}
    except Exception as exc:  # noqa: BLE001 - declines are best-effort
        logger.warning("declines lookup failed for rider %s: %s", rider_id, exc)
        return set()


# --------------------------------------------------------------- documents

def list_documents(rider_id: str) -> list[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_DOCUMENTS)
        .select("doc_type,path")
        .eq("rider_id", rider_id)
        .execute()
    )
    return resp.data or []


def store_document(
    rider_id: str, contents: bytes, filename: str, doc_type: str
) -> str:
    """Store one photo in the rider-documents bucket + upsert its row."""
    if doc_type not in DOC_TYPES:
        raise HTTPException(status_code=422, detail="Unknown document type.")
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413, detail="This photo is too large (max 5 MB)."
        )
    path = f"{rider_id}/{doc_type}.jpg"
    client = get_mobile_client()
    try:
        client.storage.from_(BUCKET).upload(
            path, contents, {"content-type": "image/jpeg", "upsert": "true"}
        )
    except Exception as exc:
        if "not found" in str(exc).lower():
            raise HTTPException(
                status_code=503, detail="Document storage not configured yet."
            ) from exc
        raise HTTPException(status_code=500, detail="Document upload failed.") from exc
    try:
        existing = (
            client.table(_DOCUMENTS)
            .select("id")
            .eq("rider_id", rider_id)
            .eq("doc_type", doc_type)
            .limit(1)
            .execute()
        )
        rows = existing.data or []
        if rows:
            client.table(_DOCUMENTS).update({"path": path}).eq("id", rows[0]["id"]).execute()
        else:
            client.table(_DOCUMENTS).insert(
                {"rider_id": rider_id, "doc_type": doc_type, "path": path}
            ).execute()
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        logger.warning("rider document row save failed for %s: %s", rider_id, exc)
        raise HTTPException(
            status_code=500, detail="Document upload failed."
        ) from exc
    return path


def submit_verification(rider_id: str) -> str:
    """File for SuperAdmin review. Requires all 7 documents first; approval
    itself is the staff action POST /staff/riders/{id}/verify."""
    docs = {d.get("doc_type") for d in list_documents(rider_id) if d.get("path")}
    missing = sorted(DOC_TYPES - docs)
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"Upload all documents first. Missing: {', '.join(missing)}.",
        )
    client = get_mobile_client()
    client.table(_PROFILES).update(
        {"verification_status": "submitted", "updated_at": _now_iso()}
    ).eq("id", rider_id).execute()
    return "submitted"


# ------------------------------------------------------------------- rides

# Shop display strings per area_manager_id, cached for the process:
# area_managers rows change rarely and _order_info runs per offer/ride.
_SHOP_ADDRESS_CACHE: dict[str, Optional[str]] = {}
_SHOP_NAME_CACHE: dict[str, Optional[str]] = {}


def _shop_pickup_address(manager_id: Optional[str]) -> Optional[str]:
    """Pickup label for the rider: shop (center) name + address + city
    from the WEB project's area_managers row (read-only, same source as
    marketplace/order shop names). Fail-open: None when the manager or
    the lookup is unavailable — never fabricated."""
    if not manager_id:
        return None
    key = str(manager_id)
    if key in _SHOP_ADDRESS_CACHE:
        return _SHOP_ADDRESS_CACHE[key]
    label: Optional[str] = None
    try:
        resp = (
            get_web_client()
            .table("area_managers")
            .select("*")
            .eq("id", key)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if rows:
            shop = rows[0]
            parts = [
                str(shop.get("center_name") or "").strip(),
                str(shop.get("address") or "").strip(),
                str(shop.get("city") or "").strip(),
            ]
            label = ", ".join(p for p in parts if p) or None
            _SHOP_NAME_CACHE[key] = parts[0] or None
    except Exception as exc:  # noqa: BLE001 - pickup label is display-only
        logger.warning("shop pickup lookup failed for %s: %s", key, exc)
        return None
    _SHOP_ADDRESS_CACHE[key] = label
    return label


def _format_address_parts(source: dict[str, Any]) -> Optional[str]:
    """address_line + city (label fallback) from an address dict —
    same shape as order_service._format_delivery_address."""
    parts = [
        str(source.get("address_line") or "").strip(),
        str(source.get("city") or "").strip(),
    ]
    text = ", ".join(p for p in parts if p)
    if text:
        return text
    return str(source.get("label") or "").strip() or None


def _delivery_address_for(row: dict[str, Any]) -> Optional[str]:
    """Customer delivery address for the rider. customer_orders has no
    delivery_address column: the address lives in the checkout JSON
    snapshot (address_snapshot, written at checkout) and in the
    customer_addresses row the order points at. Snapshot first (it is
    what the customer ordered to), address row as fallback."""
    snapshot = _checkout_dict(row).get("address_snapshot")
    if isinstance(snapshot, dict):
        text = _format_address_parts(snapshot)
        if text:
            return text
    address_id = row.get("address_id")
    if address_id:
        try:
            resp = (
                get_mobile_client()
                .table(_ADDRESSES)
                .select("*")
                .eq("id", address_id)
                .limit(1)
                .execute()
            )
            rows = resp.data or []
            if rows:
                return _format_address_parts(rows[0])
        except Exception as exc:  # noqa: BLE001 - address is display-only
            logger.warning("delivery address lookup failed for %s: %s", address_id, exc)
    return None


def _item_details(order_id: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    """(items_summary, first item image URL or None) from order lines.
    Image only when a line actually carries one — never invented; the
    app falls back to bundled product artwork."""
    if not order_id:
        return None, None
    try:
        resp = (
            get_mobile_client().table(_ITEMS).select("*")
            .eq("order_id", order_id).execute()
        )
    except Exception as exc:  # noqa: BLE001 - display data only
        logger.warning("item details failed for %s: %s", order_id, exc)
        return None, None
    parts, image, product_ids = [], None, []
    for r in resp.data or []:
        name = (r.get("product_name") or "").strip()
        if name:
            parts.append(f"{name} x{r.get('quantity') or 1}")
        if r.get("product_id"):
            product_ids.append(str(r["product_id"]))
        if image is None:
            for key in ("image_url", "photo_url", "product_image_url"):
                if isinstance(r.get(key), str) and r[key].strip():
                    image = r[key].strip()
                    break
    if image is None and product_ids:
        # Order lines carry no image column; the real image lives on
        # the WEB products row (image_url, SQL 18). select("*") so this
        # works before/after the column exists; fail-open display data.
        try:
            prows = (
                get_web_client().table("products").select("*")
                .in_("id", product_ids).execute().data or []
            )
            by_id = {str(pr.get("id")): pr for pr in prows}
            for pid in product_ids:
                row = by_id.get(pid) or {}
                for key in ("image_url", "photo_url", "product_image_url", "image_path"):
                    if isinstance(row.get(key), str) and row[key].strip():
                        image = row[key].strip()
                        break
                if image:
                    break
        except Exception as exc:  # noqa: BLE001 - display data only
            logger.warning("product image lookup failed for %s: %s", order_id, exc)
    return (", ".join(parts) if parts else None), image


def _order_info(order_id: Optional[str]) -> dict[str, Any]:
    """Order row fields the rider screens need, read defensively.
    Fail-open: any lookup problem returns {} (null display fields)
    instead of 500ing the rider screens — this is display data."""
    if not order_id:
        return {}
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ORDERS).select("*").eq("id", order_id).limit(1).execute()
        )
    except Exception as exc:  # noqa: BLE001 - display data must not break rides
        logger.warning("order info lookup failed for %s: %s", order_id, exc)
        return {}
    rows = resp.data or []
    if not rows:
        return {}
    row = rows[0]
    customer: dict[str, Any] = {}
    customer_id = row.get("customer_id")
    if customer_id:
        try:
            cresp = (
                client.table(_CUSTOMERS)
                .select("first_name,last_name,phone")
                .eq("id", customer_id)
                .limit(1)
                .execute()
            )
            crows = cresp.data or []
            if crows:
                customer = crows[0]
        except Exception as exc:  # noqa: BLE001 - display data must not break rides
            logger.warning("customer lookup failed for order %s: %s", order_id, exc)
    first = (customer.get("first_name") or "").strip()
    last = (customer.get("last_name") or "").strip()
    checkout = _checkout_dict(row)
    total_amount = _as_float(row.get("total_amount") or row.get("total"))
    payment_method = row.get("payment_method") or checkout.get("payment_method")
    fulfilment_type = row.get("fulfilment_type") or checkout.get("fulfilment_type")
    distance_km = _as_float_or_none(
        row.get("distance_km")
        if row.get("distance_km") is not None
        else checkout.get("distance_km")
    )
    delivery_fee = _as_float_or_none(
        row.get("delivery_fee")
        if row.get("delivery_fee") is not None
        else checkout.get("delivery_fee")
    )
    # Fare is ALWAYS backend-computed (Rs 100 base + Rs 10/km) — a
    # manager never sets the ride price. Stored fee wins; else derive
    # from stored distance; else quote shop -> customer coordinates.
    if delivery_fee is None and fulfilment_type != "pickup":
        if distance_km is not None:
            try:
                delivery_fee = pricing_service.delivery_fee_for_distance(distance_km)
            except ValueError:
                delivery_fee = None
        elif row.get("area_manager_id"):
            lat, lng = _customer_coords(order_id)
            if lat is not None and lng is not None:
                quote = pricing_service.quote_delivery(
                    str(row["area_manager_id"]), lat, lng
                )
                distance_km = quote["distance_km"]
                delivery_fee = quote["delivery_fee"]
    is_cod = str(payment_method or "").lower() == "cod"
    items_text, item_image_url = _item_details(order_id)
    pickup_address = (
        row.get("pickup_address") or row.get("shop_address")
        or row.get("manager_address")
        or _shop_pickup_address(row.get("area_manager_id"))
    )
    shop_name = _SHOP_NAME_CACHE.get(str(row.get("area_manager_id"))) if row.get("area_manager_id") else None
    shop_lat = shop_lng = None
    if row.get("area_manager_id"):
        try:
            coords = pricing_service.shop_coordinates(str(row["area_manager_id"]))
            if coords:
                shop_lat, shop_lng = coords
        except Exception:
            pass
    _snap = (checkout.get("address_snapshot") or {}) if isinstance(checkout, dict) else {}
    cust_lat = _as_float_or_none(_snap.get("latitude"))
    cust_lng = _as_float_or_none(_snap.get("longitude"))
    if cust_lat is None or cust_lng is None:
        cust_lat, cust_lng = _customer_coords(order_id)
    # Shop -> customer distance from the real pins when no stored/quote
    # distance exists yet (fare then follows Rs 100 + Rs 10/km).
    if distance_km is None and fulfilment_type != "pickup":
        distance_km = delivery_schedule.distance_km(
            shop_lat, shop_lng, cust_lat, cust_lng
        )
        if distance_km is not None and delivery_fee is None:
            try:
                delivery_fee = pricing_service.delivery_fee_for_distance(distance_km)
            except ValueError:
                delivery_fee = None
    return {
        "customer_id": customer_id,
        "customer_name": (f"{first} {last}".strip()) or None,
        "customer_phone": customer.get("phone"),
        # Pickup = the shop the order belongs to (web area_managers
        # center_name/address/city via area_manager_id). Typed columns
        # first for any legacy row that carries them.
        "shop_name": shop_name,
        "pickup_address": pickup_address,
        "pickup_latitude": shop_lat,
        "pickup_longitude": shop_lng,
        "customer_latitude": cust_lat,
        "customer_longitude": cust_lng,
        "delivery_address": (
            row.get("delivery_address")
            or row.get("address")
            or row.get("customer_address")
            or _delivery_address_for(row)
        ),
        "total_amount": total_amount,
        # Order price (goods only; fee is separate). Cash the rider
        # collects at the door: COD = order price + ride fare; online
        # product payment covers the order price only, so the ride
        # fare is still cash to the rider (never paid online).
        "order_total": total_amount,
        "is_cod": is_cod,
        "cash_to_collect": (total_amount + (delivery_fee or 0)) if is_cod else (delivery_fee or 0),
        # payment_method lives in the checkout JSON, not a typed
        # column (order_service._order_out reads it the same way) —
        # reading only the column always gave null for COD orders.
        "payment_method": payment_method,
        # v4 fulfilment (SQL 13) + web mirror id (used by the ride flow
        # to mirror dispatched/delivered onto shop_orders). Typed
        # columns first; the checkout JSON is the fallback (orders
        # placed while the columns lagged), same as order_service.
        "fulfilment_type": fulfilment_type,
        "distance_km": distance_km,
        "delivery_fee": delivery_fee,
        "ride_fare": delivery_fee,
        **delivery_schedule.schedule_fields(checkout),
        "items_summary": items_text,
        "item_image_url": item_image_url,
        "web_order_id": row.get("web_order_id"),
    }


def _notify_customer(customer_id: Optional[str], title: str, body: str) -> None:
    """Insert into mobile.customer_notifications (kind="delivery");
    failures never break the caller. Same fail-open pattern as
    order_service._notify. Skipped when the customer cannot be determined."""
    if not customer_id:
        return
    try:
        get_mobile_client().table(_NOTIFICATIONS).insert(
            {
                "customer_id": customer_id,
                "title": title,
                "body": body,
                "kind": "delivery",
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001 - notifications must not break rides
        logger.warning("rider notification insert failed: %s", exc)
    push_service.push_to_user(customer_id, title, body, kind="delivery")


def _customer_id_for_order(order_id: Optional[str]) -> Optional[str]:
    """customer_id from the order row, read defensively; None when the
    order is missing or has no customer."""
    if not order_id:
        return None
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ORDERS)
            .select("customer_id")
            .eq("id", order_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        return rows[0].get("customer_id") if rows else None
    except Exception as exc:  # noqa: BLE001 - notification lookup must not break rides
        logger.warning("customer lookup failed for order %s: %s", order_id, exc)
        return None


def _ride_out(row: dict[str, Any]) -> dict[str, Any]:
    info = _order_info(row.get("order_id"))
    live_latitude = None
    live_longitude = None
    live_updated_at = None
    delivery_id = row.get("delivery_id")
    if delivery_id:
        try:
            delivery = rider_service.get_delivery_by_id(delivery_id)
        except Exception as exc:  # noqa: BLE001 - live position must never break the ride view
            logger.warning("live location lookup failed for %s: %s", delivery_id, exc)
            delivery = None
        if delivery:
            live_latitude = delivery.get("current_latitude")
            live_longitude = delivery.get("current_longitude")
            live_updated_at = (
                delivery.get("location_updated_at") or delivery.get("updated_at")
            )
    status = row.get("status")
    steps, current_step = ride_steps(status)
    _msgs = [m for m in ((delivery or {}).get("messages") or []) if isinstance(m, dict)]
    _last = _msgs[-1] if _msgs else {}
    # Rider info ends on completion (2026-12-09 rule 2): once the ride
    # is delivered, no live rider location is served in any payload.
    delivered = str(status) == "delivered"
    return {
        "id": str(row.get("id")),
        "order_id": row.get("order_id"),
        "delivery_id": row.get("delivery_id"),
        "status": status,
        "steps": steps,
        "current_step": current_step,
        "customer_name": info.get("customer_name"),
        "last_message": _last.get("text") or _last.get("body"),
        "last_message_at": _last.get("created_at") or _last.get("at"),
        "last_message_from": _last.get("sender_role") or _last.get("from"),
        "last_message_read": bool(_last.get("read_by_customer")),
        "customer_phone": info.get("customer_phone"),
        "shop_name": info.get("shop_name"),
        "pickup_address": info.get("pickup_address"),
        "pickup_latitude": info.get("pickup_latitude"),
        "pickup_longitude": info.get("pickup_longitude"),
        "delivery_address": info.get("delivery_address"),
        "customer_latitude": info.get("customer_latitude"),
        "customer_longitude": info.get("customer_longitude"),
        "total_amount": info.get("total_amount", 0),
        "payment_method": info.get("payment_method"),
        # Rider v2: distance + fee on the current/active ride too (not
        # only on incoming offers); earnings = delivery_fee.
        "distance_km": info.get("distance_km"),
        "delivery_fee": info.get("delivery_fee"),
        "ride_fare": info.get("ride_fare"),
        # Live straight-line km from the rider's last fix to the shop
        # (before pickup) and to the customer home; null until the
        # rider shares location or a pin is missing. Ends at delivery.
        "rider_to_shop_distance_km": None if delivered else delivery_schedule.distance_km(
            live_latitude, live_longitude,
            info.get("pickup_latitude"), info.get("pickup_longitude"),
        ),
        "rider_to_customer_distance_km": None if delivered else delivery_schedule.distance_km(
            live_latitude, live_longitude,
            info.get("customer_latitude"), info.get("customer_longitude"),
        ),
        "delivery_timing": info.get("delivery_timing"),
        "scheduled_date": info.get("scheduled_date"),
        "scheduled_time_slot": info.get("scheduled_time_slot"),
        "scheduled_label": info.get("scheduled_label"),
        "order_total": info.get("order_total", 0),
        "is_cod": info.get("is_cod", False),
        "cash_to_collect": info.get("cash_to_collect", 0),
        "items_summary": info.get("items_summary"),
        "item_image_url": info.get("item_image_url"),
        "earnings": info.get("delivery_fee"),
        "live_latitude": None if delivered else live_latitude,
        "live_longitude": None if delivered else live_longitude,
        "live_updated_at": None if delivered else live_updated_at,
        "created_at": row.get("created_at"),
        "accepted_at": row.get("accepted_at"),
        "picked_up_at": row.get("picked_up_at"),
        "delivered_at": row.get("delivered_at"),
        "cancelled_at": row.get("cancelled_at"),
        "cancel_reason": row.get("cancel_reason"),
    }


def get_active_ride_row(rider_id: str) -> Optional[dict[str, Any]]:
    """The rider's single active ride (accepted/picked_up/on_the_way),
    newest first. Selection is re-done in Python: Postgres ORDER BY
    created_at DESC puts NULL created_at first, so a stale ride row
    with no timestamp could surface as "current" over the real one.
    Rows are filtered to active statuses again here so a stale/
    completed row can never be returned as current."""
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .in_("status", list(ACTIVE_STATUSES))
        .execute()
    )
    rows = [r for r in (resp.data or []) if r.get("status") in ACTIVE_STATUSES]
    if not rows:
        return None
    rows.sort(
        key=lambda r: (
            r.get("created_at") or r.get("accepted_at") or r.get("updated_at") or ""
        ),
        reverse=True,
    )
    return rows[0]


def list_available_rides(rider_id: Optional[str] = None) -> list[dict[str, Any]]:
    """Unassigned deliveries in a dispatchable state, newest first.

    Offers the rider already declined are hidden from that rider only
    (rider_offer_declines, SQL 15). Pickup orders never appear here —
    only delivery fulfilment is broadcast to riders. Each offer carries
    the per-customer order number, distance/fee (SQL 13) and a short
    items summary so the rider can judge the job at a glance."""
    client = get_mobile_client()
    resp = (
        client.table(_DELIVERIES)
        .select("*")
        .is_("rider_id", "null")
        .order("assigned_at", desc=True)
        .limit(200)
        .execute()
    )
    declined = _declined_delivery_ids(rider_id) if rider_id else set()
    out = []
    for row in _offer_rows(resp.data or []):
        if len(out) >= 50:
            break
        if str(row.get("id")) in declined:
            continue
        try:
            info = _order_info(row.get("order_id"))
        except Exception as exc:  # noqa: BLE001 - one bad row must not 500 the list
            logger.warning("offer row %s skipped: %s", row.get("id"), exc)
            continue
        if info.get("fulfilment_type") == "pickup":
            continue
        order_number = None
        customer_id = info.get("customer_id")
        if customer_id and row.get("order_id"):
            try:
                order_number = customer_order_number(
                    str(customer_id), str(row.get("order_id"))
                )
            except Exception as exc:  # noqa: BLE001 - number is nice-to-have
                logger.warning(
                    "order number lookup failed for %s: %s", row.get("order_id"), exc
                )
        delivery_address = info.get("delivery_address")
        out.append(
            {
                "delivery_id": str(row.get("id")),
                "order_id": row.get("order_id"),
                "order_number": order_number,
                "customer_name": info.get("customer_name"),
                "shop_name": info.get("shop_name"),
                "pickup_address": info.get("pickup_address"),
                "pickup_latitude": info.get("pickup_latitude"),
                "pickup_longitude": info.get("pickup_longitude"),
                "customer_latitude": info.get("customer_latitude"),
                "customer_longitude": info.get("customer_longitude"),
                "delivery_address": delivery_address,
                "drop_address": delivery_address,
                "distance_km": info.get("distance_km"),
                "delivery_fee": info.get("delivery_fee"),
                "ride_fare": info.get("ride_fare"),
                "delivery_timing": info.get("delivery_timing"),
                "scheduled_date": info.get("scheduled_date"),
                "scheduled_time_slot": info.get("scheduled_time_slot"),
                "scheduled_label": info.get("scheduled_label"),
                "order_total": info.get("order_total", 0),
                "is_cod": info.get("is_cod", False),
                "cash_to_collect": info.get("cash_to_collect", 0),
                "item_image_url": info.get("item_image_url"),
                "earnings": info.get("delivery_fee"),
                "items_summary": info.get("items_summary"),
                "total_amount": info.get("total_amount", 0),
                "payment_method": info.get("payment_method"),
                "created_at": row.get("assigned_at") or row.get("created_at"),
            }
        )
    return out


def list_rides(rider_id: str) -> list[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .order("created_at", desc=True)
        .limit(100)
        .execute()
    )
    return [_ride_out(r) for r in (resp.data or [])]


def _get_ride(rider_id: str, ride_id: str) -> Optional[dict[str, Any]]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("id", ride_id)
        .eq("rider_id", rider_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


# customer_orders.status ranks (frontend DeliveryTimeline vocabulary:
# pending 0, accepted 1, preparing 2, dispatched 3, delivered 4).
# Ride transitions advance the order along the same chain; the sync
# below never moves an order backwards (a manager may already have it
# at preparing when the rider accepts) and never touches a terminal
# cancelled/rejected order.
_ORDER_STATUS_RANK = {
    "pending": 0,
    "accepted": 1,
    "preparing": 2,
    "dispatched": 3,
    "delivered": 4,
}


def _sync_customer_order_status(order_id: Optional[str], target: str) -> None:
    """Advance customer_orders.status to `target` when that is forward
    progress. Fail-open with a logged warning, same shape as the
    delivered flip: a hiccup here never undoes the ride transition.
    Without this the customer order sat at 'pending' for the whole
    active ride (only delivered flipped it)."""
    if not order_id or target not in _ORDER_STATUS_RANK:
        return
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ORDERS)
            .select("status")
            .eq("id", order_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if not rows:
            return
        current = str(rows[0].get("status") or "pending")
        if current not in _ORDER_STATUS_RANK:
            return  # cancelled/rejected: terminal, leave alone
        if _ORDER_STATUS_RANK[target] <= _ORDER_STATUS_RANK[current]:
            return  # already at/past this step; never regress
        client.table(_ORDERS).update(
            {"status": target, "updated_at": _now_iso()}
        ).eq("id", order_id).execute()
    except Exception as exc:  # noqa: BLE001 - fail-open, logged
        logger.warning(
            "customer_orders status sync to %s failed for %s: %s",
            target,
            order_id,
            exc,
        )


def _revert_order_status_on_cancel(order_id: Optional[str]) -> None:
    """Rider cancelled before pickup: an order the accept had moved to
    'accepted' goes back to 'pending' so the manager/next rider see it
    as waiting again. Orders already further along (preparing+) are
    left alone. Fail-open, logged."""
    if not order_id:
        return
    try:
        client = get_mobile_client()
        resp = (
            client.table(_ORDERS)
            .select("status")
            .eq("id", order_id)
            .limit(1)
            .execute()
        )
        rows = resp.data or []
        if rows and str(rows[0].get("status") or "") == "accepted":
            client.table(_ORDERS).update(
                {"status": "pending", "updated_at": _now_iso()}
            ).eq("id", order_id).execute()
    except Exception as exc:  # noqa: BLE001 - fail-open, logged
        logger.warning(
            "customer_orders cancel revert failed for %s: %s", order_id, exc
        )


def _claim_delivery(
    rider: dict[str, Any], delivery: dict[str, Any]
) -> dict[str, Any]:
    """Atomically claim an unassigned delivery for the rider and create
    the rides row. The claim UPDATE only matches while rider_id IS NULL,
    so exactly one rider wins when two accept at once — the losers see
    an empty result and get 409. If the rides insert then fails (e.g.
    the one-active-ride guard), the claim is freed again so another
    rider can take the delivery."""
    if get_active_ride_row(rider["id"]) is not None:
        raise HTTPException(
            status_code=409,
            detail="You already have an active ride. Finish or cancel it first.",
        )
    delivery_id = str(delivery.get("id"))
    client = get_mobile_client()
    events = _as_list(delivery.get("events"))
    events.append({"status": "accepted", "at": _now_iso(), "note": "Rider accepted the ride."})
    try:
        claimed = (
            client.table(_DELIVERIES)
            .update(
                {
                    "rider_id": rider["id"],
                    "rider_name": rider.get("full_name"),
                    "rider_phone": rider.get("phone"),
                    "vehicle_label": rider.get("bike_model"),
                    "vehicle_plate": rider.get("bike_plate"),
                    "events": events,
                }
            )
            .eq("id", delivery_id)
            .is_("rider_id", "null")
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        logger.warning("delivery claim failed for %s: %s", delivery_id, exc)
        raise HTTPException(
            status_code=500, detail="Could not accept the ride."
        ) from exc
    if not (claimed.data or []):
        raise HTTPException(
            status_code=409, detail="This ride was already taken by another rider."
        )
    try:
        resp = (
            client.table(_RIDES)
            .insert(
                {
                    "rider_id": rider["id"],
                    "order_id": delivery.get("order_id"),
                    "delivery_id": delivery_id,
                    "status": "accepted",
                    "accepted_at": _now_iso(),
                }
            )
            .execute()
        )
    except Exception as exc:
        _free_delivery(delivery_id)
        raise HTTPException(
            status_code=500, detail="Could not accept the ride."
        ) from exc
    rows = resp.data or []
    if not rows:
        _free_delivery(delivery_id)
        raise HTTPException(status_code=500, detail="Could not accept the ride.")
    # The order itself advances: pending -> accepted (rank-guarded, so
    # a manager-side 'preparing' is never regressed). No web mirror
    # write: accepted maps to the Board's 'pending' column, which is
    # where the mirrored row already sits.
    _sync_customer_order_status(delivery.get("order_id"), "accepted")
    _notify_customer(
        _customer_id_for_order(delivery.get("order_id")),
        "A rider accepted your order",
        f"{rider.get('full_name') or 'Your rider'} accepted your order and will pick it up.",
    )
    return _ride_out(rows[0])


def _free_delivery(delivery_id: str) -> None:
    """Best-effort un-claim of a delivery (failed accept rollback)."""
    try:
        get_mobile_client().table(_DELIVERIES).update(
            {
                "rider_id": None,
                "rider_name": None,
                "rider_phone": None,
                "vehicle_label": None,
                "vehicle_plate": None,
            }
        ).eq("id", delivery_id).execute()
    except Exception as exc:  # noqa: BLE001 - rollback must never raise
        logger.warning("freeing delivery %s failed: %s", delivery_id, exc)


def _unassigned_delivery_for_order(order_id: str) -> Optional[dict[str, Any]]:
    """Newest still-unassigned delivery row for an order, or None."""
    client = get_mobile_client()
    resp = (
        client.table(_DELIVERIES)
        .select("*")
        .eq("order_id", order_id)
        .is_("rider_id", "null")
        .order("assigned_at", desc=True)
        .execute()
    )
    rows = _offer_rows(resp.data or [])
    return rows[0] if rows else None


def accept_ride(rider: dict[str, Any], delivery_id: str) -> dict[str, Any]:
    """Accept an unassigned delivery by delivery id (existing
    /rider-portal endpoint). 409 while another ride is active; 409 if
    another rider took it first (atomic claim, see _claim_delivery)."""
    delivery = rider_service.get_delivery_by_id(delivery_id)
    if delivery is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    if delivery.get("rider_id"):
        raise HTTPException(
            status_code=409, detail="This ride was already taken by another rider."
        )
    return _claim_delivery(rider, delivery)


def accept_ride_by_order(rider: dict[str, Any], order_id: str) -> dict[str, Any]:
    """Accept an unassigned delivery by ORDER id (inDrive incoming list:
    POST /rider/incoming/{order_id}/accept). 404 when the order has no
    delivery at all; 409 when another rider already took it (the atomic
    claim in _claim_delivery is the final guard for a same-instant race)."""
    client = get_mobile_client()
    resp = (
        client.table(_DELIVERIES)
        .select("*")
        .eq("order_id", order_id)
        .order("assigned_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    if not rows:
        raise HTTPException(
            status_code=404, detail="No delivery for this order."
        )
    delivery = rows[0]
    if delivery.get("rider_id"):
        raise HTTPException(
            status_code=409, detail="This ride was already taken by another rider."
        )
    if delivery.get("status") not in OFFER_STATUSES:
        raise HTTPException(
            status_code=404, detail="No unassigned delivery for this order."
        )
    return _claim_delivery(rider, delivery)


def decline_offer(rider_id: str, order_id: str) -> dict[str, Any]:
    """Record that this rider declined the offer for an order (SQL 15
    rider_offer_declines) so it stops showing in their incoming list.
    Other riders still see it. A repeat decline is a no-op."""
    try:
        delivery = _unassigned_delivery_for_order(order_id)
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        logger.warning("decline lookup failed for order %s: %s", order_id, exc)
        raise HTTPException(
            status_code=503, detail="Could not decline the ride. Try again."
        ) from exc
    if delivery is None:
        raise HTTPException(
            status_code=404, detail="No unassigned delivery for this order."
        )
    try:
        get_mobile_client().table(_DECLINES).insert(
            {
                "rider_id": rider_id,
                "delivery_id": str(delivery.get("id")),
                "order_id": order_id,
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001 - decline record is best-effort
        logger.warning(
            "decline record failed for order %s: %s", order_id, exc
        )
    return {
        "ok": True,
        "order_id": order_id,
        "delivery_id": str(delivery.get("id")),
    }


# Foodpanda-style ride flow. Cancel is only legal before pickup;
# on_the_way is a real ride status (SQL 15 widens the rides CHECK).
_RIDE_TRANSITIONS: dict[str, tuple[str, ...]] = {
    "accepted": ("picked_up", "cancelled"),
    "picked_up": ("on_the_way",),
    "on_the_way": ("delivered",),
    "delivered": (),
    "cancelled": (),
}

# Full workflow steps shown on the customer order detail, the rider's
# Current ride, and the manager order detail (2026-12-09 rules).
# "placed" is the order-placed step that precedes the ride itself;
# "cancelled" is listed only when the ride was cancelled. current_step
# is always DERIVED from the ride/delivery status — never stored.
RIDE_STEPS: tuple[tuple[str, str], ...] = (
    ("placed", "Order placed"),
    ("accepted", "Rider accepted"),
    ("picked_up", "Picked up"),
    ("on_the_way", "On the way"),
    ("delivered", "Delivered"),
)

_CURRENT_STEP_FOR_STATUS = {
    "accepted": "accepted",
    "picked_up": "picked_up",
    "on_the_way": "on_the_way",
    "delivered": "delivered",
    "cancelled": "cancelled",
}

# customer_deliveries.status -> ride step. "dispatched" is the delivery
# row's status from pickup until delivery; the on_the_way step is read
# off the delivery events (see delivery_steps).
_DELIVERY_STEP_FOR_STATUS = {
    "pending": "placed",
    "accepted": "accepted",
    "preparing": "accepted",
    "dispatched": "picked_up",
    "delivered": "delivered",
    "cancelled": "cancelled",
}

# Delivery timeline event -> ride step. The claim appends "accepted"
# without changing the delivery row's status (it stays "pending"), so
# the events are the authority for the current step once the ride
# starts. Staff order events (by == "staff") are not ride steps.
_EVENT_STEP_FOR_STATUS = {
    "accepted": "accepted",
    "dispatched": "picked_up",
    "on_the_way": "on_the_way",
    "delivered": "delivered",
    "cancelled": "cancelled",
}


def ride_steps(status: Optional[str]) -> tuple[list[dict[str, str]], str]:
    """(steps, current_step) for a rides.status value. Cancelled rides
    list the cancelled step as well; every other status lists the full
    placed -> delivered chain with the current step marked by key."""
    current = _CURRENT_STEP_FOR_STATUS.get(str(status or ""), "placed")
    steps = [{"key": key, "label": label} for key, label in RIDE_STEPS]
    if str(status) == "cancelled":
        steps.append({"key": "cancelled", "label": "Cancelled"})
    return steps, current


def delivery_steps(
    status: Optional[str], events: Optional[list[dict[str, Any]]] = None
) -> tuple[list[dict[str, str]], str]:
    """(steps, current_step) for a customer_deliveries row, for the
    customer order detail (DeliveryOut). The delivery status alone is
    not enough — the claim appends an "accepted" event without changing
    the row status — so the latest ride event (excluding staff order
    events) wins over the status mapping."""
    current = _DELIVERY_STEP_FOR_STATUS.get(str(status or ""), "placed")
    for event in _as_list(events):
        if not isinstance(event, dict) or event.get("by") == "staff":
            continue
        mapped = _EVENT_STEP_FOR_STATUS.get(str(event.get("status") or ""))
        if mapped:
            current = mapped
    steps = [{"key": key, "label": label} for key, label in RIDE_STEPS]
    if current == "cancelled":
        # The rider-flow cancel appends a cancelled event without
        # changing the delivery row status, so the step comes from the
        # derived current step, not the raw status.
        steps.append({"key": "cancelled", "label": "Cancelled"})
    return steps, current


def _order_codes(delivery, order_id):
    """(pickup_code, delivery_code) — the ONE stable pair for an order.

    Source of truth is the checkout JSON: the manager web shows its
    pickup_code (via the staff API) and the customer app shows its
    delivery_code, so those exact values are what the rider must enter.
    The delivery-row copies are only a fallback for legacy orders whose
    checkout JSON never carried a code. Copies elsewhere (web
    delivery_codes) are never accepted: a code nobody was shown must
    not complete a pickup or a delivery. Returns (None, None) pieces
    when a code is missing/malformed — callers fail closed."""
    checkout = {}
    try:
        rows = get_mobile_client().table(_ORDERS).select(
            "customer_checkout").eq("id", str(order_id)).limit(1).execute().data or []
        if rows:
            checkout = rows[0].get("customer_checkout") or {}
    except Exception:
        checkout = {}
    def pick(key):
        for src in (checkout, delivery or {}):
            v = str(src.get(key) or "").strip()
            if len(v) == 4 and v.isdigit():
                return v
        return None
    return pick("pickup_code"), pick("delivery_code")


def update_ride_status(
    rider_id: str,
    ride_id: str,
    status: str,
    pickup_code: Optional[str] = None,
    delivery_code: Optional[str] = None,
    cancel_reason: Optional[str] = None,
) -> dict[str, Any]:
    """accepted -> picked_up -> on_the_way -> delivered; cancelled only
    from accepted, with a reason. Anything else is a 422. Delivered
    requires the customer's 4-digit delivery code, and picked_up the
    manager's pickup code. Both fail closed: a missing/empty stored
    code blocks the transition instead of skipping verification.
    Every transition appends
    a delivery event, notifies the customer, and — for picked_up /
    delivered — mirrors the status onto the web shop_orders row via
    order_service._sync_mirror_status (dispatched -> out_for_delivery)."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    current = row.get("status")
    if status not in _RIDE_TRANSITIONS.get(str(current), ()):
        raise HTTPException(
            status_code=422,
            detail=f"Cannot move a {current} ride to {status}.",
        )
    if status == "cancelled" and not (cancel_reason or "").strip():
        raise HTTPException(
            status_code=422,
            detail="Give a reason for cancelling the ride.",
        )
    client = get_mobile_client()
    delivery_id = row.get("delivery_id")
    try:
        delivery = (
            rider_service.get_delivery_by_id(delivery_id) if delivery_id else None
        )
    except Exception as exc:  # noqa: BLE001 - clean detail before any mutation
        logger.warning("delivery lookup failed for ride %s: %s", ride_id, exc)
        raise HTTPException(
            status_code=503, detail="Could not update the ride. Try again."
        ) from exc
    if status in ("picked_up", "delivered"):
        expected_pickup, expected_delivery = _order_codes(
            delivery, row.get("order_id"))
        # Separate codes, always: a legacy pair that somehow matches
        # fails closed instead of letting one code do both jobs.
        if expected_pickup and expected_pickup == expected_delivery:
            raise HTTPException(status_code=422, detail="Order codes need a manager check. Ask the manager to check the order and try again.")
    if status == "picked_up":
        # Manager's random 4-digit pickup code: rider enters the code
        # the manager shows him at the shop; match -> picked up.
        if not expected_pickup:
            raise HTTPException(status_code=422, detail="Pickup code is not available yet. Ask the manager to check the order and try again.")
        entered_p = str(pickup_code or "").strip()
        if len(entered_p) != 4 or not entered_p.isdigit() or entered_p != expected_pickup:
            raise HTTPException(status_code=422, detail="Wrong pickup code. Ask the manager for the 4-digit pickup code.")
    if status == "delivered":
        if not expected_delivery:
            raise HTTPException(
                status_code=422,
                detail="Delivery code is not available yet. Ask the customer to check the order and try again.",
            )
        entered = str(delivery_code or "").strip()
        if len(entered) != 4 or not entered.isdigit() or entered != expected_delivery:
            raise HTTPException(
                status_code=422,
                detail="Wrong delivery code. Ask the customer for the 4-digit code.",
            )
        # Re-sync the delivery-row copy to the customer-visible code.
        if delivery and str(delivery.get("delivery_code") or "") != expected_delivery:
            try:
                get_mobile_client().table(_DELIVERIES).update({"delivery_code": expected_delivery}).eq("id", delivery["id"]).execute()
            except Exception:
                pass
    patch: dict[str, Any] = {"status": status, "updated_at": _now_iso()}
    if status == "picked_up":
        patch["picked_up_at"] = _now_iso()
    elif status == "delivered":
        patch["delivered_at"] = _now_iso()
    elif status == "cancelled":
        patch["cancelled_at"] = _now_iso()
        patch["cancel_reason"] = cancel_reason
    client.table(_RIDES).update(patch).eq("id", ride_id).execute()
    order_id = row.get("order_id")
    info = _order_info(order_id)
    if delivery is not None:
        events = _as_list(delivery.get("events"))
        update: dict[str, Any] = {"events": events}
        if status == "picked_up":
            events.append(
                {"status": "dispatched", "at": _now_iso(), "note": "Order picked up."}
            )
            update["status"] = "dispatched"
        elif status == "on_the_way":
            events.append(
                {"status": "on_the_way", "at": _now_iso(), "note": "Rider is on the way."}
            )
        elif status == "delivered":
            events.append(
                {"status": "delivered", "at": _now_iso(), "note": "Order delivered."}
            )
            update["status"] = "delivered"
            update["delivered_at"] = _now_iso()
            # Chat closes on delivery (2026-12-09 rule 3): the thread's
            # messages are DELETED here so nothing is retrievable
            # afterwards; the chat endpoints gate on delivered status
            # and return closed/empty. No audit/retention requirement
            # on ride chat messages exists in this codebase (audit_logs
            # covers staff actions only).
            update["messages"] = []
        elif status == "cancelled":
            events.append(
                {
                    "status": "cancelled",
                    "at": _now_iso(),
                    "note": cancel_reason or "Rider cancelled the ride.",
                }
            )
            # Cancelled chat is purged too (delivered already above).
            update["messages"] = []
            update.update(
                {
                    "rider_id": None,
                    "rider_name": None,
                    "rider_phone": None,
                    "vehicle_label": None,
                    "vehicle_plate": None,
                }
            )
        try:
            client.table(_DELIVERIES).update(update).eq("id", delivery_id).execute()
        except Exception as exc:  # noqa: BLE001 - ride already advanced; never 500
            # Live-verified 2026-12-13: picked_up 500'd on every ride
            # while on_the_way/delivered succeeded. The rides row had
            # already advanced (on_the_way then worked), so the failure
            # is this delivery-row write — its only picked_up-specific
            # value is status='dispatched', which the
            # customer_delivery_status enum rejects (the same enum that
            # lacked 'pending' until 2026-12-13; 'assigned'/'delivered'
            # writes succeed). Retry without the status column so the
            # event (which delivery_steps derives the step from) and
            # any chat purge still land; the staged SQL
            # 17_delivery_status_dispatched.sql adds the enum value so
            # the status column itself can advance too.
            logger.warning(
                "delivery update failed for %s (%s); retrying without status: %s",
                delivery_id,
                status,
                exc,
            )
            retry = {k: v for k, v in update.items() if k != "status"}
            try:
                client.table(_DELIVERIES).update(retry).eq("id", delivery_id).execute()
            except Exception as retry_exc:  # noqa: BLE001 - fail-open, logged
                logger.warning(
                    "delivery update retry failed for %s: %s",
                    delivery_id,
                    retry_exc,
                )
    # Advance the customer order with the ride (rank-guarded,
    # fail-open). Frontend timeline: picked up / on the way both read
    # as 'dispatched' (rank 3; mirror maps it to out_for_delivery).
    # Delivered flips the order too, or a delivered COD order counts
    # as unpaid dues forever and blocks the next checkout.
    if status in ("picked_up", "on_the_way"):
        _sync_customer_order_status(order_id, "dispatched")
    elif status == "delivered":
        _sync_customer_order_status(order_id, "delivered")
    elif status == "cancelled":
        _revert_order_status_on_cancel(order_id)
    # Mirror onto the web shop order where one exists (fail-open inside).
    if status in ("picked_up", "on_the_way"):
        _sync_mirror_status(info.get("web_order_id"), "dispatched")
    elif status == "delivered":
        _sync_mirror_status(info.get("web_order_id"), "delivered")
    customer_id = _customer_id_for_order(order_id)
    if status == "picked_up":
        _notify_customer(
            customer_id,
            "Rider picked up your order",
            "Your rider has picked up your order and is on the way.",
        )
    elif status == "on_the_way":
        _notify_customer(
            customer_id,
            "Your rider is on the way",
            "Your rider is on the way with your order.",
        )
    elif status == "delivered":
        _notify_customer(
            customer_id,
            "Your order was delivered",
            "Your order has been delivered. Thank you!",
        )
    else:
        _notify_customer(
            customer_id,
            "Your rider cancelled the delivery",
            "Your rider cancelled the delivery. We will assign another rider shortly.",
        )
    return _ride_out({**row, **patch})


def cancel_ride(
    rider_id: str, ride_id: str, reason: Optional[str]
) -> dict[str, Any]:
    """Cancel an active ride BEFORE pickup; the delivery is freed for
    another rider. Once picked up the rider must complete the delivery
    (cancel after pickup is a 422 — same rule as the status endpoint)."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if row.get("status") != "accepted":
        raise HTTPException(
            status_code=422,
            detail=f"Cannot cancel a {row.get('status')} ride. Only rides not yet picked up can be cancelled.",
        )
    client = get_mobile_client()
    client.table(_RIDES).update(
        {
            "status": "cancelled",
            "cancel_reason": reason,
            "cancelled_at": _now_iso(),
            "updated_at": _now_iso(),
        }
    ).eq("id", ride_id).execute()
    delivery_id = row.get("delivery_id")
    if delivery_id:
        try:
            delivery = rider_service.get_delivery_by_id(delivery_id)
        except Exception as exc:  # noqa: BLE001 - ride already cancelled; never 500
            logger.warning("cancel delivery lookup failed for %s: %s", delivery_id, exc)
            delivery = None
        if delivery is not None:
            events = _as_list(delivery.get("events"))
            events.append(
                {"status": "cancelled", "at": _now_iso(), "note": reason or "Rider cancelled the ride."}
            )
            try:
                client.table(_DELIVERIES).update(
                    {
                        "rider_id": None,
                        "rider_name": None,
                        "rider_phone": None,
                        "vehicle_label": None,
                        "vehicle_plate": None,
                        "events": events,
                        "messages": [],
                    }
                ).eq("id", delivery_id).execute()
            except Exception as exc:  # noqa: BLE001 - fail-open, logged
                logger.warning(
                    "cancel delivery free failed for %s: %s", delivery_id, exc
                )
    _revert_order_status_on_cancel(row.get("order_id"))
    _notify_customer(
        _customer_id_for_order(row.get("order_id")),
        "Your rider cancelled the delivery",
        "Your rider cancelled the delivery. We will assign another rider shortly.",
    )
    return _ride_out({**row, "status": "cancelled"})


def _get_ride_by_id(ride_id: str) -> Optional[dict[str, Any]]:
    """Ride row by id without rider scoping (customer/staff live reads
    do their own ownership check in the caller)."""
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("id", ride_id)
        .limit(1)
        .execute()
    )
    rows = resp.data or []
    return rows[0] if rows else None


def _live_payload(row: dict[str, Any]) -> dict[str, Any]:
    """Ride + live positions for the track screens. Rider coordinates
    are null until the rider's phone posts its first fix — and null
    again once the ride is delivered (rider info ends on completion,
    2026-12-09 rule 2). Customer coordinates come from the order's
    address and are null when none are stored — never invented."""
    out = _ride_out(row)
    delivery = None
    if row.get("delivery_id"):
        try:
            delivery = rider_service.get_delivery_by_id(row.get("delivery_id"))
        except Exception as exc:  # noqa: BLE001 - live position must never break the view
            logger.warning(
                "live location lookup failed for %s: %s", row.get("delivery_id"), exc
            )
    cust_lat, cust_lng = _customer_coords(row.get("order_id"))
    delivered = str(row.get("status")) == "delivered"
    return {
        "ride": out,
        "rider_latitude": None
        if delivered
        else (delivery or {}).get("current_latitude"),
        "rider_longitude": None
        if delivered
        else (delivery or {}).get("current_longitude"),
        "rider_updated_at": None
        if delivered
        else ((delivery or {}).get("location_updated_at")
              or (delivery or {}).get("updated_at")),
        "customer_latitude": cust_lat,
        "customer_longitude": cust_lng,
    }


def get_live_ride(rider_id: str, ride_id: str) -> dict[str, Any]:
    """Live ride for the rider who owns it (GET /rider/rides/{id}/live
    as the rider)."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    return _live_payload(row)


def get_live_ride_for_customer(ride_id: str, customer_id: str) -> dict[str, Any]:
    """Live ride for the customer who owns the order (same endpoint,
    customer JWT). 404 when the ride is missing OR belongs to another
    customer — the caller cannot tell which."""
    row = _get_ride_by_id(ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if _customer_id_for_order(row.get("order_id")) != customer_id:
        raise HTTPException(status_code=404, detail="Ride not found.")
    return _live_payload(row)


def get_live_ride_for_staff(ride_id: str) -> dict[str, Any]:
    """Live ride for staff/manager (same endpoint, X-Staff-Key)."""
    row = _get_ride_by_id(ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    return _live_payload(row)


def post_location(
    rider_id: str, ride_id: str, latitude: float, longitude: float
) -> None:
    """Live coordinates from the rider's phone onto the delivery row, so
    the customer's tracking screen moves. Same store as the staff-keyed
    endpoint in app/api/v1/rider.py (update_location)."""
    row = _get_ride(rider_id, ride_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Ride not found.")
    if row.get("status") not in ACTIVE_STATUSES:
        raise HTTPException(status_code=422, detail="This ride is not active.")
    delivery_id = row.get("delivery_id")
    if not delivery_id:
        raise HTTPException(status_code=404, detail="Delivery not found.")
    try:
        updated = rider_service.update_location(delivery_id, latitude, longitude)
    except Exception as exc:  # noqa: BLE001 - clean detail, never raw DB error
        logger.warning("location save failed for %s: %s", delivery_id, exc)
        raise HTTPException(
            status_code=503, detail="Live location could not be saved. Try again."
        ) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="Delivery not found.")


def get_performance(rider_id: str) -> dict[str, Any]:
    client = get_mobile_client()
    resp = (
        client.table(_RIDES).select("status,order_id").eq("rider_id", rider_id).execute()
    )
    rows = resp.data or []
    delivered = [r for r in rows if r.get("status") == "delivered"]
    value = 0.0
    earnings = 0.0
    for r in delivered:
        try:
            info = _order_info(r.get("order_id"))
        except Exception:  # noqa: BLE001 - one bad order never 500s performance
            continue
        value += info.get("total_amount", 0)
        # Rider earnings per ride = the order's delivery_fee (rider
        # v2). A null fee (coordinates were missing) contributes 0 —
        # earnings are never invented.
        earnings += info.get("delivery_fee") or 0
    try:
        # Count only — list_available_rides() enriches up to 50 offers
        # with per-order lookups, which stalled the Performance screen
        # for a number it only displays.
        resp = (
            get_mobile_client()
            .table(_DELIVERIES)
            .select("status")
            .is_("rider_id", "null")
            .limit(200)
            .execute()
        )
        available = _offer_rows(resp.data or [])[:50]
    except Exception as exc:  # noqa: BLE001 - count is nice-to-have only
        logger.warning("available count failed for rider %s: %s", rider_id, exc)
        available = []
    return {
        "delivered_count": len(delivered),
        "active_count": len([r for r in rows if r.get("status") in ACTIVE_STATUSES]),
        "cancelled_count": len([r for r in rows if r.get("status") == "cancelled"]),
        "available_count": len(available),
        "delivered_order_value": value,
        "total_earnings": round(earnings, 2),
    }


def list_notifications(rider_id: str) -> list[dict[str, Any]]:
    """Ride-event feed (no separate notifications table is written for
    riders in v1 — read-tracking would need a column that does not exist)."""
    client = get_mobile_client()
    resp = (
        client.table(_RIDES)
        .select("*")
        .eq("rider_id", rider_id)
        .order("updated_at", desc=True)
        .limit(20)
        .execute()
    )
    # In-app new-request notifications: unpicked offers waiting now
    # (derived from the same dispatch list; no extra table).
    offers = []
    try:
        for o in list_available_rides(rider_id)[:20]:
            offers.append({
                "id": f"offer-{o.get('delivery_id')}",
                "ride_id": None,
                "order_id": o.get("order_id"),
                "type": "new_request",
                "title": "New delivery request",
                "message": f"{o.get('shop_name') or o.get('pickup_address') or 'Shop'} -> {o.get('customer_name') or 'Customer'}"
                           + (f" · Rs {o['ride_fare']} fare" if o.get("ride_fare") is not None else "")
                           + (f" · {o['distance_km']} km" if o.get("distance_km") is not None else ""),
                "created_at": o.get("created_at"),
            })
    except Exception as exc:  # noqa: BLE001
        logger.warning("offer notifications failed: %s", exc)
    titles = {
        "accepted": "Ride accepted",
        "picked_up": "Order picked up",
        "delivered": "Order delivered",
        "cancelled": "Ride cancelled",
    }
    out = []
    for r in resp.data or []:
        status = str(r.get("status") or "")
        out.append(
            {
                "id": str(r.get("id")),
                "ride_id": str(r.get("id")),
                "order_id": r.get("order_id"),
                "type": status,
                "title": titles.get(status, "Ride update"),
                "message": f"Order {str(r.get('order_id') or '')[:8]} — {titles.get(status, status)}."
                if r.get("order_id")
                else titles.get(status, "Ride update"),
                "created_at": r.get("updated_at") or r.get("created_at"),
            }
        )
    return offers + out
