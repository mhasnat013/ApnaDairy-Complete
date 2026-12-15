"""Push notifications: Expo send hook, token validation, promo fan-out.

No network / DB: httpx.post and the Supabase client are faked.
"""

from app.services import notification_service, push_service


class _Resp:
    def __init__(self, payload):
        self._payload = payload

    def json(self):
        return self._payload


def test_send_push_payload_and_prune(monkeypatch):
    calls = {}
    pruned = []

    def fake_post(url, json, headers, timeout):
        calls["url"] = url
        calls["json"] = json
        return _Resp({"data": [
            {"status": "ok", "id": "1"},
            {"status": "error", "message": "gone",
             "details": {"error": "DeviceNotRegistered"}},
        ]})

    monkeypatch.setattr(push_service.httpx, "post", fake_post)
    monkeypatch.setattr(push_service, "_prune", pruned.append)

    sent = push_service.send_push(
        ["ExponentPushToken[a]", "ExponentPushToken[b]", "not-a-token"],
        "Your order was delivered", "Thank you!", kind="delivery",
    )
    assert sent == 1
    assert pruned == ["ExponentPushToken[b]"]
    assert calls["url"] == push_service.EXPO_PUSH_URL
    assert [m["to"] for m in calls["json"]] == [
        "ExponentPushToken[a]", "ExponentPushToken[b]",
    ]
    assert calls["json"][0]["data"] == {"kind": "delivery"}
    assert calls["json"][0]["channelId"] == "default"


def test_send_push_no_tokens_is_noop(monkeypatch):
    monkeypatch.setattr(
        push_service.httpx, "post",
        lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not post")),
    )
    assert push_service.send_push([], "t", "b") == 0
    assert push_service.push_to_user(None, "t", "b") == 0


def test_register_token_rejects_non_expo_token():
    try:
        push_service.register_token("u1", "customer", "fcm-raw-token", "android")
    except ValueError:
        pass
    else:
        raise AssertionError("expected ValueError")


def test_fresh_milk_promo_fans_out_once_per_customer(monkeypatch):
    class _Q:
        def __init__(self, rows):
            self._rows = rows

        def select(self, *a):
            return self

        def eq(self, *a):
            return self

        def execute(self):
            return _RespRows(self._rows)

    class _RespRows:
        def __init__(self, data):
            self.data = data

    class _Client:
        def table(self, name):
            assert name == "push_tokens"
            return _Q([{"user_id": "c1"}, {"user_id": "c1"}, {"user_id": "c2"}])

    created = []
    monkeypatch.setattr(notification_service, "get_mobile_client", lambda: _Client())
    monkeypatch.setattr(
        notification_service, "create_notification",
        lambda cid, title, body, kind="general": created.append((cid, kind)) or {},
    )
    out = notification_service.broadcast_fresh_milk_promo()
    assert out == {"recipients": 2, "notified": 2}
    assert created == [("c1", "promo"), ("c2", "promo")]
