"""Home feed service: greeting + featured batches + managers + dues summary."""
from typing import Any, Dict, List, Optional

from app.db.supabase_client import get_mobile_client
from app.services import marketplace_service

# Wider candidate set than the old 6: the 6 newest products were often
# all byproducts, so milk never reached Fresh today and both sections
# were built from the same few products. 24 newest available products
# gives every category a chance to appear while staying one query.
HOME_CANDIDATE_LIMIT = 24
FEATURED_LIMIT = 4
VALUE_PICKS_LIMIT = 4

# Fresh today order: milk first, desi ghee second, then the rest by
# category. Categories not listed here sort last, in newest-first order.
_CATEGORY_RANK = {
    "milk": 0,
    "ghee": 1,
    "cheese": 2,
    "butter": 3,
    "yogurt": 4,
    "cream": 5,
    "lassi": 6,
}


def _category_rank(product: Dict[str, Any]) -> int:
    return _CATEGORY_RANK.get(str(product.get("category") or "").strip().lower(), 7)


def _order_featured(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Order candidates for Fresh today by category rank.

    The sort is stable, so products in the same category keep the
    newest-first order list_products returned. Milk sorts first, so at
    least one milk product is in Fresh today whenever any available
    milk exists in the candidate set.
    """
    return sorted(items, key=_category_rank)[:FEATURED_LIMIT]


def _greeting() -> str:
    from datetime import datetime

    h = datetime.now().hour
    if h < 12:
        return "Good morning"
    if h < 17:
        return "Good afternoon"
    return "Good evening"


def get_home_feed(customer_id: Optional[str] = None) -> Dict[str, Any]:
    """Build the home feed. Works for guests (customer_id=None) too."""
    client = get_mobile_client()
    name: Optional[str] = None
    verified = False
    dues = 0.0
    unread = 0
    if customer_id:
        prof = (
            client.table("customer_profiles")
            .select("first_name,verification_status")
            .eq("id", customer_id)
            .limit(1)
            .execute()
        )
        if prof.data:
            name = prof.data[0].get("first_name")
            verified = prof.data[0].get("verification_status") == "approved"
        pay = (
            client.table("customer_payments")
            .select("amount")
            .eq("customer_id", customer_id)
            .eq("status", "pending")
            .execute()
        )
        dues = sum(float(r.get("amount") or 0) for r in (pay.data or []))
        notif = (
            client.table("customer_notifications")
            .select("id", count="exact")
            .eq("customer_id", customer_id)
            .eq("is_read", False)
            .limit(1)
            .execute()
        )
        unread = notif.count or 0

    products = marketplace_service.list_products(page=1, page_size=HOME_CANDIDATE_LIMIT)
    items = products.get("items", [])
    featured = _order_featured(items)
    featured_ids = {p.get("id") for p in featured}
    # Value picks are discounted products outside Fresh today, so the
    # two sections are disjoint by construction.
    value_picks = [
        p
        for p in items
        if p.get("id") not in featured_ids and (p.get("discount_pct") or 0) > 0
    ][:VALUE_PICKS_LIMIT]
    managers = list({p["manager"].get("id"): p["manager"] for p in items if p.get("manager", {}).get("id")}.values())[:4]

    return {
        "greeting": _greeting(),
        "customer_name": name,
        "is_verified": verified,
        "featured": featured,
        "nearby_managers": managers,
        "value_picks": value_picks,
        "pending_dues": dues,
        "unread_notifications": unread,
    }
