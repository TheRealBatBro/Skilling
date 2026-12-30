"""Actions for automations: add, complete and approve chores, and give bonuses."""
from __future__ import annotations

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import config_validation as cv

from .actions import CHORE, run
from .book import OPEN, PENDING, UNITS, ChoreError
from .const import DOMAIN
from .manager import Manager, get_manager
from .texts import tr

ADD = {k: v for k, v in CHORE.items() if k != "id"}
NAMED = {vol.Required("title"): cv.string, vol.Optional("person"): cv.entity_domain("person")}


def _find(manager: Manager, call: ServiceCall, status: str) -> str:
    """The oldest matching task by name, since automations don't know task ids."""
    title, person = call.data["title"].strip().casefold(), call.data.get("person")
    found = [
        t for t in manager.book.tasks.values()
        if t["status"] == status and t["title"].casefold() == title and (not person or t["person"] in (None, person))
    ]
    if not found:
        raise ServiceValidationError(tr(manager.hass.config.language, "There is no chore called “{title}” to do that with right now", manager.words, title=call.data["title"]))
    return min(found, key=lambda t: (t["person"] != person, t["date"]))["id"]


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    async def _run(call: ServiceCall, action: str, data: dict) -> None:
        manager = get_manager(hass)
        # automations act as a parent; a signed-in person needs to be one
        if call.context.user_id:
            user = await hass.auth.async_get_user(call.context.user_id)
            person = manager.person_of(call.context.user_id)
            if not (manager.book.is_parent(person) or (user and user.is_admin)):
                raise Unauthorized(context=call.context)
        else:
            person = None
        try:
            run(manager, {"person": person, "role": None, "manage": True, "admin": True}, action, data)
        except ChoreError as err:
            raise ServiceValidationError(tr(hass.config.language, err.text, manager.words, **err.values)) from err

    async def add(call: ServiceCall) -> None:
        await _run(call, "save_chore", {**call.data})

    async def complete(call: ServiceCall) -> None:
        data = {"task": _find(get_manager(hass), call, OPEN)}
        if call.data.get("person"):
            data["person"] = call.data["person"]
        await _run(call, "complete", data)

    async def approve(call: ServiceCall) -> None:
        await _run(call, "approve", {"task": _find(get_manager(hass), call, PENDING)})

    async def bonus(call: ServiceCall) -> None:
        await _run(call, "adjust", {**call.data})

    hass.services.async_register(DOMAIN, "add_chore", add, vol.Schema(ADD))
    hass.services.async_register(DOMAIN, "complete_chore", complete, vol.Schema(NAMED))
    hass.services.async_register(DOMAIN, "approve_chore", approve, vol.Schema(NAMED))
    hass.services.async_register(
        DOMAIN, "give_bonus", bonus,
        vol.Schema({vol.Required("person"): cv.entity_domain("person"), vol.Required("amount"): vol.Coerce(float),
                    vol.Required("unit"): vol.In(UNITS), vol.Optional("text", default=""): cv.string}),
    )
