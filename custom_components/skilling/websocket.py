"""The live connection between Home Assistant and the Chores page and cards."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError

from .actions import role_of, run
from .book import ChoreError
from .manager import Manager, get_manager
from .texts import base, tr


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_do)
    websocket_api.async_register_command(hass, ws_words)


@websocket_api.websocket_command({vol.Required("type"): "skilling/subscribe", vol.Optional("language", default=""): str})
@callback
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Send what this person may see now and again whenever it changes."""
    try:
        manager = get_manager(hass)
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return

    manager.speaks(connection.user.id, msg["language"])

    @callback
    def send(manager: Manager) -> None:
        me = role_of(manager, connection.user)
        data = {**manager.book.view(me), "me": me, "version": manager.version}
        if me["manage"]:
            data["notify"] = sorted(s for s in hass.services.async_services().get("notify", {}) if s.startswith("mobile_app_"))
        connection.send_message(websocket_api.event_message(msg["id"], data))

    connection.subscriptions[msg["id"]] = manager.listen(send)
    connection.send_result(msg["id"])
    send(manager)


@websocket_api.websocket_command(
    {vol.Required("type"): "skilling/do", vol.Required("action"): str, vol.Optional("language", default=""): str, vol.Optional("data", default={}): dict}
)
@callback
def ws_do(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    try:
        manager = get_manager(hass)
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    try:
        result = run(manager, role_of(manager, connection.user), msg["action"], msg["data"])
    except ChoreError as err:
        connection.send_error(msg["id"], "not_done", tr(msg["language"], err.text, manager.words, **err.values))
        return
    connection.send_result(msg["id"], {"result": result})


@websocket_api.websocket_command(
    {vol.Required("type"): "skilling/words", vol.Required("language"): str, vol.Optional("all", default=False): bool}
)
@callback
def ws_words(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The family's own translations, and for the translation page every text there is."""
    try:
        manager = get_manager(hass)
    except HomeAssistantError as err:
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, str(err))
        return
    language = base(msg["language"])
    result: dict[str, Any] = {"words": manager.words.get(language, {})}
    if msg["all"]:
        result["texts"] = manager.texts
        result["built_in"] = manager.built_in.get(language, {})
    connection.send_result(msg["id"], result)
