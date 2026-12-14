"""Supabase Storage helpers: signed URLs for private-bucket files.

The buckets stay PRIVATE; callers hand out signed URLs instead of raw
paths. Only what callers need is implemented: signing a receipt
screenshot for the manager side (see payments._mirror_payment_proof_to_web).
"""
import logging

logger = logging.getLogger(__name__)

RECEIPT_BUCKET = "payment-receipts"

# Manager-side receipt proof: the signed URL sits on the mirrored web
# shop_orders row (payment_proof_url, web SQL 46) and the manager may open
# it days after the payment, so it lives longer than the 1-hour in-session
# URLs the customer side uses. 7 days bounds the exposure of a
# private-bucket URL while covering the normal verification window.
RECEIPT_PROOF_URL_EXPIRY_SECONDS = 7 * 24 * 3600  # 7 days


def signed_url(client, bucket: str, path: str, expires_in: int) -> str | None:
    """Signed URL for one object in a private bucket, or None on failure."""
    try:
        res = client.storage.from_(bucket).create_signed_url(path, expires_in)
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signed_url")
        signed = getattr(res, "signed_url", None) or getattr(res, "signedURL", None)
        return str(signed) if signed else None
    except Exception as exc:  # noqa: BLE001 - a failed sign is a missing URL
        logger.warning("signed URL failed for %s/%s: %s", bucket, path, exc)
        return None


def receipt_proof_url(client, receipt_path: str) -> str | None:
    """7-day signed URL for a payment-receipt screenshot (manager side)."""
    return signed_url(
        client, RECEIPT_BUCKET, receipt_path, RECEIPT_PROOF_URL_EXPIRY_SECONDS
    )
