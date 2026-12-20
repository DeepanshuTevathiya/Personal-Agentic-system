from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import main as main_module
from app.services.auth import AuthenticatedUser, get_current_user


@pytest.fixture
def authed_client(monkeypatch):
    monkeypatch.setenv("DAILY_USAGE_LIMIT", "10")
    monkeypatch.setattr(main_module, "DAILY_USAGE_LIMIT", 10)
    main_module.app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=7,
        auth_id="auth-7",
        email="demo@example.com",
    )
    try:
        yield TestClient(main_module.app)
    finally:
        main_module.app.dependency_overrides.clear()


def test_me_returns_credits_summary(authed_client, monkeypatch):
    monkeypatch.setattr(main_module, "DAILY_USAGE_LIMIT_ENABLED", False)
    with patch("app.main.db_get_daily_usage", return_value=3):
        response = authed_client.get("/me")

    assert response.status_code == 200
    assert response.json()["credits"] == {
        "used": 3,
        "limit": 10,
        "remaining": 7,
        "limit_enabled": False,
    }


def test_enforce_daily_usage_counts_when_soft_and_blocks_when_enabled(monkeypatch):
    import asyncio

    monkeypatch.setattr(main_module, "DAILY_USAGE_LIMIT", 10)
    monkeypatch.setattr(main_module, "DAILY_USAGE_LIMIT_ENABLED", False)
    with patch("app.main.increment_daily_usage", return_value=11):
        count = asyncio.run(main_module.enforce_daily_usage(7))
    assert count == 11

    monkeypatch.setattr(main_module, "DAILY_USAGE_LIMIT_ENABLED", True)
    with patch("app.main.increment_daily_usage", return_value=11):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(main_module.enforce_daily_usage(7))
    assert exc.value.status_code == 429

