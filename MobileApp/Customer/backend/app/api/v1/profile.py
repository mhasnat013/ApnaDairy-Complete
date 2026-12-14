"""/profile — get/update the authenticated customer's own profile.

Only first_name / last_name / phone / photo_url may be changed here; protected fields
(email, role, verification_status, auth_user_id) are rejected with a 422.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.core.deps import get_current_customer
from app.schemas.profile import ProfileOut, ProfileUpdate
from app.services import profile_service

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get("/", response_model=ProfileOut)
def get_my_profile(customer_id: str = Depends(get_current_customer)):
    row = profile_service.get_profile(customer_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    return row


# PATCH is the mobile app's photo-save call; PUT kept for older clients.
@router.patch("/", response_model=ProfileOut)
@router.put("/", response_model=ProfileOut)
def update_my_profile(
    payload: ProfileUpdate,
    customer_id: str = Depends(get_current_customer),
):
    # extra="forbid" on ProfileUpdate already 422s on protected fields.
    row = profile_service.update_profile(
        customer_id, payload.model_dump(exclude_unset=True)
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Profile not found.")
    return row


@router.post("/photo")
def upload_my_photo(
    file: Annotated[UploadFile, File()],
    customer_id: str = Depends(get_current_customer),
):
    """Profile photo upload (service-key storage, no client RLS)."""
    try:
        contents = file.file.read()
        if not contents:
            raise HTTPException(status_code=400, detail="Please choose a photo again.")
        url = profile_service.upload_profile_photo(customer_id, contents)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Photo upload failed. Please try again.") from exc
    return {"photo_url": url}
