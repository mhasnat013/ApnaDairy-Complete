"""Marketplace schemas: public product browsing + customer wishlist."""
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class ManagerOut(BaseModel):
    id: Optional[str] = None
    center_name: Optional[str] = None
    city: Optional[str] = None
    # Shop info (additive): address and shop type are the raw
    # area_managers.address / .type values; is_verified derives from
    # area_managers.verification_status (see marketplace_service) and
    # has_iot_device from an accepted milk_collections row carrying a
    # device_serial for the manager.
    address: Optional[str] = None
    shop_type: Optional[str] = None
    is_verified: bool = False
    has_iot_device: bool = False


class AiReadingOut(BaseModel):
    """Sale-time IoT test result for one milk product.

    From the WEB project's milk_collections table: the latest ACCEPTED
    collection for the product's area manager + milk_type. All fields
    are None when there is no accepted test yet. This is the AI result
    the web side shows at sale time; freshness_category / ai_price on
    ProductOut are expiry math, not this test.
    """

    grade: Optional[str] = None  # premium | fresh | standard
    model_quality: Optional[str] = None  # Good | Acceptable | Poor | Spoiled
    freshness_score: Optional[int] = None  # 0-100
    freshness_hours: Optional[float] = None
    spoilage_pct: Optional[float] = None
    adulteration_risk: Optional[str] = None  # low | medium | high
    water_pct: Optional[float] = None  # chance of added water, 0-100
    ai_price_per_l: Optional[float] = None  # AI-suggested price, Rs per litre
    temperature_c: Optional[float] = None
    ph: Optional[float] = None
    ec_ms: Optional[float] = None
    tds_ppm: Optional[float] = None
    tested_at: Optional[str] = None
    device_serial: Optional[str] = None


class ProductOut(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    category: Optional[str] = None
    milk_type: Optional[str] = None
    unit: Optional[str] = None
    price: Optional[float] = None
    discount_pct: Optional[float] = None
    final_price: Optional[float] = None
    stock_qty: Optional[float] = None
    # Milk availability, from serialize_product: listed_l is the web
    # products table figure (stock_qty is NULL for milk rows by
    # constraint); available_qty is the unified figure — listed_l for
    # milk, stock_qty otherwise. Both are Optional[float] to match the
    # serializer (None when the row carries no figure).
    listed_l: Optional[float] = None
    available_qty: Optional[float] = None
    made_on: Optional[str] = None
    expires_on: Optional[str] = None
    freshness_days: Optional[int] = None
    freshness_category: Optional[str] = None
    ai_price: Optional[float] = None
    # Charged unit price (near-expiry dynamic price when it applies,
    # else final_price) — cart/checkout charge exactly this.
    charged_price: Optional[float] = None
    # Sale-time IoT test result; milk only, None for byproducts and
    # for milk with no accepted test yet.
    ai_reading: Optional[AiReadingOut] = None
    is_available: Optional[bool] = None
    description: Optional[str] = None
    # Real products.image_url (web project, SQL 18); None until the
    # column exists / is populated — app falls back to bundled art.
    image_url: Optional[str] = None
    # Optional: a product whose area_manager row is missing must not 500
    # the entire listing. serialize_product may pass manager=None.
    manager: Optional[ManagerOut] = None


class ProductListOut(BaseModel):
    items: List[ProductOut] = []
    page: int = 1
    page_size: int = 20
    total: int = 0


class ShopOut(BaseModel):
    """One shop storefront: the manager plus that shop's products."""

    manager: Optional[ManagerOut] = None
    products: List[ProductOut] = []
    total: int = 0


class WishlistAddIn(BaseModel):
    product_id: str


class WishlistItemOut(BaseModel):
    product_id: str
    created_at: Optional[str] = None
    added: bool = True
    product: Optional[Dict[str, Any]] = None


class WishlistOut(BaseModel):
    items: List[WishlistItemOut] = []
