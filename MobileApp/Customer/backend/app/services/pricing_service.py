"""Variable delivery pricing (rider v2).

Fee = BASE_FARE_RS + PER_KM_RATE_RS * road_distance_km, rounded to the
nearest Rs 10, never below the base fare. It is a smooth per-km price,
NOT tiers: ~5 km = Rs 150, ~10 km = Rs 200, ~20 km = Rs 300, and every
extra kilometre adds the same Rs 10 before rounding.

Distance provider chain (first success wins):
  a. Google Maps, only when GOOGLE_MAPS_API_KEY is set in the env.
     Directions (driving, alternatives=true) is fetched and the
     shortest alternative is chosen with a real Dijkstra search over
     the route-segment graph; if Directions yields no usable route,
     Distance Matrix (driving) is tried. Basis: "road".
     No key exists yet and billing must NOT be enabled for this —
     the code simply starts using Google the day the env var appears.
  b. Haversine great-circle distance x ROAD_FACTOR. Basis: "estimated"
     (labelled as an estimate everywhere it is shown, never as road).

NEVER invent a distance: when the shop coordinates (WEB project
area_managers.latitude/longitude) or the customer coordinates are
missing/invalid, the quote is basis "unavailable" with no distance and
no fee — the area manager confirms the fee manually, as today.

Shop coordinates live in the WEB Supabase project (area_managers is a
web table; this backend already reads the web project read-only for the
marketplace). The latitude/longitude columns may not exist there yet
(staged SQL: database/web/area_managers_shop_coordinates.sql) — a
missing column/value degrades to "unavailable", never to a guess.
"""
import heapq
import logging
import math
import os
from typing import Any, Optional

import httpx

from app.db.supabase_client import get_web_client

logger = logging.getLogger(__name__)

# Pricing constants — the ONLY place the delivery price is defined.
BASE_FARE_RS = 100
PER_KM_RATE_RS = 10
ROAD_FACTOR = 1.3

_EARTH_RADIUS_KM = 6371.0
_GOOGLE_DIRECTIONS_URL = "https://maps.googleapis.com/maps/api/directions/json"
_GOOGLE_DISTANCE_MATRIX_URL = (
    "https://maps.googleapis.com/maps/api/distancematrix/json"
)
_GOOGLE_TIMEOUT_S = 5.0


# ------------------------------------------------------------------- fee

def delivery_fee_for_distance(distance_km: float) -> float:
    """Variable fee for a road distance: base + per-km, nearest Rs 10.

    Minimum fee is the base fare (a 0 km delivery still costs the base).
    Rounding is half-up (Rs 125 -> Rs 130), not banker's rounding.
    """
    distance = float(distance_km)
    if not math.isfinite(distance) or distance < 0:
        raise ValueError("distance_km must be a finite number >= 0")
    raw = BASE_FARE_RS + PER_KM_RATE_RS * distance
    rounded = math.floor(raw / 10.0 + 0.5) * 10
    return float(max(BASE_FARE_RS, rounded))


# -------------------------------------------------------------- haversine

def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in km between two coordinates."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * _EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def _valid_coords(lat: Any, lng: Any) -> Optional[tuple[float, float]]:
    """(lat, lng) floats when both are real coordinates, else None.

    Exactly (0, 0) counts as "not set" — it is in the ocean off Ghana,
    never a Pakistani shop/home, and is the classic unset-default value.
    """
    try:
        lat_f, lng_f = float(lat), float(lng)
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat_f) and math.isfinite(lng_f)):
        return None
    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lng_f <= 180.0):
        return None
    if lat_f == 0.0 and lng_f == 0.0:
        return None
    return lat_f, lng_f


# --------------------------------------------------------------- Dijkstra

def dijkstra_shortest_path(
    graph: dict[Any, list[tuple[Any, float]]], start: Any, goal: Any
) -> Optional[tuple[float, list[Any]]]:
    """Shortest path in a weighted graph (Dijkstra with a binary heap).

    graph: {node: [(neighbour, weight_km), ...]}. Returns
    (total_weight, [start, ..., goal]) or None when goal is unreachable.
    Negative weights are rejected (road segment lengths cannot be).
    """
    for edges in graph.values():
        for _neighbour, weight in edges:
            if weight < 0 or not math.isfinite(weight):
                raise ValueError("edge weights must be finite and >= 0")
    dist: dict[Any, float] = {start: 0.0}
    prev: dict[Any, Any] = {}
    heap: list[tuple[float, int, Any]] = [(0.0, 0, start)]
    counter = 1
    visited: set[Any] = set()
    while heap:
        current_dist, _seq, node = heapq.heappop(heap)
        if node in visited:
            continue
        visited.add(node)
        if node == goal:
            break
        for neighbour, weight in graph.get(node, []):
            candidate = current_dist + weight
            if candidate < dist.get(neighbour, math.inf):
                dist[neighbour] = candidate
                prev[neighbour] = node
                heapq.heappush(heap, (candidate, counter, neighbour))
                counter += 1
    if goal not in dist:
        return None
    path = [goal]
    while path[-1] != start:
        path.append(prev[path[-1]])
    path.reverse()
    return dist[goal], path


def shortest_route_distance_km(
    routes: list[list[float]],
) -> Optional[tuple[float, int]]:
    """Shortest of several alternative routes, via Dijkstra.

    Each route is its segment lengths in km (Directions steps). The
    alternatives become one graph sharing the origin/destination nodes:

        origin --seg--> (route i, step 1) --seg--> ... --> destination

    and Dijkstra finds the cheapest origin->destination path, i.e. the
    shortest alternative — genuinely searched, not just min() over sums
    (a route whose first segment is shortest can still lose overall).
    Returns (distance_km, route_index) or None when no route is usable.
    """
    graph: dict[Any, list[tuple[Any, float]]] = {"origin": [], "destination": []}
    usable = False
    for i, segments in enumerate(routes or []):
        if not segments:
            continue
        if any(
            (not math.isfinite(float(s))) or float(s) < 0 for s in segments
        ):
            continue
        usable = True
        previous: Any = "origin"
        for j, segment in enumerate(segments):
            node = ("route", i, j)
            graph.setdefault(previous, []).append((node, float(segment)))
            graph.setdefault(node, [])
            previous = node
        graph[previous].append(("destination", 0.0))
    if not usable:
        return None
    result = dijkstra_shortest_path(graph, "origin", "destination")
    if result is None:
        return None
    distance, path = result
    # The route index is on the first intermediate node of the path.
    route_index = next(
        node[1] for node in path if isinstance(node, tuple) and node[0] == "route"
    )
    return distance, route_index


# ----------------------------------------------------------------- Google

def _http_get_json(url: str, params: dict[str, str]) -> dict:
    """GET JSON (separate seam so tests mock it; never logs the API key)."""
    resp = httpx.get(url, params=params, timeout=_GOOGLE_TIMEOUT_S)
    resp.raise_for_status()
    return resp.json()


def _directions_route_segments(payload: dict) -> list[list[float]]:
    """Segment lengths (km) per alternative route from a Directions reply.

    Steps are the segments; a leg without steps contributes its whole
    leg distance as one segment. Routes with no distance data at all
    are dropped rather than treated as 0 km.
    """
    routes: list[list[float]] = []
    for route in payload.get("routes") or []:
        segments: list[float] = []
        for leg in route.get("legs") or []:
            steps = leg.get("steps") or []
            if steps:
                for step in steps:
                    metres = ((step.get("distance") or {}).get("value"))
                    if metres is not None:
                        segments.append(float(metres) / 1000.0)
            else:
                metres = ((leg.get("distance") or {}).get("value"))
                if metres is not None:
                    segments.append(float(metres) / 1000.0)
        if segments:
            routes.append(segments)
    return routes


def _google_road_distance_km(
    origin: tuple[float, float], destination: tuple[float, float], api_key: str
) -> Optional[float]:
    """Road distance via Google, or None when Google gives no answer.

    Directions alternatives first (shortest chosen by Dijkstra), then
    Distance Matrix. Any failure (network, quota, no route) returns
    None so the caller falls back to the labelled haversine estimate —
    a Google outage must never break checkout or invent a distance.
    """
    origin_s = f"{origin[0]},{origin[1]}"
    destination_s = f"{destination[0]},{destination[1]}"
    try:
        payload = _http_get_json(
            _GOOGLE_DIRECTIONS_URL,
            {
                "origin": origin_s,
                "destination": destination_s,
                "mode": "driving",
                "alternatives": "true",
                "key": api_key,
            },
        )
        if payload.get("status") == "OK":
            shortest = shortest_route_distance_km(
                _directions_route_segments(payload)
            )
            if shortest is not None:
                return shortest[0]
    except Exception as exc:  # noqa: BLE001 - fall through to Distance Matrix
        logger.warning("Google Directions lookup failed: %s", type(exc).__name__)
    try:
        payload = _http_get_json(
            _GOOGLE_DISTANCE_MATRIX_URL,
            {
                "origins": origin_s,
                "destinations": destination_s,
                "mode": "driving",
                "key": api_key,
            },
        )
        if payload.get("status") != "OK":
            return None
        rows = payload.get("rows") or []
        elements = (rows[0].get("elements") if rows else None) or []
        if not elements or elements[0].get("status") != "OK":
            return None
        metres = ((elements[0].get("distance") or {}).get("value"))
        if metres is None:
            return None
        return float(metres) / 1000.0
    except Exception as exc:  # noqa: BLE001 - caller falls back to estimate
        logger.warning(
            "Google Distance Matrix lookup failed: %s", type(exc).__name__
        )
        return None


# ------------------------------------------------------------- shop coords

def shop_coordinates(manager_id: str) -> Optional[tuple[float, float]]:
    """Shop (area manager) coordinates from the WEB project, or None.

    Reads area_managers.latitude/longitude when the columns/values are
    present. select("*") is deliberate: before the web coordinates SQL
    is applied the columns simply are not in the row, which reads as
    "not set" instead of erroring. Any lookup failure is None — the
    quote then reports "unavailable", never a guessed position.
    """
    if not manager_id:
        return None
    try:
        res = (
            get_web_client()
            .table("area_managers")
            .select("*")
            .eq("id", str(manager_id))
            .limit(1)
            .execute()
        )
    except Exception as exc:  # noqa: BLE001 - unavailable, never guessed
        logger.warning("shop coordinates lookup failed: %s", type(exc).__name__)
        return None
    rows = res.data or []
    if not rows:
        return None
    return _valid_coords(rows[0].get("latitude"), rows[0].get("longitude"))


# ------------------------------------------------------------------ quote

def quote_delivery(
    manager_id: str, customer_latitude: Any, customer_longitude: Any
) -> dict[str, Any]:
    """Delivery quote for one shop -> customer pair.

    Returns {"distance_km": float|None, "delivery_fee": float|None,
    "basis": "road"|"estimated"|"unavailable"}. distance_km is rounded
    to 1 decimal and the fee is computed from that rounded distance, so
    the distance shown to the customer always matches the fee charged.
    """
    customer = _valid_coords(customer_latitude, customer_longitude)
    shop = shop_coordinates(manager_id) if customer else None
    if customer is None or shop is None:
        return {"distance_km": None, "delivery_fee": None, "basis": "unavailable"}

    api_key = os.environ.get("GOOGLE_MAPS_API_KEY", "").strip()
    distance_km: Optional[float] = None
    basis = "estimated"
    if api_key:
        road_km = _google_road_distance_km(shop, customer, api_key)
        if road_km is not None and math.isfinite(road_km) and road_km >= 0:
            distance_km = road_km
            basis = "road"
    if distance_km is None:
        distance_km = haversine_km(shop[0], shop[1], customer[0], customer[1]) * ROAD_FACTOR
        basis = "estimated"

    distance_km = round(distance_km, 1)
    return {
        "distance_km": distance_km,
        "delivery_fee": delivery_fee_for_distance(distance_km),
        "basis": basis,
    }
