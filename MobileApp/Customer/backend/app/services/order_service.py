"""Order service: per-manager order creation (never merge), detail + timeline,
cancel, reorder.

Tables (bind exactly to the real mobile tables):
- customer_orders: id, customer_id, area_manager_id, address_id, status,
  customer_checkout (JSON), total_amount, currency, web_order_id,
  created_at, updated_at. A migration may add an `idempotency_key` TEXT
  column; the code never assumes it exists (see _persist_idempotency_key).
- customer_order_items: id, order_id, product_id, product_name,
  quantity, unit_price (may be created by a pending migration;
  inserts are best-effort).
- customer_cart_items: id, cart_id (= customer_id), product_id,
  quantity, unit_price, created_at, updated_at.
- customer_addresses: id, customer_id, ... (any delivery address row).
- customer_deliveries: id, order_id, customer_id, ..., events (JSON), status.
- customer_notifications: id, customer_id, title, body, kind, is_read,
  created_at.

Web project is read-only (select only) for the catalog — product name,
area manager mapping and prices come from the web `products` table — with
ONE exception: checkout mirrors each new order into the web shop_orders /
shop_order_items tables (see _sync_order_row_to_web, fail-open).
"""

import logging
import secrets
from datetime import date, datetime, timezone

from fastapi import HTTPException

from app.db.supabase_client import get_mobile_client, get_web_client
from app.services.cart_service import _is_available, _resolve_cart_id
from app.services import (
    batch_service,
    delivery_schedule,
    ledger_service,
    marketplace_service,
    payment_service,
    pricing_service,
    push_service,
)
from app.schemas.orders import (
    OrderItemOut,
    OrderListOut,
    OrderOut,
    ReorderOut,
    TimelineEvent,
)

logger = logging.getLogger(__name__)


def _new_code(exclude: str | None = None) -> str:
    """Cryptographically random 4-digit code, distinct from `exclude`
    so pickup and delivery codes for one order never match."""
    while True:
        code = f"{1000 + secrets.randbelow(9000)}"
        if code != exclude:
            return code

_ORDERS = "customer_orders"
_ITEMS = "customer_order_items"
_CART = "customer_cart_items"
_ADDRESSES = "customer_addresses"
_DELIVERIES = "customer_deliveries"
_NOTIFICATIONS = "customer_notifications"
_PRODUCTS = "products"
_SHOP_ORDERS = "shop_orders"
_SHOP_ITEMS = "shop_order_items"

STATUSES = (
    "pending",
    "accepted",
    "preparing",
    "dispatched",
    "delivered",
    "cancelled",
    "rejected",
)
CANCELLABLE_STATUSES = {"pending", "accepted"}


# ---------- local notification helper (never raises) ----------

def _notify(customer_id: str, title: str, body: str, kind: str = "order") -> None:
    """Insert into mobile.customer_notifications; failures never break the caller."""
    try:
        get_mobile_client().table(_NOTIFICATIONS).insert(
            {
                "customer_id": customer_id,
                "title": title,
                "body": body,
                "kind": kind,
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001 - notifications must not break orders
        logger.warning("notification insert failed: %s", exc)


# ---------- web catalog (read-only) ----------

def _fetch_product(product_id: str) -> dict:
    """Fetch one product row from the WEB project products table (select only)."""
    web = get_web_client()
    res = (
        web.table(_PRODUCTS)
        .select("*")
        .eq("id", product_id)
        .limit(1)
        .execute()
    )
    return res.data[0] if res.data else {}


def _product_name(product: dict) -> str:
    return product.get("name") or product.get("product_name") or ""


def _snapshot_price(product: dict) -> float:
    """Charged unit price: near-expiry dynamic AI price when it
    applies, else the discounted final price (single source of truth
    in batch_service, shared with cart). Order totals, dues/COD and
    JazzCash amounts all derive from this."""
    return batch_service.charged_price_for_product(product)


def _is_expired(product: dict) -> bool:
    """Expired exactly as the catalog defines it: the product's expires_on
    is a date before today, i.e. freshness_days is below 0. A product
    expiring today (freshness_days 0) is still orderable. The freshness
    category alone cannot tell this apart: batch_service.categorize_product
    labels both near-expiry and expired rows "C", so the gate uses the
    date itself. A missing or unparseable expires_on never counts as
    expired."""
    days = batch_service.freshness_days(product.get("expires_on"))
    return days is not None and days < 0


# ---------- row -> schema ----------

def _item_out(row: dict) -> OrderItemOut:
    unit_price = float(row.get("unit_price") or 0)
    quantity = int(row.get("quantity") or 0)
    return OrderItemOut(
        id=str(row.get("id", "")),
        order_id=str(row.get("order_id", "")),
        product_id=str(row.get("product_id", "")),
        product_name=str(row.get("product_name") or ""),
        quantity=quantity,
        unit_price=unit_price,
        line_total=round(unit_price * quantity, 2),
    )


def _timeline_event(entry) -> TimelineEvent:
    if isinstance(entry, str):
        return TimelineEvent(message=entry)
    if isinstance(entry, dict):
        # Staff writes delivery events as {status, at, note, by} (see
        # staff_service.set_order_status / assign_rider). Without this
        # mapping those keys were dropped by the schema and every
        # timeline row rendered blank (type/message/created_at empty).
        return TimelineEvent(
            type=str(entry.get("type") or entry.get("status") or ""),
            message=str(
                entry.get("message") or entry.get("body") or entry.get("note") or ""
            ),
            created_at=entry.get("created_at") or entry.get("at"),
        )
    return TimelineEvent(message=str(entry))


def _order_items(order_id: str) -> list[dict]:
    mobile = get_mobile_client()
    res = (
        mobile.table(_ITEMS)
        .select("*")
        .eq("order_id", order_id)
        .execute()
    )
    return res.data or []


def _delivery_timeline(order_id: str) -> list[TimelineEvent]:
    """Timeline = events JSON of the latest customer_deliveries row for the order."""
    mobile = get_mobile_client()
    res = (
        mobile.table(_DELIVERIES)
        .select("id,events,status,assigned_at")
        .eq("order_id", order_id)
        .order("assigned_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = res.data or []
    if not rows:
        return []
    events = rows[0].get("events") or []
    if not isinstance(events, list):
        events = [events]
    return [_timeline_event(e) for e in events]


def _order_ranks(rows: list[dict]) -> dict[str, int]:
    """Per-customer order number for each row: rank by creation time, oldest first.

    First order ever is #1; every status counts and every shop counts.
    (created_at, id) is the tie-break so the rank is stable across calls.
    """
    ordered = sorted(
        rows, key=lambda r: (str(r.get("created_at") or ""), str(r.get("id") or ""))
    )
    return {str(r.get("id")): i + 1 for i, r in enumerate(ordered)}


def customer_order_number(customer_id: str, order_id: str) -> int | None:
    """This customer's order number for one order (None when not found)."""
    mobile = get_mobile_client()
    res = (
        mobile.table(_ORDERS)
        .select("id,created_at")
        .eq("customer_id", customer_id)
        .execute()
    )
    return _order_ranks(res.data or []).get(str(order_id))


def _manager_info(manager_ids: list) -> dict[str, dict]:
    """Shop display info per area_manager_id, from the WEB project (read-only).

    {manager_id: {"name": center_name, "is_verified": bool,
    "has_iot_device": bool}}. The flags use the shared derivation in
    marketplace_service.manager_display_info (area_managers
    .verification_status + accepted milk_collections device_serial).
    Display-only: a lookup failure returns {} instead of breaking orders.
    """
    ids = [str(i) for i in dict.fromkeys(manager_ids) if i]
    if not ids:
        return {}
    try:
        rows = (
            get_web_client()
            .table("area_managers")
            .select("id,center_name,verification_status")
            .in_("id", ids)
            .execute()
            .data
            or []
        )
    except Exception as exc:  # noqa: BLE001 - shop name must not break orders
        logger.warning("manager info lookup failed: %s", exc)
        return {}
    flags = marketplace_service.manager_display_info(rows)
    out: dict[str, dict] = {}
    for r in rows:
        mid = str(r.get("id"))
        out[mid] = {
            "name": str(r.get("center_name") or ""),
            "is_verified": bool(flags.get(mid, {}).get("is_verified")),
            "has_iot_device": bool(flags.get(mid, {}).get("has_iot_device")),
        }
    return out


def _opt_float(v) -> float | None:
    """Best-effort float coercion for NUMERIC columns (PostgREST may
    return them as strings); None when absent or unparseable."""
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def _order_out(row: dict, with_items: bool = True, with_timeline: bool = True, order_number: int | None = None, manager_name: str | None = None, manager_flags: dict | None = None) -> OrderOut:
    checkout = row.get("customer_checkout") or {}
    order_id = str(row.get("id", ""))
    items = [_item_out(r) for r in _order_items(order_id)] if with_items else []
    timeline = _delivery_timeline(order_id) if with_timeline else []
    return OrderOut(
        id=order_id,
        customer_id=str(row.get("customer_id", "")),
        area_manager_id=str(row.get("area_manager_id", "")),
        address_id=str(row.get("address_id", "")),
        status=str(row.get("status") or "pending"),
        payment_method=str(checkout.get("payment_method") or ""),
        note=checkout.get("note"),
        total_amount=float(row.get("total_amount") or 0),
        currency=str(row.get("currency") or "PKR"),
        created_at=row.get("created_at"),
        order_number=order_number,
        manager_name=manager_name,
        manager_is_verified=bool((manager_flags or {}).get("is_verified")),
        manager_has_iot_device=bool((manager_flags or {}).get("has_iot_device")),
        # v4: bank-transfer receipt path (storage path, NOT a URL) + pickup/
        # delivery fulfilment. Typed columns first; the checkout JSON
        # payload is the fallback (orders placed while the columns lagged).
        payment_receipt_path=row.get("payment_receipt_path"),
        fulfilment_type=row.get("fulfilment_type") or checkout.get("fulfilment_type"),
        distance_km=_opt_float(row.get("distance_km") if row.get("distance_km") is not None else checkout.get("distance_km")),
        delivery_fee=_opt_float(row.get("delivery_fee") if row.get("delivery_fee") is not None else checkout.get("delivery_fee")),
        delivery_code=(str(checkout.get("delivery_code")) if checkout.get("delivery_code") else None),
        **delivery_schedule.schedule_fields(checkout),
        items=items,
        timeline=timeline,
    )


def _get_order_or_404(customer_id: str, order_id: str) -> dict:
    mobile = get_mobile_client()
    res = (
        mobile.table(_ORDERS)
        .select("*")
        .eq("id", order_id)
        .eq("customer_id", customer_id)
        .limit(1)
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=404, detail="Order not found.")
    pull_web_status(res.data)
    return res.data[0]


# Web shop order statuses use a different vocabulary from the mobile one:
# the web Board has no accepted/rejected columns. accepted maps to pending
# (the Board's first column) and rejected maps to cancelled (a dead order).
_WEB_STATUS_MAP = {
    "pending": "pending",
    "accepted": "pending",
    "preparing": "preparing",
    "dispatched": "out_for_delivery",
    "delivered": "delivered",
    "cancelled": "cancelled",
    "rejected": "cancelled",
}


# Reverse map (web Board -> mobile): the manager web writes shop_orders
# directly, so mobile must pull that status back or the customer app
# never sees manager-side changes (sync was mobile -> web only).
# Web 'pending' is ambiguous (mobile pending AND accepted both map to
# it), so it never changes a mobile row. Forward-only by rank, except
# cancelled, which applies to any non-delivered order.
_WEB_TO_MOBILE_STATUS = {
    "preparing": "preparing",
    "out_for_delivery": "dispatched",
    "dispatched": "dispatched",
    "delivered": "delivered",
    "cancelled": "cancelled",
    "rejected": "cancelled",
}
_MOBILE_STATUS_RANK = {
    "pending": 0, "accepted": 1, "preparing": 2,
    "dispatched": 3, "delivered": 4,
}


def pull_web_status(rows: list[dict]) -> None:
    """Reconcile mobile order rows with their web shop_orders mirror.

    Manager-web status changes (preparing / out_for_delivery /
    delivered / cancelled) are written back onto customer_orders and
    onto the passed row dicts, so list/detail/staff reads show the
    manager's latest status. Fail-open: any web/mobile hiccup leaves
    rows untouched and never breaks the read."""
    targets = [r for r in rows if r.get("web_order_id")]
    if not targets:
        return
    try:
        web_rows = (
            get_web_client()
            .table(_SHOP_ORDERS)
            .select("id,status")
            .in_("id", [str(r["web_order_id"]) for r in targets])
            .execute()
            .data
            or []
        )
    except Exception as exc:  # noqa: BLE001 - fail-open read path
        logger.warning("shop_orders status pull failed: %s", exc)
        return
    web_status = {str(w.get("id")): str(w.get("status") or "") for w in web_rows}
    for row in targets:
        mapped = _WEB_TO_MOBILE_STATUS.get(web_status.get(str(row["web_order_id"]), ""))
        current = str(row.get("status") or "pending")
        if not mapped or mapped == current or current in ("delivered", "cancelled", "rejected"):
            continue
        if mapped != "cancelled" and _MOBILE_STATUS_RANK.get(mapped, -1) <= _MOBILE_STATUS_RANK.get(current, -1):
            continue
        try:
            get_mobile_client().table(_ORDERS).update(
                {"status": mapped, "updated_at": datetime.now(timezone.utc).isoformat()}
            ).eq("id", row.get("id")).execute()
        except Exception as exc:  # noqa: BLE001 - fail-open
            logger.warning("customer_orders status pull-back failed for %s: %s", row.get("id"), exc)
            continue
        row["status"] = mapped


def _sync_mirror_status(web_order_id: str | None, mobile_status: str) -> None:
    """Update the mirrored web shop_orders row to the mapped web status.

    Fail-open by design: ANY failure is logged and swallowed — the
    mobile status change must never fail because the web mirror did.
    No-op when the order has no web mirror or the status has no mapping.
    Called after set_order_status (staff) and cancel_order (customer).
    """
    if not web_order_id:
        return
    web_status = _WEB_STATUS_MAP.get(str(mobile_status))
    if web_status is None:
        logger.info(
            "shop_orders status sync skipped: no web mapping for %s",
            mobile_status,
        )
        return
    try:
        get_web_client().table(_SHOP_ORDERS).update({"status": web_status}).eq(
            "id", str(web_order_id)
        ).execute()
    except Exception as exc:  # noqa: BLE001 - fail-open: never break the caller
        logger.warning(
            "shop_orders status sync failed for %s: %s", web_order_id, exc
        )


# ---------- checkout ----------

def _ensure_dispatch_delivery(order_row: dict) -> None:
    """Create the unassigned customer_deliveries row that broadcasts a
    DELIVERY order to online riders (inDrive dispatch), with the 4-digit
    delivery code the customer reads to the rider at the door. No-op for
    pickup orders and when a delivery row already exists (idempotent —
    safe to call again on an idempotent checkout replay). Fail-open by
    design: a dispatch failure is logged and never fails checkout.
    Requires SQL 15 (customer_deliveries.delivery_code) to be applied;
    until then the insert fails quietly and the order is simply not
    broadcast yet."""
    if (order_row.get("fulfilment_type") or "").lower() != "delivery":
        return
    order_id = str(order_row.get("id"))
    try:
        mobile = get_mobile_client()
        try:
            existing = (
                mobile.table(_DELIVERIES)
                .select("id,delivery_code,pickup_code")
                .eq("order_id", order_id)
                .limit(1)
                .execute()
            )
        except Exception:  # pickup_code column is staged SQL 20
            existing = (
                mobile.table(_DELIVERIES)
                .select("id,delivery_code")
                .eq("order_id", order_id)
                .limit(1)
                .execute()
            )
        if existing.data:
            # Heal code copies: checkout JSON is the source of truth
            # (manager shows pickup, customer shows delivery). Mint
            # only missing/equal codes, persist, mirror to the row so
            # every screen and the rider verify agree on one pair.
            checkout = dict(order_row.get("customer_checkout") or {})
            code = str(checkout.get("delivery_code") or "").strip() or \
                str(existing.data[0].get("delivery_code") or "").strip() or _new_code()
            pickup_code = str(checkout.get("pickup_code") or "").strip() or \
                str(existing.data[0].get("pickup_code") or "").strip()
            if not pickup_code or pickup_code == code:
                pickup_code = _new_code(exclude=code)
            if checkout.get("delivery_code") != code or checkout.get("pickup_code") != pickup_code:
                checkout["delivery_code"] = code
                checkout["pickup_code"] = pickup_code
                order_row["customer_checkout"] = checkout
                try:
                    mobile.table(_ORDERS).update(
                        {"customer_checkout": checkout}).eq("id", order_id).execute()
                except Exception:
                    pass
            if str(existing.data[0].get("delivery_code") or "") != code or \
                    str(existing.data[0].get("pickup_code") or "") != pickup_code:
                try:
                    mobile.table(_DELIVERIES).update(
                        {"delivery_code": code, "pickup_code": pickup_code}
                    ).eq("id", existing.data[0]["id"]).execute()
                except Exception:
                    try:
                        mobile.table(_DELIVERIES).update(
                            {"delivery_code": code}
                        ).eq("id", existing.data[0]["id"]).execute()
                    except Exception:
                        pass
            return
        now = datetime.now(timezone.utc).isoformat()
                # Separate stable pair, generated once at checkout in
        # customer_checkout JSON: delivery_code (customer shows it,
        # rider enters it at the door) and pickup_code (manager
        # shows it, rider enters it at the shop). Never equal.
        checkout = dict(order_row.get("customer_checkout") or {})
        code = str(checkout.get("delivery_code") or "").strip() or _new_code()
        pickup_code = str(checkout.get("pickup_code") or "").strip()
        if not pickup_code or pickup_code == code:
            pickup_code = _new_code(exclude=code)
        if checkout.get("pickup_code") != pickup_code or checkout.get("delivery_code") != code:
            checkout["pickup_code"] = pickup_code
            checkout["delivery_code"] = code
            order_row["customer_checkout"] = checkout
            try:
                mobile.table(_ORDERS).update({"customer_checkout": checkout}).eq("id", order_id).execute()
            except Exception:
                pass
        _dispatch_row = {
                "order_id": order_id,
                "customer_id": order_row.get("customer_id"),
                "status": "pending",
                "delivery_code": code,
                "pickup_code": pickup_code,
                "events": [
                    {
                        "status": "pending",
                        "at": now,
                        "note": "Delivery order placed — waiting for a rider.",
                    }
                ],
                "assigned_at": now,
            }
        try:
            mobile.table(_DELIVERIES).insert(_dispatch_row).execute()
        except Exception:
            # pickup_code column is staged SQL 20; retry without it
            # (code still lives in customer_checkout JSON).
            _dispatch_row.pop("pickup_code", None)
            mobile.table(_DELIVERIES).insert(_dispatch_row).execute()
        # Broadcast to every approved online rider (in-app list already
        # shows the unassigned delivery; this is the phone push).
        push_service.push_to_online_riders(
            "New delivery request",
            "A new order is waiting. Open ApnaDairy to accept the ride.",
            kind="new_request",
            data={"order_id": order_id},
        )
        web_order_id = order_row.get("web_order_id")
        if web_order_id:
            try:
                get_web_client().table("delivery_codes").upsert(
                    {
                        "order_kind": "shop",
                        "order_id": str(web_order_id),
                        "code": code,
                        "attempts": 0,
                    },
                    on_conflict="order_kind,order_id",
                ).execute()
            except Exception as exc:  # noqa: BLE001 - fail-open
                logger.warning(
                    "unified delivery code web sync failed for order %s: %s",
                    order_id, exc,
                )
    except Exception as exc:  # noqa: BLE001 - dispatch must never break checkout
        logger.warning(
            "dispatch delivery row failed for order %s: %s", order_id, exc
        )

def _ensure_pickup_code(order_row: dict) -> None:
    """Pickup orders get no rider dispatch row, but they still need the
    unified code: the customer shows it at the shop and the manager
    verifies it on web (delivery_codes). The code lives in
    customer_checkout JSON (order detail/success read it there); this
    generates+persists one for older/replayed orders that lack it and
    upserts the web row. Fail-open: never breaks checkout."""
    if (order_row.get("fulfilment_type") or "").lower() != "pickup":
        return
    try:
        checkout = dict(order_row.get("customer_checkout") or {})
        code = str(checkout.get("delivery_code") or "")
        if not code:
            code = _new_code(exclude=str(checkout.get("pickup_code") or "") or None)
            checkout["delivery_code"] = code
            order_row["customer_checkout"] = checkout
            get_mobile_client().table(_ORDERS).update(
                {"customer_checkout": checkout}
            ).eq("id", str(order_row.get("id"))).execute()
        web_order_id = order_row.get("web_order_id")
        if web_order_id:
            get_web_client().table("delivery_codes").upsert(
                {"order_kind": "shop", "order_id": str(web_order_id),
                 "code": code, "attempts": 0},
                on_conflict="order_kind,order_id",
            ).execute()
    except Exception as exc:  # noqa: BLE001 - fail-open
        logger.warning("pickup code sync failed for order %s: %s",
                       order_row.get("id"), exc)

def _find_orders_by_idempotency(customer_id: str, key: str) -> list[dict]:
    """Return this customer's orders whose customer_checkout.idempotency_key == key."""
    mobile = get_mobile_client()
    res = (
        mobile.table(_ORDERS)
        .select("*")
        .eq("customer_id", customer_id)
        .execute()
    )
    out = []
    for row in res.data or []:
        checkout = row.get("customer_checkout") or {}
        if checkout.get("idempotency_key") == key:
            out.append(row)
    return out


def _persist_idempotency_key(order_id: str, key: str) -> None:
    """Best-effort: set the idempotency_key column if the migration added it.

    The key is always stored inside customer_checkout JSON as well, so the
    column is a convenience only — never assume it exists.
    """
    try:
        get_mobile_client().table(_ORDERS).update(
            {"idempotency_key": key}
        ).eq("id", order_id).execute()
    except Exception as exc:  # noqa: BLE001 - column may not exist yet
        logger.info("idempotency_key column not available: %s", exc)


def _insert_order_items(order_id: str, lines: list[dict]) -> None:
    """Best-effort insert into customer_order_items (table may not exist yet)."""
    try:
        get_mobile_client().table(_ITEMS).insert(
            [
                {
                    "order_id": order_id,
                    "product_id": line["product_id"],
                    "product_name": line["product_name"],
                    "quantity": line["quantity"],
                    "unit_price": line["unit_price"],
                }
                for line in lines
            ]
        ).execute()
    except Exception as exc:  # noqa: BLE001 - migration table may not exist
        logger.info("customer_order_items insert skipped: %s", exc)


def _require_verified_and_clear_dues(customer_id: str) -> None:
    """Checkout gates (locked story): the customer must be verified
    (customer_profiles.verification_status == 'approved') and must have no
    outstanding dues — no unpaid orders and no negative ledger balance.
    Mirrors the _require_verified gate in the permanent router."""
    mobile = get_mobile_client()
    profile = (
        mobile.table("customer_profiles")
        .select("verification_status")
        .eq("id", customer_id)
        .limit(1)
        .execute()
    )
    if not profile.data or profile.data[0].get("verification_status") != "approved":
        raise HTTPException(
            status_code=403,
            detail="Only verified customers can place orders. Complete verification first.",
        )
    _unpaid, dues_total = payment_service.compute_dues(mobile, customer_id)
    if dues_total > 0:
        raise HTTPException(
            status_code=403,
            detail="You have unpaid orders. Clear your dues before placing a new order.",
        )
    balance = ledger_service.get_ledger(customer_id)["balance"]
    if balance < 0:
        raise HTTPException(
            status_code=403,
            detail="You have outstanding subscription dues. Clear your dues before placing a new order.",
        )



def _format_delivery_address(snapshot: dict) -> str:
    """One-line delivery address for the web shop order row."""
    parts = [
        str(snapshot.get("address_line") or "").strip(),
        str(snapshot.get("city") or "").strip(),
    ]
    text = ", ".join(p for p in parts if p)
    if text:
        return text
    return str(snapshot.get("label") or "").strip()


def _sync_order_row_to_web(
    order_row: dict,
    lines: list[dict] | None = None,
    address_snapshot: dict | None = None,
) -> None:
    """Mirror one mobile customer order into the WEB shop_orders tables.

    Fail-open by design: ANY failure is logged and swallowed \u2014 the
    customer's mobile order must never fail because the web mirror did.
    Called after each mobile insert in checkout(), and again for retried
    (idempotent) orders whose web_order_id is still empty.

    Mapping (mobile customer_orders -> web shop_orders):
    - area_manager_id: same web area_managers id (products come from web).
    - customer_id: NULL \u2014 mobile auth ids have no web profiles row, and
      shop_orders.customer_id is a FK to web profiles (inserting the mobile
      id would violate it). Identity travels via customer_name/phone.
    - customer_name/phone: mobile customer_profiles, address phone fallback.
    - channel: 'app' (the admin's app-order channel, same as its SQL flow).
    - delivery_address: address_line + city from the checkout snapshot.
    - status: 'pending' (the admin Board's first column).
    - payment_method: checkout's payment_method ('cod' | 'jazzcash' only;
      web SQL 46 column — the insert fails until 46 is applied,
      but the sync is fail-open so checkout itself is never affected).
    - total_amount: the mobile order total.
    Items go to shop_order_items (line_total is a generated column, so it
    is never inserted explicitly). On success the mobile row's web_order_id
    is set to the new shop order id (the back-reference).
    """
    try:
        checkout = order_row.get("customer_checkout") or {}
        if lines is None:
            lines = checkout.get("items") or []
        if address_snapshot is None:
            address_snapshot = checkout.get("address_snapshot") or {}
        valid_lines = [
            line
            for line in lines
            if int(line.get("quantity") or 0) > 0
            and float(line.get("unit_price") or 0) >= 0
        ]
        if not valid_lines:
            logger.info(
                "shop_orders sync skipped: no valid lines for order %s",
                order_row.get("id"),
            )
            return

        mobile = get_mobile_client()
        profile = (
            mobile.table("customer_profiles")
            .select("first_name,last_name,phone")
            .eq("id", order_row.get("customer_id"))
            .limit(1)
            .execute()
        )
        prof = (profile.data or [{}])[0]
        full_name = " ".join(
            part
            for part in [prof.get("first_name"), prof.get("last_name")]
            if part
        ).strip()
        customer_name = full_name or "Customer"
        customer_phone = prof.get("phone") or address_snapshot.get("phone")

        # Resolve each line against the WEB catalog for the item columns
        # the admin displays (category/milk_type/unit come from products).
        item_rows: list[dict] = []
        for line in valid_lines:
            product = _fetch_product(str(line["product_id"]))
            category = product.get("category")
            unit = product.get("unit")
            if not category or not unit:
                logger.info(
                    "shop_orders sync: skipping line %s (no category/unit)",
                    line["product_id"],
                )
                continue
            item_rows.append(
                {
                    "product_id": str(line["product_id"]),
                    "name": line.get("product_name") or _product_name(product),
                    "category": category,
                    "milk_type": product.get("milk_type"),
                    "unit": unit,
                    "quantity": int(line["quantity"]),
                    "unit_price": float(line["unit_price"]),
                }
            )
        if not item_rows:
            logger.info(
                "shop_orders sync skipped: no resolvable items for order %s",
                order_row.get("id"),
            )
            return

        web = get_web_client()
        shop = (
            web.table(_SHOP_ORDERS)
            .insert(
                {
                    "area_manager_id": order_row.get("area_manager_id"),
                    "customer_id": None,
                    "customer_name": customer_name,
                    "customer_phone": customer_phone,
                    "channel": "app",
                    "delivery_address": _format_delivery_address(address_snapshot),
                    "status": "pending",
                    "payment_method": checkout.get("payment_method"),
                    "total_amount": float(order_row.get("total_amount") or 0),
                }
            )
            .execute()
        )
        if not shop.data:
            logger.warning(
                "shop_orders sync: web insert returned no row for order %s",
                order_row.get("id"),
            )
            return
        shop_id = str(shop.data[0]["id"])
        order_row["web_order_id"] = shop_id
        # Scheduled date/time + shop->customer distance/fee for the
        # manager web board. Separate best-effort update: if the web
        # columns are not migrated yet (supabase/54), the mirror row
        # above still stands and only these display fields wait.
        try:
            sched = delivery_schedule.schedule_fields(checkout)
            extra = {
                "note": checkout.get("note"),
                "delivery_type": checkout.get("fulfilment_type") or "delivery",
                "delivery_fee": checkout.get("delivery_fee"),
                "distance_km": checkout.get("distance_km"),
                "customer_lat": address_snapshot.get("latitude"),
                "customer_lng": address_snapshot.get("longitude"),
                "delivery_timing": sched["delivery_timing"],
                "scheduled_date": sched["scheduled_date"],
                "scheduled_time_slot": sched["scheduled_time_slot"],
            }
            web.table(_SHOP_ORDERS).update(
                {k: v for k, v in extra.items() if v is not None}
            ).eq("id", shop_id).execute()
        except Exception as exc:  # noqa: BLE001 - display fields only
            logger.info("shop_orders schedule/distance update skipped: %s", exc)
        try:
            web.table(_SHOP_ITEMS).insert(
                [{**item, "order_id": shop_id} for item in item_rows]
            ).execute()
        except Exception as exc:  # noqa: BLE001 - keep no item-less shop row
            logger.warning(
                "shop_orders sync: items insert failed for order %s (%s); removing shop row",
                order_row.get("id"),
                exc,
            )
            try:
                web.table(_SHOP_ORDERS).delete().eq("id", shop_id).execute()
            except Exception as cleanup_exc:  # noqa: BLE001 - best effort
                logger.warning(
                    "shop_orders sync: shop row cleanup failed for %s: %s",
                    shop_id,
                    cleanup_exc,
                )
            return

        # Back-reference: mobile order now points at its web shop order.
        try:
            mobile.table(_ORDERS).update({"web_order_id": shop_id}).eq(
                "id", order_row.get("id")
            ).execute()
        except Exception as exc:  # noqa: BLE001 - mirror already exists
            logger.info(
                "shop_orders sync: web_order_id update skipped for order %s: %s",
                order_row.get("id"),
                exc,
            )
    except Exception as exc:  # noqa: BLE001 - fail-open: never break checkout
        logger.warning(
            "shop_orders sync failed for order %s: %s",
            order_row.get("id"),
            exc,
        )

def checkout(
    customer_id: str,
    address_id: str,
    payment_method: str,
    note: str | None,
    idempotency_key: str | None = None,
    items: list[dict] | None = None,
    fulfilment_type: str | None = None,
    distance_km: float | None = None,
    delivery_fee: float | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
    delivery_timing: str | None = None,
    scheduled_date: str | None = None,
    scheduled_time_slot: str | None = None,
) -> list[OrderOut]:
    """Create ONE customer_orders row per area manager.

    Cart mode (items is None): lines come from the caller's cart, which
    is cleared after every order row is created. Direct mode (items is a
    list of {product_id, quantity}, Order Now): the cart is never read
    and never touched. Both modes share the same per-manager grouping,
    web mirror, idempotency, and unverified/dues 403 gates, and the
    returned orders carry the per-customer order_number.

    Each new order is also mirrored into the WEB shop_orders tables
    (fail-open: a mirror failure never fails the customer's order).

    Idempotency: when a key is given and matching orders already exist for
    this customer, the existing orders are returned (200) without duplicating.
    """
    mobile = get_mobile_client()
    direct = items is not None

    # 0. Idempotency check comes FIRST: a retried request has an empty cart
    #    (the first attempt cleared it), so the cart-empty 404 must not fire.
    if idempotency_key:
        existing = _find_orders_by_idempotency(customer_id, idempotency_key)
        if existing:
            # Heal mirrors missed on the first attempt (rows that already
            # have a web_order_id are skipped, so no duplicate shop rows).
            for row in existing:
                if not row.get("web_order_id"):
                    _sync_order_row_to_web(row)
                # Heal a dispatch row missed on the first attempt too.
                _ensure_dispatch_delivery(row)
                _ensure_pickup_code(row)
            return [
                _order_out(
                    r,
                    order_number=customer_order_number(customer_id, str(r.get("id"))),
                )
                for r in existing
            ]

    # 0b. Story gates run before any new order is created (but after the
    #     idempotency check, so retrying an already-placed order still
    #     returns the existing orders).
    _require_verified_and_clear_dues(customer_id)

    # 0c. v4 fulfilment normalisation: pickup is always Rs 0 with no
    #     distance. An unexpected value is a 400, not a silent default.
    #     Rider v2: a delivery fee is computed SERVER-side per manager
    #     below (variable pricing) whenever the shop + address
    #     coordinates are available, ignoring the client-quoted
    #     distance_km/delivery_fee. The client values are only kept as
    #     a fallback while shop coordinates are not set up yet (quote
    #     basis "unavailable"); with no client distance either, the fee
    #     stays None and the manager confirms it manually.
    if fulfilment_type is not None and fulfilment_type not in ("pickup", "delivery"):
        raise HTTPException(status_code=400, detail="Invalid fulfilment type.")
    if fulfilment_type == "pickup":
        distance_km, delivery_fee = None, 0.0
    elif fulfilment_type == "delivery" and distance_km is None:
        delivery_fee = None
    # Scheduled delivery must carry the real chosen date + time slot;
    # anything else is a 400, never a silently unscheduled order.
    if delivery_timing is not None and delivery_timing not in ("now", "fast", "schedule"):
        raise HTTPException(status_code=400, detail="Invalid delivery timing.")
    if delivery_timing == "schedule":
        try:
            chosen = date.fromisoformat(str(scheduled_date or "")[:10])
        except ValueError:
            raise HTTPException(
                status_code=400, detail="Pick a date for scheduled delivery."
            )
        if chosen < date.today():
            raise HTTPException(
                status_code=400, detail="Scheduled date cannot be in the past."
            )
        if not str(scheduled_time_slot or "").strip():
            raise HTTPException(
                status_code=400, detail="Pick a time slot for scheduled delivery."
            )
        scheduled_date = chosen.isoformat()
        scheduled_time_slot = str(scheduled_time_slot).strip()
    else:
        scheduled_date = scheduled_time_slot = None

    # 1. Source lines: direct items (Order Now) or the cart.
    if direct:
        if not items:
            raise HTTPException(status_code=400, detail="No items to order.")
        raw_lines = [
            {"product_id": str(item["product_id"]), "quantity": int(item["quantity"])}
            for item in items
        ]
    else:
        cart_id = _resolve_cart_id(customer_id)
        cart = (
            mobile.table(_CART)
            .select("*")
            .eq("cart_id", cart_id)
            .execute()
        )
        cart_rows = cart.data or []
        if not cart_rows:
            raise HTTPException(status_code=404, detail="Cart is empty.")
        raw_lines = [
            {
                "product_id": str(line["product_id"]),
                "quantity": int(line.get("quantity") or 0),
                "unit_price": line.get("unit_price"),
            }
            for line in cart_rows
        ]

    # 2. Address must belong to the caller.
    addr = (
        mobile.table(_ADDRESSES)
        .select("*")
        .eq("id", address_id)
        .eq("customer_id", customer_id)
        .limit(1)
        .execute()
    )
    if not addr.data:
        raise HTTPException(status_code=404, detail="Address not found.")
    address_snapshot = addr.data[0]

    # 3. Resolve each line against the WEB catalog (read-only) and
    #    group lines BY area_manager_id — never merge managers. Direct
    #    lines are availability-checked here (cart lines were validated
    #    at add time); the price always comes from the catalog snapshot.
    groups: dict[str, list[dict]] = {}
    for line in raw_lines:
        product = _fetch_product(str(line["product_id"]))
        if not product:
            raise HTTPException(
                status_code=404,
                detail=f"Product {line['product_id']} not available.",
            )
        # Expired products can never be ordered, in cart mode or direct
        # (Order Now) mode. The gate runs here, before any order row is
        # created, so a mixed cart places nothing at all.
        if _is_expired(product):
            raise HTTPException(
                status_code=400,
                detail="This product has expired and cannot be ordered.",
            )
        if direct and not _is_available(product):
            raise HTTPException(
                status_code=400,
                detail=f"Product {line['product_id']} is not available.",
            )
        manager_id = product.get("area_manager_id")
        if not manager_id:
            raise HTTPException(
                status_code=400,
                detail=f"Product {line['product_id']} has no area manager.",
            )
        quantity = int(line.get("quantity") or 0)
        # Always recompute the charged price from the catalog at
        # checkout (near-expiry dynamic price included); a stored
        # cart snapshot may predate the markdown.
        unit_price = _snapshot_price(product)
        groups.setdefault(str(manager_id), []).append(
            {
                "product_id": str(line["product_id"]),
                "product_name": _product_name(product),
                "quantity": quantity,
                "unit_price": unit_price,
                "line_total": round(unit_price * quantity, 2),
            }
        )

    # 4. One order row per manager.
    placed: list[dict] = []
    for manager_id, lines in groups.items():
        total = round(sum(line["line_total"] for line in lines), 2)
        # Rider v2 server-side delivery fee, per manager (each shop has
        # its own distance to the customer): quote from the shop
        # coordinates (web area_managers) to the delivery address
        # coordinates. When the quote is available it REPLACES the
        # client-quoted distance/fee entirely. Basis "unavailable"
        # (coordinates missing) keeps the client-quoted fallback for
        # now; the basis is recorded in the checkout JSON so a stored
        # fee is always traceable to how it was derived.
        order_distance_km, order_delivery_fee = distance_km, delivery_fee
        delivery_fee_basis = None
        if fulfilment_type == "delivery":
            quote = pricing_service.quote_delivery(
                manager_id,
                address_snapshot.get("latitude")
                if address_snapshot.get("latitude") is not None
                else latitude,
                address_snapshot.get("longitude")
                if address_snapshot.get("longitude") is not None
                else longitude,
            )
            delivery_fee_basis = quote["basis"]
            if quote["basis"] != "unavailable":
                order_distance_km = quote["distance_km"]
                order_delivery_fee = quote["delivery_fee"]
            elif order_distance_km is not None:
                delivery_fee_basis = "client_quoted"
        _delivery_code = _new_code()
        checkout_payload = {
            "items": lines,
            "address_snapshot": address_snapshot,
            "payment_method": payment_method,
            "note": note,
            "idempotency_key": idempotency_key,
            # v4 fulfilment, also stored as typed columns below (SQL 13).
            "fulfilment_type": fulfilment_type,
            "distance_km": order_distance_km,
            "delivery_fee": order_delivery_fee,
            "delivery_fee_basis": delivery_fee_basis,
            # Structured schedule + the pin the fee was quoted to, so
            # rider/manager/customer all show the same date/time and
            # shop -> customer distance (note keeps a human copy).
            "delivery_timing": delivery_timing,
            "scheduled_date": scheduled_date,
            "scheduled_time_slot": scheduled_time_slot,
            "scheduled_label": delivery_schedule.scheduled_label(
                scheduled_date, scheduled_time_slot
            ),
            "delivery_latitude": (
                address_snapshot.get("latitude")
                if address_snapshot.get("latitude") is not None
                else latitude
            ),
            "delivery_longitude": (
                address_snapshot.get("longitude")
                if address_snapshot.get("longitude") is not None
                else longitude
            ),
            # Unified 4-digit code for pickup AND delivery (see
            # _ensure_dispatch_delivery / _ensure_pickup_code).
            "delivery_code": _delivery_code,
            # SEPARATE manager->rider pickup code (never shown to
            # customer/rider payloads; manager reads it via staff API,
            # rider enters it at the shop to mark picked_up).
            "pickup_code": _new_code(exclude=_delivery_code),
        }
        ins = (
            mobile.table(_ORDERS)
            .insert(
                {
                    "customer_id": customer_id,
                    "area_manager_id": manager_id,
                    "address_id": address_id,
                    "status": "pending",
                    "customer_checkout": checkout_payload,
                    # v4 fulfilment columns (SQL 13 must run BEFORE this
                    # backend deploys — ADD COLUMN IF NOT EXISTS).
                    "fulfilment_type": fulfilment_type,
                    "distance_km": order_distance_km,
                    "delivery_fee": order_delivery_fee,
                    "total_amount": total,
                    "currency": "PKR",
                }
            )
            .execute()
        )
        if not ins.data:
            raise HTTPException(
                status_code=500, detail="Could not place order. Try again."
            )
        order_row = ins.data[0]
        placed.append(order_row)

        if idempotency_key:
            _persist_idempotency_key(str(order_row.get("id")), idempotency_key)
        _insert_order_items(str(order_row.get("id")), lines)
        _sync_order_row_to_web(
            order_row, lines=lines, address_snapshot=address_snapshot
        )

        # inDrive dispatch: a delivery order is broadcast to online
        # riders the moment it is placed. Pickup orders get no delivery
        # row and no broadcast.
        _ensure_dispatch_delivery(order_row)
        _ensure_pickup_code(order_row)

        _notify(
            customer_id,
            "Order placed",
            f"Your order of Rs {total} is pending with the area manager.",
            kind="order",
        )

    # 5. Clear the cart only after every order row was created — and only
    #    in cart mode. A direct (Order Now) checkout never touches the cart.
    if not direct:
        mobile.table(_CART).delete().eq("cart_id", cart_id).execute()

    return [
        _order_out(
            r, order_number=customer_order_number(customer_id, str(r.get("id")))
        )
        for r in placed
    ]


# ---------- orders ----------

def list_orders(
    customer_id: str,
    status: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> OrderListOut:
    mobile = get_mobile_client()
    res = (
        mobile.table(_ORDERS)
        .select("*")
        .eq("customer_id", customer_id)
        .execute()
    )
    rows = res.data or []
    pull_web_status(rows)
    # Numbers rank ALL the customer's orders (oldest first), so they are
    # computed before the status filter: a filtered list keeps the overall number.
    ranks = _order_ranks(rows)
    if status:
        rows = [r for r in rows if str(r.get("status")) == status]
    rows.sort(key=lambda r: str(r.get("created_at") or ""), reverse=True)
    total = len(rows)
    start = (page - 1) * page_size
    page_rows = rows[start : start + page_size]
    info = _manager_info([r.get("area_manager_id") for r in page_rows])
    return OrderListOut(
        orders=[
            _order_out(
                r,
                with_items=True,
                with_timeline=False,
                order_number=ranks.get(str(r.get("id"))),
                manager_name=(info.get(str(r.get("area_manager_id"))) or {}).get("name") or None,
                manager_flags=info.get(str(r.get("area_manager_id"))),
            )
            for r in page_rows
        ],
        page=page,
        page_size=page_size,
        total=total,
    )


def get_order_detail(customer_id: str, order_id: str) -> OrderOut:
    row = _get_order_or_404(customer_id, order_id)
    info = _manager_info([row.get("area_manager_id")])
    return _order_out(
        row,
        with_items=True,
        with_timeline=True,
        order_number=customer_order_number(customer_id, order_id),
        manager_name=(info.get(str(row.get("area_manager_id"))) or {}).get("name") or None,
        manager_flags=info.get(str(row.get("area_manager_id"))),
    )


def cancel_order(customer_id: str, order_id: str) -> OrderOut:
    row = _get_order_or_404(customer_id, order_id)
    status = str(row.get("status") or "")
    if status not in CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Order cannot be cancelled in status '{status}'.",
        )
    upd = (
        get_mobile_client()
        .table(_ORDERS)
        .update({"status": "cancelled"})
        .eq("id", order_id)
        .eq("customer_id", customer_id)
        .execute()
    )
    updated = upd.data[0] if upd.data else {**row, "status": "cancelled"}
    # Chat closes/purges on cancellation too (his rule), dispatch row
    # cancelled so riders are never offered a cancelled order.
    try:
        get_mobile_client().table(_DELIVERIES).update(
            {"status": "cancelled", "messages": []}
        ).eq("order_id", order_id).execute()
    except Exception as exc:  # noqa: BLE001 - fail-open
        logger.warning("cancel dispatch purge failed for %s: %s", order_id, exc)
    # Mirror the cancellation to the web shop order (fail-open).
    _sync_mirror_status(row.get("web_order_id"), "cancelled")
    _notify(
        customer_id,
        "Order cancelled",
        f"Your order of Rs {float(row.get('total_amount') or 0)} was cancelled.",
        kind="order",
    )
    info = _manager_info([updated.get("area_manager_id")])
    return _order_out(
        updated,
        with_items=True,
        with_timeline=False,
        order_number=customer_order_number(customer_id, order_id),
        manager_name=(info.get(str(updated.get("area_manager_id"))) or {}).get("name") or None,
        manager_flags=info.get(str(updated.get("area_manager_id"))),
    )


def reorder(customer_id: str, order_id: str) -> ReorderOut:
    """Copy an order's items back into the caller's cart (upsert by product_id)."""
    row = _get_order_or_404(customer_id, order_id)

    lines = _order_items(order_id)
    if not lines:
        # Fall back to the checkout snapshot when item rows are missing.
        checkout = row.get("customer_checkout") or {}
        lines = checkout.get("items") or []

    mobile = get_mobile_client()
    reorder_cart_id = _resolve_cart_id(customer_id)
    added_qty = 0
    total_amount = 0.0
    for line in lines:
        product_id = str(line.get("product_id", ""))
        if not product_id:
            continue
        quantity = int(line.get("quantity") or 0)
        if quantity <= 0:
            continue
        # Reorder at today's charged price, never the old order's;
        # expired/unavailable products are not copied back.
        product = _fetch_product(product_id)
        if not product or _is_expired(product) or not _is_available(product):
            continue
        unit_price = _snapshot_price(product)
        existing = (
            mobile.table(_CART)
            .select("*")
            .eq("cart_id", reorder_cart_id)
            .eq("product_id", product_id)
            .limit(1)
            .execute()
        )
        if existing.data:
            cur = existing.data[0]
            mobile.table(_CART).update(
                {"quantity": int(cur.get("quantity") or 0) + quantity,
                 "unit_price": unit_price}
            ).eq("id", cur["id"]).eq("cart_id", reorder_cart_id).execute()
        else:
            mobile.table(_CART).insert(
                {
                    "cart_id": reorder_cart_id,
                    "product_id": product_id,
                    "quantity": quantity,
                    "unit_price": unit_price,
                }
            ).execute()
        added_qty += quantity
        total_amount += round(unit_price * quantity, 2)

    return ReorderOut(
        added_items=added_qty, total_amount=round(total_amount, 2)
    )
