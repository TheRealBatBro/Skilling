"""Keeps the book in Home Assistant: storage, time, events and notifications."""
from __future__ import annotations

from collections.abc import Callable
import json
import logging
import re
from pathlib import Path
from typing import Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey

from .book import MONEY, OPEN, PENDING, ROLE_TABLET, Book, ChoreError
from .const import APPROVE_ACTION, DOMAIN, EVENT, PANEL_URL, SIGNAL
from .texts import DA, month_name, number, tr

_LOGGER = logging.getLogger(__name__)
SAVE_DELAY = 2
# the open screens; they outlive a reload of the integration, and then follow the new manager
SCREENS: HassKey[set[Callable[[Manager], None]]] = HassKey(f"{DOMAIN}_screens")
SPEECH = re.compile(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}")
# which setting turns off the notification about what
TELL = {"pending": "tell_waiting", "redeemed": "tell_waiting", "approved": "tell_answer", "rejected": "tell_answer",
        "assigned": "tell_new", "payout_asked": "tell_waiting", "payout_declined": "tell_answer", "paid": "tell_answer", "adjusted": "tell_bonus", "statement": "tell_month"}


def get_manager(hass: HomeAssistant) -> Manager:
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    raise HomeAssistantError(tr(hass.config.language, "Skilling isn't set up yet"))


def _page_words() -> dict[str, str]:
    return json.loads((Path(__file__).parent / "frontend" / "da.json").read_text(encoding="utf-8"))


class Manager:
    def __init__(self, hass: HomeAssistant, version: str = "") -> None:
        self.version = version
        self.hass = hass
        self.store: Store[dict[str, Any]] = Store(hass, 1, DOMAIN)
        self.book = Book(None, dt_util.now)
        self.texts: list[str] = []
        self.built_in: dict[str, dict[str, str]] = {}
        self._listeners = hass.data.setdefault(SCREENS, set())
        self._stop: list[CALLBACK_TYPE] = []

    async def async_start(self) -> None:
        self.book = Book(await self.store.async_load(), dt_util.now)
        page = await self.hass.async_add_executor_job(_page_words)
        self.built_in = {"da": {**page, **DA}}
        self.texts = list(self.built_in["da"])
        self._stop = [
            async_track_time_change(self.hass, self._minute, second=2),
            self.hass.bus.async_listen("mobile_app_notification_action", self._pressed),
        ]
        self.book.roll()
        self.changed()

    @callback
    def begin(self, answers: dict[str, Any]) -> None:
        self.book.begin(answers)
        self.changed()

    @callback
    def stop(self) -> None:
        while self._stop:
            self._stop.pop()()

    async def async_save_now(self) -> None:
        await self.store.async_save(self.book.data)

    @property
    def words(self) -> dict[str, dict[str, str]]:
        return self.book.data["words"]

    # ── who is asking ──────────────────────────────────────────────────
    def person_of(self, user_id: str | None) -> str | None:
        if not user_id:
            return None
        for state in self.hass.states.async_all("person"):
            if state.attributes.get("user_id") == user_id:
                return state.entity_id
        return None

    def name(self, person: str | None) -> str:
        state = self.hass.states.get(person or "")
        return state.name if state else (person or "").removeprefix("person.").replace("_", " ").title()

    # ── changes ────────────────────────────────────────────────────────
    @callback
    def listen(self, listener: Callable[[Manager], None]) -> CALLBACK_TYPE:
        self._listeners.add(listener)
        return lambda: self._listeners.discard(listener)

    @callback
    def changed(self) -> None:
        """Save, tell every open screen, and pass on what happened."""
        self.store.async_delay_save(lambda: self.book.data, SAVE_DELAY)
        for listener in list(self._listeners):
            listener(self)
        async_dispatcher_send(self.hass, SIGNAL)
        for kind, payload in self.book.take_events():
            self.hass.bus.async_fire(EVENT, {"type": kind, **payload})
            self._notify(kind, payload)

    @callback
    def _minute(self, now: Any) -> None:
        now = dt_util.as_local(now)
        clock = now.strftime("%H:%M")
        if clock == "00:00" or self.book.data["month"] != now.strftime("%Y-%m"):
            self.book.roll()
            self.changed()
        reminder = self.book.data["settings"]["reminder"]
        if reminder and clock == reminder[:5]:
            self._remind()
        for moment, task in self.book.slots(clock):
            if self.book.people.get(task["person"], {}).get("away"):
                continue
            if moment == "starts" and not self.book.settings["tell_start"]:
                continue
            title = "It's time" if moment == "starts" else "{n} minutes left"
            values = {"n": self.book.settings["warn"], "title": task["title"], "time": task["time_to"]}
            message = "{title}, before {time}" if task["time_to"] else "{title}"
            self._send(task["person"], title, message, f"skilling-{task['id']}", values)

    def _remind(self) -> None:
        today = self.book.today().isoformat()
        for person in self.book.earners():
            left = [
                t["title"] for t in self.book.tasks.values()
                if t["person"] == person and t["status"] == OPEN and (t["due"] or today) <= today
            ]
            if left and not self.book.people[person]["away"]:
                self._send(person, "One chore left today" if len(left) == 1 else "{count} chores left today", "{list}", "skilling-left",
                           {"count": len(left), "list": ", ".join(left)})

    @callback
    def _pressed(self, event: Event) -> None:
        """The Approve button on a parent's notification."""
        action = str(event.data.get("action", ""))
        if not action.startswith(APPROVE_ACTION):
            return
        parent = self.person_of(event.context.user_id)
        if not self.book.is_parent(parent):
            return
        try:
            self.book.approve(action.removeprefix(APPROVE_ACTION), parent)
        except ChoreError:
            return  # somebody else was faster
        self.changed()

    # ── language and notifications ─────────────────────────────────────
    @callback
    def speaks(self, user_id: str, language: str) -> None:
        """Remember the language each person uses, so notifications match their screen."""
        settings = self.book.people.get(self.person_of(user_id) or "")
        if settings and SPEECH.fullmatch(language) and settings.get("lang") != language:
            settings["lang"] = language
            self.store.async_delay_save(lambda: self.book.data, SAVE_DELAY)

    def language(self, person: str | None) -> str:
        return self.book.people.get(person or "", {}).get("lang") or self.hass.config.language

    def currency(self, language: str | None) -> str:
        """The money or the coins. Coins without a name of their own follow the language."""
        name = self.book.currency
        return tr(language, "coins", self.words) if name == "coins" else name

    def worth(self, person: str, amount: float) -> str:
        """An amount, written the way this reader writes it."""
        return f"{number(self.language(person), amount)} {self.currency(self.language(person))}"

    def _notify(self, kind: str, data: dict[str, Any]) -> None:
        if kind in ("payout_cancelled", "payout_declined", "paid"):  # nothing left for the parents to answer
            for parent in self.book.parents_of(data["person"]):
                self._clear(parent, f"skilling-payout-{data['person']}")
        if not self.book.settings.get(TELL.get(kind, ""), True):
            return
        person, name = data.get("person"), self.name(data.get("person"))
        task = data.get("task") or {}
        tag = f"skilling-{task.get('id')}"

        def about(reader: str) -> dict[str, Any]:
            return {"title": task["title"], "value": self.worth(reader, task["value"])}

        def worded(reader: str) -> str:
            return "{title}, worth {value}" if task["value"] and (not task["person"] or self.book.has_bank(task["person"])) else "{title}"

        if kind == "pending":
            for parent in self.book.parents_of(person):
                if parent != person:
                    self._send(parent, "{name} finished a chore", worded(parent), tag, {"name": name, **about(parent)}, approve=task["id"])
        elif kind == "approved":
            self._send(person, "Chore approved", "{title}: {value} is in your bank" if task["value"] and self.book.has_bank(person) else "{title}", tag, about(person))
            for parent in self.book.parents_of(person):
                self._clear(parent, tag)
        elif kind == "rejected":
            self._send(person, "Almost there", "{title} needs another go", tag, about(person))
        elif kind == "assigned":
            self._send(person, "New chore", worded(person), tag, about(person))
        elif kind == "adjusted" and data["amount"] > 0:
            self._send(person, "You got a bonus", "{value} for {reason}" if data["text"] else "{value}", "skilling-bonus",
                       {"value": self.worth(person, data["amount"]), "reason": data["text"]})
        elif kind == "redeemed":
            for parent in self.book.parents_of(person):
                self._send(parent, "{name} picked a reward", "{title} for {value}", f"skilling-{data['claim']['id']}",
                           {"name": name, "title": data["claim"]["title"], "value": self.worth(parent, data["claim"]["cost"])})
        elif kind == "payout_asked":
            for parent in self.book.parents_of(person):
                self._send(parent, "{name} would like to be paid", "{value} now, before the month ends", f"skilling-payout-{person}",
                           {"name": name, "value": self.worth(parent, data["amount"])}, path=f"/{PANEL_URL}/family")
        elif kind == "payout_declined":
            self._send(person, "Not paid out this time", "Your {value} are still safe in the bank", "skilling-payout", {"value": self.worth(person, data["amount"])})
        elif kind == "paid" and data.get("asked"):
            self._send(person, "You've been paid", "{value} from your bank", "skilling-payout", {"value": self.worth(person, data["amount"])})
        elif kind == "statement":
            cash = self.book.settings["unit"] == MONEY
            mine: dict[str, list[dict[str, Any]]] = {}
            for row in data["statements"]:
                for parent in self.book.parents_of(row["person"]):
                    mine.setdefault(parent, []).append(row)
            for parent, rows in mine.items():
                language = self.language(parent)
                lines = [
                    tr(language, "{name}: {value} for {count} chores", self.words, name=self.name(r["person"]),
                       value=self.worth(parent, r["amount"]), count=r["chores"])
                    for r in rows
                ]
                self._send(parent, "{month} is ready to pay" if cash else "{month} is over", "{lines}", "skilling-month",
                           {"month": month_name(language, data["month"]), "lines": "\n".join(lines)}, path=f"/{PANEL_URL}/family")

    def _service(self, person: str | None) -> str | None:
        settings = self.book.people.get(person or "")
        service = settings["notify"] if settings and settings["role"] != ROLE_TABLET else ""
        return service if service and self.hass.services.has_service("notify", service) else None

    def _send(self, person: str, title: str, message: str, tag: str, values: dict[str, Any], path: str = f"/{PANEL_URL}", approve: str = "", service: str | None = None) -> None:
        if not (service := service or self._service(person)):
            return
        language = self.language(person)
        data: dict[str, Any] = {"tag": tag, "channel": "Skilling", "clickAction": path, "url": path, "notification_icon": "mdi:piggy-bank"}
        if approve:
            data["actions"] = [{"action": APPROVE_ACTION + approve, "title": tr(language, "Approve", self.words)}]
        self._call(service, {"title": tr(language, title, self.words, **values), "message": tr(language, message, self.words, **values), "data": data})

    def test(self, person: str, service: str) -> None:
        self._send(person, "Test from Skilling", "Notifications work", "skilling-test", {}, service=service)

    def _clear(self, person: str, tag: str) -> None:
        if service := self._service(person):
            self._call(service, {"message": "clear_notification", "data": {"tag": tag}})

    def _call(self, service: str, data: dict[str, Any]) -> None:
        async def send() -> None:
            try:
                await self.hass.services.async_call("notify", service, data, blocking=True)
            except HomeAssistantError as err:
                _LOGGER.warning("Could not notify through notify.%s: %s", service, err)

        self.hass.async_create_task(send())

    # ── figures for sensors ────────────────────────────────────────────
    def counts(self) -> dict[str, int]:
        tasks = self.book.tasks.values()
        return {
            "open": sum(t["status"] == OPEN and t["person"] is None for t in tasks),
            "waiting": sum(t["status"] == PENDING for t in tasks),
        }
