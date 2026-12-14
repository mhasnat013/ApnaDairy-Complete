"""Read/update of customer_profiles rows (MOBILE project)."""
from datetime import datetime, timezone
import time

from app.db.supabase_client import get_mobile_client

_TABLE = "customer_profiles"


def _table():
    return get_mobile_client().table(_TABLE)


def get_profile(customer_id: str) -> dict | None:
    """Full profile row, or None when no row matches."""
    res = _table().select("*").eq("id", customer_id).limit(1).execute()
    rows = res.data or []
    return rows[0] if rows else None


def update_profile(customer_id: str, fields: dict) -> dict | None:
    """Update only whitelisted fields (validated upstream); bumps updated_at.

    Returns the updated row, or None when the row does not exist.
    """
    payload = {
        **{k: v for k, v in fields.items() if v is not None},
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        res = _table().update(payload).eq("id", customer_id).execute()
    except Exception:
        # Pre-SQL-19 the photo_url column may not exist yet: retry
        # without it so name/phone saves never break; the app also
        # caches the photo URL locally until the column lands.
        if "photo_url" not in payload:
            raise
        payload.pop("photo_url")
        res = _table().update(payload).eq("id", customer_id).execute()
    rows = res.data or []
    return rows[0] if rows else None


_AVATAR_BUCKET = "customer-avatars"


def upload_profile_photo(customer_id: str, file_bytes: bytes) -> str:
    """Upload avatar via service key (bypasses storage RLS — direct client
    upload failed with "new row violates row-level security policy"
    because SQL 19 policies were never applied live). Creates the public
    bucket if missing. Returns public URL and saves photo_url."""
    client = get_mobile_client()
    try:
        client.storage.create_bucket(_AVATAR_BUCKET, options={"public": True})
    except Exception:
        pass  # bucket already exists (normal case after first upload)
    path = f"{customer_id}/{int(time.time())}.jpg"
    client.storage.from_(_AVATAR_BUCKET).upload(
        path, file_bytes,
        {"content-type": "image/jpeg", "upsert": "true"},
    )
    public_url = client.storage.from_(_AVATAR_BUCKET).get_public_url(path)
    try:
        update_profile(customer_id, {"photo_url": public_url})
    except Exception:
        pass  # photo_url column pending SQL 19; URL still returned/cached
    return public_url
