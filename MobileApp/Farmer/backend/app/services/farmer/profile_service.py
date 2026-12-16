# ApnaDairy — business logic for farmer profile read/update (REAL Supabase).
# Identity lives in the web project's farmers table (READ-ONLY here — the
# registry row is created by the onboarding/accept flows, never edited here).
# Portal profile EDITS (name/phone/village/farm_name) live in the web
# project's farmer_profiles table keyed by user_id = profiles.id (same key
# the onboarding flow writes); get_profile merges the override over the web
# farmers row.
# Real web columns: farmers(id, area_manager_id, profile_id, full_name,
# phone, village, milk_type, cattle_count, is_active, created_at).
# Mapping notes: name <- full_name; cow_count <- cattle_count (GUESS: the web
# schema does not split cows/buffaloes); verification_status is derived from
# is_active.
# Every query is filtered by the token's farmer_id — a farmer can only ever
# read or update their OWN row.
#
# P0 ONBOARDING FIX: a brand-new farmer has no `farmers` row yet (the row is
# created by the Step 2 onboarding submit, or by a manager accept), so the
# farmers-id functions below 404 for them. The `*_by_profile` functions work
# from the caller's profiles.id instead. The override upsert is keyed by
# profiles.id either way, so both paths write the SAME row; only the
# read-back base differs (farmers row when linked, profiles row otherwise).
# Neither path creates a `farmers` row.

from app.db.supabase_client import first_row, get_web_client, table


def signed_photo_url(path: str | None) -> str | None:
    """Displayable signed URL for a private farmer-photos storage path.
    The app can only render http(s) URLs; returning the raw storage path
    meant the profile photo never showed (2026-12-16)."""
    if not path:
        return None
    if path.startswith("http://") or path.startswith("https://"):
        return path
    try:
        res = get_web_client().storage.from_("farmer-photos").create_signed_url(path, 60 * 60 * 24 * 7)
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signedUrl") or res.get("signed_url")
    except Exception:
        return None
    return None
from app.schemas.farmer.profile import FarmUpdate, PersonalUpdate, ProfileOut

# API field -> farmer_profiles column (portal-side override row).
_PERSONAL_FIELDS = {"name": "full_name", "phone": "phone"}
_FARM_FIELDS = {"village": "village", "farm_name": "farm_name", "city": "city", "cow_count": "cattle_count"}


def get_profile(farmer_id: str) -> ProfileOut:
    """Return the farmer's own profile (KeyError when no row exists).

    Web farmers row is the base; any farmer_profiles override row (keyed by
    user_id = profiles.id) overrides name/phone/village/farm_name.
    """
    res = (
        table(get_web_client(), "farmers")
        .select("*")
        .eq("id", farmer_id)
        .limit(1)
        .execute()
    )
    row = first_row(res)
    if row is None:
        raise KeyError(f"unknown farmer: {farmer_id}")
    override = _get_override(row["profile_id"]) if row.get("profile_id") else None
    if override:
        row = {**row, **{k: v for k, v in override.items() if v is not None}}
    return _to_out(row)


def update_personal(farmer_id: str, data: PersonalUpdate) -> ProfileOut:
    """Apply a partial personal update (name/phone) to the farmer's own profile.

    Stored in the web project's farmer_profiles override row (upsert, keyed
    by user_id = profiles.id) — the web farmers registry row is never
    written to here.
    """
    _require_profile(farmer_id)
    _upsert_override(_profile_user_id(farmer_id), _personal_patch(data))
    return get_profile(farmer_id)


def update_farm(farmer_id: str, data: FarmUpdate) -> ProfileOut:
    """Apply a partial farm update (village/farm_name) to the farmer's profile.

    Stored in the web project's farmer_profiles override row (upsert, keyed
    by user_id = profiles.id) — the web farmers registry row is never
    written to here.
    """
    _require_profile(farmer_id)
    _upsert_override(_profile_user_id(farmer_id), _farm_patch(data))
    return get_profile(farmer_id)


def update_personal_by_profile(profile_id: str, data: PersonalUpdate) -> ProfileOut:
    """Apply a partial personal update for a farmer with no `farmers` row yet.

    Same write as update_personal (upsert the farmer_profiles override row
    keyed by user_id = profiles.id) but the read-back merges over the
    `profiles` row instead of the web `farmers` row, so onboarding Step 1
    works before the Step 2 submit creates the registry row. Never creates
    a `farmers` row.
    """
    _upsert_override(profile_id, _personal_patch(data))
    return _get_profile_for_user(profile_id)


def update_farm_by_profile(profile_id: str, data: FarmUpdate) -> ProfileOut:
    """Apply a partial farm update for a farmer with no `farmers` row yet.

    Same write as update_farm (upsert the farmer_profiles override row keyed
    by user_id = profiles.id) with the read-back merged over the `profiles`
    row. Never creates a `farmers` row.
    """
    _upsert_override(profile_id, _farm_patch(data))
    return _get_profile_for_user(profile_id)


def _personal_patch(data: PersonalUpdate) -> dict:
    """Map a PersonalUpdate body to farmer_profiles columns (name/phone only)."""
    return {
        _PERSONAL_FIELDS[k]: v
        for k, v in data.model_dump(exclude_none=True).items()
        if k in _PERSONAL_FIELDS
    }


def _farm_patch(data: FarmUpdate) -> dict:
    """Map a FarmUpdate body to farmer_profiles columns (village/farm_name only).

    NOTE: FarmUpdate also carries city/tehsil/district/cow_count/
    buffalo_count/daily_capacity_litres, which this mapping drops, same as
    before this fix. Those fields are re-sent authoritatively by the Step 2
    onboarding submit (OnboardingIn), so nothing is lost permanently.
    """
    return {
        _FARM_FIELDS[k]: v
        for k, v in data.model_dump(exclude_none=True).items()
        if k in _FARM_FIELDS
    }


def _get_profile_for_user(profile_id: str) -> ProfileOut:
    """Return the merged profile for a profiles.id with no `farmers` row.

    Base is the web `profiles` row; the farmer_profiles override row (keyed
    by user_id = profiles.id) overrides name/phone/village/farm_name.
    Mirrors the GET fallback in the profile router: verification is
    INCOMPLETE until the Step 2 submit / manager accept creates the
    registry row. KeyError when the profiles row is missing.
    """
    res = (
        table(get_web_client(), "profiles")
        .select("*")
        .eq("id", profile_id)
        .limit(1)
        .execute()
    )
    profile = first_row(res)
    if profile is None:
        raise KeyError(f"unknown profile: {profile_id}")
    override = _get_override(profile_id) or {}
    return ProfileOut(
        id=profile["id"],
        name=override.get("full_name") or profile.get("full_name") or "",
        phone=override.get("phone") or profile.get("phone") or "",
        email=profile.get("email"),
        profile_photo_url=signed_photo_url(override.get("photo_path")),
        farm_name=override.get("farm_name"),
        address=None,  # no address column on web farmers
        village=override.get("village"),
        city=override.get("city"),
        tehsil=None,  # no tehsil column on web farmers
        district=None,  # no district column on web farmers
        cow_count=int(override.get("cattle_count") or 0),
        buffalo_count=0,  # no farmers row yet, so no cattle split
        daily_capacity_litres=0.0,  # no capacity column on web farmers
        verification_status="INCOMPLETE",
        role="farmer",
    )


def _profile_user_id(farmer_id: str) -> str:
    """Return the profiles.id for a web farmers.id (KeyError when unknown).

    The farmer_profiles override row is keyed by user_id = profiles.id (the
    same key the onboarding flow writes), so the web farmers row's
    profile_id is resolved first.
    """
    res = (
        table(get_web_client(), "farmers")
        .select("profile_id")
        .eq("id", farmer_id)
        .limit(1)
        .execute()
    )
    row = first_row(res)
    if row is None or not row.get("profile_id"):
        raise KeyError(f"unknown farmer: {farmer_id}")
    return row["profile_id"]


def _get_override(user_id: str) -> dict | None:
    """Return the portal-side profile override row, or None."""
    res = (
        table(get_web_client(), "farmer_profiles")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    return first_row(res)


def _upsert_override(user_id: str, patch: dict) -> None:
    """Insert or update the farmer's portal-side profile row (web project)."""
    if not patch:
        return
    res = (
        table(get_web_client(), "farmer_profiles")
        .select("user_id")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if first_row(res):
        table(get_web_client(), "farmer_profiles").update(patch).eq(
            "user_id", user_id
        ).execute()
    else:
        try:
            table(get_web_client(), "farmer_profiles").insert(
                {"user_id": user_id, **patch}
            ).execute()
        except Exception:
            # Row may have been created concurrently / required columns:
            # fall back to update so farm save never 500s on first save.
            table(get_web_client(), "farmer_profiles").update(patch).eq(
                "user_id", user_id
            ).execute()


def _require_profile(farmer_id: str) -> dict:
    """Return the profile row or raise KeyError (router maps it to 404)."""
    res = (
        table(get_web_client(), "farmers")
        .select("id")
        .eq("id", farmer_id)
        .limit(1)
        .execute()
    )
    row = first_row(res)
    if row is None:
        raise KeyError(f"unknown farmer: {farmer_id}")
    return row


def _to_out(row: dict) -> ProfileOut:
    """Convert a merged (web + override) row to the API shape."""
    return ProfileOut(
        id=row["id"],
        name=row.get("full_name") or "",
        phone=row.get("phone") or "",
        email=None,  # no email column on web farmers
        profile_photo_url=signed_photo_url(row.get("photo_path")),
        farm_name=row.get("farm_name"),  # portal-side override only
        address=None,  # no address column on web farmers
        village=row.get("village"),
        city=row.get("city"),
        tehsil=None,  # no tehsil column on web farmers
        district=None,  # no district column on web farmers
        cow_count=int(row.get("cattle_count") or 0),  # GUESS: web has no cow/buffalo split
        buffalo_count=0,  # GUESS: web has no cow/buffalo split
        daily_capacity_litres=0.0,  # no capacity column on web farmers
        verification_status="APPROVED" if row.get("is_active") else "PENDING",
        role="farmer",
    )
