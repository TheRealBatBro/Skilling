"""Sensors: each person's bank and chores left, plus chores for anyone and approvals."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorEntityDescription, SensorStateClass
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import SkillingEntry
from .const import DOMAIN, SIGNAL
from .manager import Manager


@dataclass(frozen=True, kw_only=True)
class PersonSensor(SensorEntityDescription):
    value: Callable[[dict[str, Any]], float | int]
    unit: str | None = None  # a setting that names the currency


PERSON_SENSORS = (
    PersonSensor(key="money", icon="mdi:cash", unit="money", state_class=SensorStateClass.TOTAL, value=lambda p: p["money"]),
    PersonSensor(key="coins", icon="mdi:hand-coin", unit="coins", state_class=SensorStateClass.TOTAL, value=lambda p: p["coins"]),
    PersonSensor(key="left", icon="mdi:format-list-checks", value=lambda p: p["left"]),
)


async def async_setup_entry(hass: HomeAssistant, entry: SkillingEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    manager = entry.runtime_data
    known: set[str] = set()
    async_add_entities([CountSensor(manager, "open", "mdi:hand-back-right"),
                        CountSensor(manager, "waiting", "mdi:check-decagram-outline")])

    @callback
    def follow() -> None:
        """Sensors come and go with the people in the book."""
        now = set(manager.book.earners())
        if new := now - known:
            async_add_entities(PersonBankSensor(manager, person, d) for person in sorted(new) for d in PERSON_SENSORS)
        registry = er.async_get(hass)
        for person in known - now:
            for description in PERSON_SENSORS:
                if entity_id := registry.async_get_entity_id("sensor", DOMAIN, f"{person}_{description.key}"):
                    registry.async_remove(entity_id)
        known.clear()
        known.update(now)

    follow()
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL, follow))


class SkillingSensor(SensorEntity):
    _attr_should_poll = False
    _attr_has_entity_name = True

    def __init__(self, manager: Manager) -> None:
        self.manager = manager

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL, self.async_write_ha_state))


class PersonBankSensor(SkillingSensor):
    entity_description: PersonSensor

    def __init__(self, manager: Manager, person: str, description: PersonSensor) -> None:
        super().__init__(manager)
        self.entity_description = description
        self.person = person
        self._attr_unique_id = f"{person}_{description.key}"
        self._attr_translation_key = description.key
        self._attr_translation_placeholders = {"person": manager.name(person)}
        self.entity_id = f"sensor.skilling_{person.removeprefix('person.')}_{description.key}"

    @property
    def available(self) -> bool:
        return self.person in self.manager.book.people

    @property
    def native_unit_of_measurement(self) -> str | None:
        unit = self.entity_description.unit
        return self.manager.book.data["settings"][unit] if unit else None

    @property
    def native_value(self) -> float | int:
        book = self.manager.book
        return self.entity_description.value({**book.people[self.person], **book.figures(self.person)})

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        book, key = self.manager.book, self.entity_description.key
        figures = book.figures(self.person)
        if key == "left":
            today = book.today().isoformat()
            return {
                "person": self.person, "streak": figures["streak"], "done_today": figures["done_today"], "waiting": figures["waiting"],
                "chores": [t["title"] for t in book.tasks.values() if t["person"] == self.person and t["status"] == "open" and (t["due"] or today) <= today],
            }
        return {"person": self.person, "this_month": figures[f"month_{key}"]}


class CountSensor(SkillingSensor):
    def __init__(self, manager: Manager, key: str, icon: str) -> None:
        super().__init__(manager)
        self.key = key
        self._attr_unique_id = f"count_{key}"
        self._attr_translation_key = key
        self._attr_icon = icon
        self.entity_id = f"sensor.skilling_{key}"

    @property
    def native_value(self) -> int:
        return self.manager.counts()[self.key]
