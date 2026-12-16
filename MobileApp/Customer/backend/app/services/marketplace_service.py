"""Marketplace service.

Product catalog is read from the WEB Supabase project (READ-ONLY — this
module only ever issues .select() queries against get_web_client()).
The wishlist lives in the MOBILE project table `customer_wishlist_items`
(read+write via get_mobile_client()).
"""
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from postgrest.exceptions import APIError

from app.db.supabase_client import get_mobile_client, get_web_client
from app.services import batch_service

WISHLIST_TABLE = "customer_wishlist_items"

# Sale-time IoT test results live on the WEB project's milk_collections
# table (one row per farmer sale; the manager's IoT test at sale time).
# A milk listing (products row) carries no reading of its own, so the
# reading for a listing is the latest ACCEPTED collection for the same
# area manager + milk_type. Columns are the live ones documented in
# database/farmer/tables/milk_collections.sql (verified 2026-10-08).
# Only accepted collections count: offered/rejected milk was never sold.
MILK_COLLECTIONS_TABLE = "milk_collections"
MILK_COLLECTION_COLUMNS = (
    "id,area_manager_id,milk_type,collected_at,reading_at,temperature_c,"
    "ph,ec_ms,tds_ppm,quality,model_quality,freshness_score,freshness_hours,"
    "spoilage_pct,adulteration_risk,adulteration_score,ai_price_per_l,"
    "device_serial,status"
)
# One reading lookup serves a whole product page (page_size <= 100), so
# this cap is far above the distinct manager+milk_type pairs on a page.
READING_LOOKBACK_LIMIT = 500

# Manager verification lives on the WEB project's area_managers table:
# verification_status is a public.account_status value (documented in
# database/farmer/tables/area_managers.sql; the web admin approves a
# manager there). The exact live vocabulary is not visible from this
# repo (the web admin is not in it), so a manager counts as verified
# when the status is any affirmative terminal value: 'approved' (the
# customer-verification vocabulary), 'active' (the observed
# account_status value for an approved account), or 'verified'.
# Anything else (pending, rejected, unknown, missing) shows no tick.
VERIFIED_STATUSES = frozenset({"approved", "active", "verified"})

# IoT device presence: a manager has an IoT device when at least one
# ACCEPTED milk_collections row for the manager carries a non-empty
# device_serial (the IoT device that ran the test). Manual entries
# carry no device_serial, so they never set this flag.
IOT_LOOKBACK_LIMIT = 500

PRODUCT_COLUMNS = (
    "id,area_manager_id,name,category,milk_type,unit,price,discount_pct,"
    "stock_qty,listed_l,made_on,expires_on,is_available,is_sample,description,created_at"
)
MANAGER_COLUMNS = "id,center_name,city,address,type,verification_status"

VALID_SORTS = {"price_asc", "price_desc", "newest"}
MAX_PAGE_SIZE = 100

# Values accepted by the WEB project's products.category column, which is
# a Postgres ENUM (product_category). Sending any other value to PostgREST
# makes it answer 400 (code 22P02, "invalid input value for enum"), and
# supabase-py raises that as APIError, which used to escape list_products
# unhandled and surface as a 500. Only values in this set may reach the
# database query; everything else is resolved here first.
VALID_CATEGORIES = frozenset(
    {"milk", "ghee", "yogurt", "butter", "cheese", "cream", "lassi"}
)

# Legacy label-style filter values the app used to send, mapped to DB
# enum values. Sources: older home/marketplace chips and the shared
# CategoryChips component. Keys are matched case-insensitively after
# stripping whitespace.
# Paneer has deliberately NO mapping: the enum has no paneer value, so a
# paneer filter must return an empty list until the enum gains that value.
CATEGORY_ALIASES = {
    "doodh": "milk",
    "milk": "milk",
    "dahi": "yogurt",
    "yogurt": "yogurt",
    "curd": "yogurt",
    "makhan": "butter",
    "butter": "butter",
    "desi ghee": "ghee",
    "desi_ghee": "ghee",
    "ghee": "ghee",
    "cheese": "cheese",
    "cream": "cream",
    "lassi": "lassi",
}

# Values that mean "no category filter" (same as omitting the parameter).
NO_FILTER_CATEGORIES = frozenset({"", "all", "sab"})


def normalize_category(category):
    """Resolve a caller-supplied category filter to a DB enum value.

    Returns (db_value, is_known):
    - (None, True): no filter (parameter omitted, blank, "All" or "Sab").
    - (enum_value, True): a known label or enum value, safe to query.
    - (None, False): an unknown value. Callers must return an empty list
      for this case, never pass the raw value to the database and never
      fall back to the unfiltered list (an unfiltered list would show
      unrelated products for a filter the user explicitly chose).
    """
    if category is None:
        return None, True
    key = str(category).strip().lower()
    if key in NO_FILTER_CATEGORIES:
        return None, True
    mapped = CATEGORY_ALIASES.get(key)
    if mapped is not None and mapped in VALID_CATEGORIES:
        return mapped, True
    return None, False


def _safe_float(value: Any) -> Optional[float]:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _safe_int(value: Any) -> Optional[int]:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _reading_key(area_manager_id: Any, milk_type: Any) -> tuple:
    return (
        str(area_manager_id or ""),
        str(milk_type or "").strip().lower(),
    )


def _ai_reading_from_collection(row: Dict[str, Any]) -> Dict[str, Any]:
    """One sale-time IoT test result, as the app shows it.

    grade is the sale grade (premium / fresh / standard); model_quality
    is Model 1's own class (Good / Acceptable / Poor / Spoiled).
    ai_price_per_l is the AI-suggested price from the test, not the
    near-expiry ai_price on the product (see batch_service).
    """
    return {
        "grade": (str(row.get("quality")).strip().lower() or None)
        if row.get("quality") is not None
        else None,
        "model_quality": (str(row.get("model_quality")).strip() or None)
        if row.get("model_quality") is not None
        else None,
        "freshness_score": _safe_int(row.get("freshness_score")),
        "freshness_hours": _safe_float(row.get("freshness_hours")),
        "spoilage_pct": _safe_float(row.get("spoilage_pct")),
        "adulteration_risk": (str(row.get("adulteration_risk")).strip().lower() or None)
        if row.get("adulteration_risk") is not None
        else None,
        "water_pct": _safe_float(row.get("adulteration_score")),
        "ai_price_per_l": _safe_float(row.get("ai_price_per_l")),
        "temperature_c": _safe_float(row.get("temperature_c")),
        "ph": _safe_float(row.get("ph")),
        "ec_ms": _safe_float(row.get("ec_ms")),
        "tds_ppm": _safe_float(row.get("tds_ppm")),
        "tested_at": row.get("reading_at") or row.get("collected_at"),
        "device_serial": row.get("device_serial"),
    }


def _latest_ai_readings(rows: List[Dict[str, Any]]) -> Dict[tuple, Dict[str, Any]]:
    """Latest accepted IoT test per (area_manager_id, milk_type).

    One query for the whole page: the newest accepted collection first
    per pair wins (the query orders by collected_at desc). Non-milk
    products never get a reading, and a pair with no accepted
    collection simply has no entry, so the product shows no test yet.
    A failure here must never break the marketplace: the reading is
    enrichment, so an unavailable source degrades to "no test yet".
    """
    pairs = {
        _reading_key(r.get("area_manager_id"), r.get("milk_type"))
        for r in rows
        if str(r.get("category") or "").strip().lower() == "milk"
        and r.get("area_manager_id")
        and r.get("milk_type")
    }
    if not pairs:
        return {}
    try:
        collected = (
            get_web_client()
            .table(MILK_COLLECTIONS_TABLE)
            .select(MILK_COLLECTION_COLUMNS)
            .eq("status", "accepted")
            .in_("area_manager_id", sorted({p[0] for p in pairs}))
            .order("collected_at", desc=True)
            .limit(READING_LOOKBACK_LIMIT)
            .execute()
            .data
            or []
        )
    except Exception:
        return {}
    readings: Dict[tuple, Dict[str, Any]] = {}
    for row in collected:
        if str(row.get("status") or "").strip().lower() != "accepted":
            continue
        key = _reading_key(row.get("area_manager_id"), row.get("milk_type"))
        if key not in pairs or key in readings:
            continue
        readings[key] = _ai_reading_from_collection(row)
    return readings


def _reading_for_row(
    row: Dict[str, Any], readings: Dict[tuple, Dict[str, Any]]
) -> Optional[Dict[str, Any]]:
    """The AI reading for one product row, or None.

    Milk only: byproducts (ghee, yogurt, butter, cheese, cream) are
    never IoT-tested and get no reading.
    """
    if str(row.get("category") or "").strip().lower() != "milk":
        return None
    return readings.get(_reading_key(row.get("area_manager_id"), row.get("milk_type")))


def _final_price(price: Any, discount_pct: Any) -> float:
    return batch_service.final_unit_price(price, discount_pct)


# Asia/Karachi is UTC+5 year-round (no DST), so a fixed offset is exact
# and needs no tzdata on the server (which runs UTC — date.today() there
# would keep yesterday's expired stock visible until 05:00 PKT).
PKT = timezone(timedelta(hours=5))


def _today_pkt() -> date:
    return datetime.now(PKT).date()


def _freshness_days(expires_on: Any) -> Optional[int]:
    if not expires_on:
        return None
    if isinstance(expires_on, date):
        exp = expires_on
    else:
        try:
            exp = date.fromisoformat(str(expires_on)[:10])
        except (ValueError, TypeError):
            return None
    return (exp - _today_pkt()).days


def _is_expired(row: Dict[str, Any]) -> bool:
    """Expired = expires_on before today (Asia/Karachi). Expiring today
    is still sellable; a missing/unparseable expires_on never counts as
    expired. Same definition order_service._is_expired gates checkout
    with, so catalog, cart and checkout agree."""
    days = _freshness_days(row.get("expires_on"))
    return days is not None and days < 0


def _milk_litres(row: Dict[str, Any]) -> Optional[float]:
    """listed_l for a milk row, else None. Milk rows carry no stock_qty
    (check constraint milk_products_use_milk_stock), so listed_l is the
    milk availability figure; it may legitimately be 0."""
    if str(row.get("category") or "").strip().lower() != "milk":
        return None
    try:
        return float(row.get("listed_l")) if row.get("listed_l") is not None else None
    except (TypeError, ValueError):
        return None


def _is_listable(row: Dict[str, Any]) -> bool:
    """Defensive in-Python mirror of the SQL purchasability constraints.

    Milk rows are listable on is_available/is_sample alone: they must
    have stock_qty NULL, so a stock gate would hide every milk listing.
    A milk row with listed_l 0 is still listable (shown out of stock),
    never hidden for zero stock. Non-milk rows keep the stock_qty > 0
    rule exactly as before. Expired rows (expires_on before today PKT)
    are never listable — this is the single gate behind the listing,
    product detail and wishlist, so expired stock cannot surface
    anywhere in the API.
    """
    if not row.get("is_available"):
        return False
    if row.get("is_sample"):
        return False
    if _is_expired(row):
        return False
    if str(row.get("category") or "").strip().lower() == "milk":
        return True
    try:
        return float(row.get("stock_qty") or 0) > 0
    except (TypeError, ValueError):
        return False


def _available_qty(row: Dict[str, Any]) -> Optional[float]:
    """Quantity the app shows as available: listed_l for milk rows
    (stock_qty is NULL there by constraint), stock_qty otherwise."""
    litres = _milk_litres(row)
    if litres is not None:
        return litres
    if str(row.get("category") or "").strip().lower() == "milk":
        return 0.0
    try:
        return float(row.get("stock_qty")) if row.get("stock_qty") is not None else None
    except (TypeError, ValueError):
        return None


def _manager_iot_ids(manager_ids: List[Any]) -> set:
    """Manager ids with an IoT device (see IOT_LOOKBACK_LIMIT note above).

    Enrichment only: a failed lookup degrades to "no device" instead of
    breaking the listing.
    """
    ids = [str(i) for i in dict.fromkeys(manager_ids) if i]
    if not ids:
        return set()
    try:
        rows = (
            get_web_client()
            .table(MILK_COLLECTIONS_TABLE)
            .select("area_manager_id,device_serial")
            .eq("status", "accepted")
            .in_("area_manager_id", ids)
            .limit(IOT_LOOKBACK_LIMIT)
            .execute()
            .data
            or []
        )
    except Exception:
        return set()
    return {
        str(r.get("area_manager_id"))
        for r in rows
        if str(r.get("device_serial") or "").strip()
    }


def manager_display_info(manager_rows: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Additive display flags for area_manager rows, keyed by manager id.

    One shared derivation (marketplace + orders both use it): is_verified
    from area_managers.verification_status, has_iot_device from an
    accepted milk_collections row with a device_serial, shop_type from
    the raw area_managers.type value. Unknown/missing values degrade to
    unverified / no device / no type, never to an error.
    """
    rows = [r for r in (manager_rows or []) if r.get("id") is not None]
    iot_ids = _manager_iot_ids([r.get("id") for r in rows])
    info: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        status = str(r.get("verification_status") or "").strip().lower()
        info[str(r.get("id"))] = {
            "is_verified": status in VERIFIED_STATUSES,
            "has_iot_device": str(r.get("id")) in iot_ids,
            "shop_type": r.get("type"),
        }
    return info


def _managers_by_id(manager_ids: List[Any]) -> Dict[str, Dict[str, Any]]:
    ids = [str(i) for i in dict.fromkeys(manager_ids) if i]
    if not ids:
        return {}
    rows = (
        get_web_client()
        .table("area_managers")
        .select(MANAGER_COLUMNS)
        .in_("id", ids)
        .execute()
        .data
        or []
    )
    # Attach the display flags (verified / IoT / shop type) to each row
    # so every serialize_product manager object carries them.
    info = manager_display_info(rows)
    out: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        row = dict(r)
        row.update(info.get(str(r.get("id")), {}))
        out[str(r.get("id"))] = row
    return out


IMAGE_KEYS = ("image_url", "photo_url", "product_image_url", "image_path")


def product_image_url(row: Dict[str, Any]) -> Optional[str]:
    """Real product image URL from a products row, else None — never
    invented. Column name varies by era, so check the known keys."""
    for key in IMAGE_KEYS:
        value = row.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _attach_product_images(rows: List[Dict[str, Any]]) -> None:
    """Enrich product rows with image_url from the web products table.

    Separate fail-open query (not in PRODUCT_COLUMNS): until SQL 18
    adds products.image_url in the WEB project this query errors and
    rows keep image_url=None (app shows bundled artwork); after it,
    real URLs flow with no further code change."""
    ids = [str(r.get("id")) for r in rows if r.get("id") and not product_image_url(r)]
    if not ids:
        return
    try:
        found = (
            get_web_client().table("products").select("id,image_url")
            .in_("id", ids).execute().data or []
        )
    except Exception:
        return
    by_id = {str(r.get("id")): product_image_url(r) for r in found}
    for row in rows:
        if by_id.get(str(row.get("id"))):
            row["image_url"] = by_id[str(row.get("id"))]


def serialize_product(
    row: Dict[str, Any],
    manager_row: Optional[Dict[str, Any]] = None,
    ai_reading: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    mgr = manager_row or {}
    batch = batch_service.categorize_product(
        freshness_days=_freshness_days(row.get("expires_on")),
        made_on=row.get("made_on"),
        expires_on=row.get("expires_on"),
        product_category=row.get("category"),
        final_price=_final_price(row.get("price"), row.get("discount_pct")),
    )
    return {
        "id": str(row.get("id")),
        "name": row.get("name"),
        "category": row.get("category"),
        "milk_type": row.get("milk_type"),
        "unit": row.get("unit"),
        "price": float(row.get("price") or 0),
        "discount_pct": float(row.get("discount_pct") or 0),
        "final_price": _final_price(row.get("price"), row.get("discount_pct")),
        "stock_qty": row.get("stock_qty"),
        "listed_l": _milk_litres(row),
        "available_qty": _available_qty(row),
        "made_on": row.get("made_on"),
        "expires_on": row.get("expires_on"),
        "freshness_days": _freshness_days(row.get("expires_on")),
        "freshness_category": batch["freshness_category"],
        "ai_price": batch["ai_price"],
        # What cart/checkout actually charge per unit: the near-expiry
        # dynamic price when it applies, else final_price.
        "charged_price": batch_service.charged_unit_price(
            row.get("price"),
            row.get("discount_pct"),
            days_left=_freshness_days(row.get("expires_on")),
        ),
        # Sale-time IoT test result for this milk (None for byproducts
        # and for milk with no accepted test yet). freshness_category /
        # ai_price above are expiry math, not this test.
        "ai_reading": ai_reading,
        "is_available": bool(row.get("is_available")),
        "description": row.get("description"),
        "image_url": product_image_url(row),
        "manager": {
            "id": str(mgr.get("id")) if mgr.get("id") is not None else None,
            "center_name": mgr.get("center_name"),
            "city": mgr.get("city"),
            # Additive display fields; absent (None/False) on old rows
            # is the same as unverified / no device.
            "address": mgr.get("address"),
            "shop_type": mgr.get("shop_type"),
            "is_verified": bool(mgr.get("is_verified")),
            "has_iot_device": bool(mgr.get("has_iot_device")),
        }
        if mgr
        else None,
    }


def list_products(
    category: Optional[str] = None,
    milk_type: Optional[str] = None,
    city: Optional[str] = None,
    manager_id: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    q: Optional[str] = None,
    sort: str = "newest",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    if sort not in VALID_SORTS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid sort '{sort}'. Use one of: price_asc, price_desc, newest.",
        )
    page = max(1, page)
    page_size = min(max(1, page_size), MAX_PAGE_SIZE)

    # Resolve the category filter before touching the database. Unknown
    # values return an empty list instead of reaching PostgREST, where an
    # invalid enum value used to raise APIError and surface as a 500.
    db_category = None
    if category is not None:
        db_category, known = normalize_category(category)
        if not known:
            return {"items": [], "page": page, "page_size": page_size, "total": 0}

    web = get_web_client()

    manager_ids: Optional[List[Any]] = None
    if city:
        mrows = (
            web.table("area_managers").select("id").eq("city", city).execute().data
            or []
        )
        manager_ids = [r.get("id") for r in mrows]
        if not manager_ids:
            return {"items": [], "page": page, "page_size": page_size, "total": 0}

    query = web.table("products").select(PRODUCT_COLUMNS, count="exact")
    # Stock gate, milk-aware: milk rows have stock_qty NULL by constraint
    # and are included on category alone (their availability is listed_l,
    # which may be 0 — they are shown out of stock, never hidden).
    # Non-milk rows still need stock_qty > 0. The category eq filter
    # below still applies on top of this OR, so a non-milk category
    # filter cannot leak milk rows back in.
    query = (
        query.eq("is_available", True)
        .eq("is_sample", False)
        .or_("category.eq.milk,stock_qty.gt.0")
        # Expired stock never leaves the API: expires_on must be null
        # or today-or-later (Asia/Karachi). Filtered in the query (not
        # just _is_listable below) so pagination counts stay correct.
        # Separate or_ params AND together in PostgREST, same as the
        # stock gate above and the search or_ below.
        .or_(f"expires_on.is.null,expires_on.gte.{_today_pkt().isoformat()}")
    )
    if db_category:
        query = query.eq("category", db_category)
    if milk_type:
        query = query.eq("milk_type", milk_type)
    if manager_id:
        query = query.eq("area_manager_id", manager_id)
    if manager_ids is not None:
        query = query.in_("area_manager_id", manager_ids)
    if q:
        like = f"%{q}%"
        query = query.or_(f"name.ilike.{like},description.ilike.{like}")
    if min_price is not None:
        query = query.gte("price", min_price)
    if max_price is not None:
        query = query.lte("price", max_price)
    if sort == "price_asc":
        query = query.order("price")
    elif sort == "price_desc":
        query = query.order("price", desc=True)
    else:
        query = query.order("created_at", desc=True)

    start = (page - 1) * page_size
    try:
        resp = query.range(start, start + page_size - 1).execute()
    except APIError:
        raise HTTPException(
            status_code=400, detail="Invalid filter value."
        )
    rows = [r for r in (resp.data or []) if _is_listable(r)]
    _attach_product_images(rows)
    total = resp.count if resp.count is not None else len(rows)

    managers = _managers_by_id([r.get("area_manager_id") for r in rows])
    readings = _latest_ai_readings(rows)
    items = [
        serialize_product(
            r,
            managers.get(str(r.get("area_manager_id"))),
            _reading_for_row(r, readings),
        )
        for r in rows
    ]
    return {"items": items, "page": page, "page_size": page_size, "total": total}


def get_product(product_id: str) -> Optional[Dict[str, Any]]:
    rows = (
        get_web_client()
        .table("products")
        .select(PRODUCT_COLUMNS)
        .eq("id", product_id)
        .limit(1)
        .execute()
        .data
        or []
    )
    if not rows or not _is_listable(rows[0]):
        return None
    row = rows[0]
    _attach_product_images([row])
    managers = _managers_by_id([row.get("area_manager_id")])
    readings = _latest_ai_readings([row])
    return serialize_product(
        row,
        managers.get(str(row.get("area_manager_id"))),
        _reading_for_row(row, readings),
    )


def get_shop(manager_id: str) -> Optional[Dict[str, Any]]:
    """One shop storefront: the manager (with verified/IoT flags) plus
    that shop's listable products (newest first, up to 100).

    Returns None when the manager id is unknown. The manager row comes
    from _managers_by_id, so its flags use the same derivation as the
    product listings; products reuse list_products so readings,
    freshness categories and AI prices match the marketplace exactly.
    """
    if not manager_id:
        return None
    managers = _managers_by_id([manager_id])
    manager_row = managers.get(str(manager_id))
    if not manager_row:
        return None
    products = list_products(manager_id=manager_id, page=1, page_size=100)
    items = products.get("items", [])
    return {
        "manager": {
            "id": str(manager_row.get("id"))
            if manager_row.get("id") is not None
            else None,
            "center_name": manager_row.get("center_name"),
            "city": manager_row.get("city"),
            "address": manager_row.get("address"),
            "shop_type": manager_row.get("shop_type"),
            "is_verified": bool(manager_row.get("is_verified")),
            "has_iot_device": bool(manager_row.get("has_iot_device")),
        },
        "products": items,
        "total": products.get("total", len(items)),
    }


def get_wishlist(customer_id: str) -> Dict[str, Any]:
    rows = (
        get_mobile_client()
        .table(WISHLIST_TABLE)
        .select("product_id")
        .eq("customer_id", customer_id)
        .execute()
        .data
        or []
    )
    items = []
    for r in rows:
        pid = str(r.get("product_id"))
        product = get_product(pid)
        # Expired (or otherwise unlistable) products never surface in
        # the wishlist — get_product already gates on _is_listable.
        if product is None:
            continue
        items.append({"product_id": pid, "product": product})
    return {"items": items}


def add_to_wishlist(customer_id: str, product_id: str) -> Dict[str, Any]:
    product = get_product(product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found.")
    mobile = get_mobile_client()
    existing = (
        mobile.table(WISHLIST_TABLE)
        .select("product_id")
        .eq("customer_id", customer_id)
        .eq("product_id", product_id)
        .limit(1)
        .execute()
        .data
        or []
    )
    if not existing:
        mobile.table(WISHLIST_TABLE).insert(
            {"customer_id": customer_id, "product_id": product_id}
        ).execute()
    return {"product_id": product_id, "product": product}


def remove_from_wishlist(customer_id: str, product_id: str) -> None:
    (
        get_mobile_client()
        .table(WISHLIST_TABLE)
        .delete()
        .eq("customer_id", customer_id)
        .eq("product_id", product_id)
        .execute()
    )
