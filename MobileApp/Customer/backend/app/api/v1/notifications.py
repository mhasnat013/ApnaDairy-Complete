"""/notifications — in-app list/read/delete, Expo push-token
registration, and the staff-triggered fresh-milk promo."""

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.deps import get_current_customer, require_staff
from app.core.security import validate_supabase_jwt
from app.db.supabase_client import get_mobile_client
from app.schemas.notifications import (
    DeleteOut,
    NotificationListOut,
    NotificationOut,
    PromoOut,
    PushTokenIn,
    PushTokenOut,
    ReadAllOut,
)
from app.services import notification_service as svc
from app.services import push_service

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _push_user(request: Request) -> tuple[str, str]:
    """(profile_id, role) for push-token registration. Customers and
    riders share the mobile Supabase project, so resolve either profile
    from the JWT subject."""
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Login required.")
    sub = validate_supabase_jwt(token).get("sub")
    if not sub:
        raise HTTPException(status_code=401, detail="Login required.")
    client = get_mobile_client()
    for table, role in (("customer_profiles", "customer"), ("rider_profiles", "rider")):
        res = client.table(table).select("id").eq("auth_user_id", sub).limit(1).execute()
        rows = res.data or []
        if rows:
            return str(rows[0]["id"]), role
    raise HTTPException(status_code=403, detail="No customer or rider profile for this account.")


@router.get("/", response_model=NotificationListOut)
def list_notifications(
    unread_only: bool = Query(False),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    customer_id: str = Depends(get_current_customer),
) -> dict:
    return svc.list_notifications(customer_id, unread_only, page, page_size)


@router.post("/push-token", response_model=PushTokenOut)
def register_push_token(payload: PushTokenIn, request: Request) -> dict:
    user_id, role = _push_user(request)
    try:
        push_service.register_token(user_id, role, payload.token, payload.platform)
    except ValueError:
        raise HTTPException(status_code=422, detail="Not an Expo push token.")
    except Exception:
        # push_tokens table not migrated yet — tell the app honestly,
        # it retries on next launch and in-app notifications still work.
        raise HTTPException(status_code=503, detail="Push registration is not ready yet.")
    return {"registered": True, "role": role}


@router.post("/push-token/remove", response_model=DeleteOut)
def unregister_push_token(payload: PushTokenIn, request: Request) -> dict:
    user_id, _role = _push_user(request)
    try:
        return push_service.unregister_token(user_id, payload.token)
    except Exception:
        return {"deleted": False}


@router.post("/promo/fresh-milk", response_model=PromoOut)
def fresh_milk_promo(_staff: bool = Depends(require_staff)) -> dict:
    """Staff-only: in-app + push 'fresh milk' promo to customers with
    a registered device. Call when today's milk is listed."""
    return svc.broadcast_fresh_milk_promo()


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(
    notification_id: str,
    customer_id: str = Depends(get_current_customer),
) -> dict:
    return svc.mark_read(customer_id, notification_id)


@router.post("/read-all", response_model=ReadAllOut)
def mark_all_read(
    customer_id: str = Depends(get_current_customer),
) -> dict:
    return svc.mark_all_read(customer_id)


@router.delete("/{notification_id}", response_model=DeleteOut)
def delete_notification(
    notification_id: str,
    customer_id: str = Depends(get_current_customer),
) -> dict:
    return svc.delete_notification(customer_id, notification_id)
