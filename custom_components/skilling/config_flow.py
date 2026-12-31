"""The setup guide. It goes through every setting, one small step at a time.

The same steps run again from "Reconfigure" on the integration, filled in with
what the family uses now.
"""
from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import voluptuous as vol

from homeassistant.components.http import KEY_HASS_USER
from homeassistant.config_entries import SOURCE_RECONFIGURE, ConfigEntryState, ConfigFlow, ConfigFlowResult
from homeassistant.helpers import selector as sel
from homeassistant.helpers.http import current_request

from .book import COINS, DEFAULT_SETTINGS, LATE, MONEY, ROLE_MEMBER, ROLE_PARENT, ROLE_TABLET, THEMES, UNITS, Book
from .const import DOMAIN, NAME
from .texts import tr

SIGNS = {"DKK": "kr", "NOK": "kr", "SEK": "kr", "ISK": "kr", "EUR": "€", "USD": "$", "GBP": "£", "CAD": "$", "AUD": "$", "NZD": "$", "PLN": "zł", "CZK": "Kč", "JPY": "¥"}
FIRST_LOOK = {ROLE_PARENT: "adult", ROLE_MEMBER: "kids", ROLE_TABLET: "clean"}
WARN = (0, 5, 10, 15, 30, 60)
NO_PHONE = "none"

# steps that are nothing but switches and simple choices, in the order they are asked
PAGES: dict[str, tuple[str, ...]] = {
    "privacy": ("bank_private", "family", "bank_sensors"),
    "children": ("looks", "undo", "early", "goals", "shop", "claim", "claim_max", "open_max"),
    "time": ("late", "carry", "warn", "reminder"),
    "tell": ("tell_new", "tell_start", "tell_answer", "tell_bonus", "tell_waiting", "tell_month"),
    "fun": ("levels", "streaks", "ranking", "cheer", "motion"),
}


def _choose(options: list[str], key: str, dropdown: bool = True) -> sel.SelectSelector:
    mode = sel.SelectSelectorMode.DROPDOWN if dropdown else sel.SelectSelectorMode.LIST
    return sel.SelectSelector(sel.SelectSelectorConfig(options=options, translation_key=key, mode=mode))


def _number(most: float, step: float | str = 1) -> sel.NumberSelector:
    return sel.NumberSelector(sel.NumberSelectorConfig(min=0, max=most, step=step, mode=sel.NumberSelectorMode.BOX))


PEOPLE = sel.EntitySelector(sel.EntitySelectorConfig(domain="person", multiple=True))


class SkillingConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    def __init__(self) -> None:
        self.settings: dict[str, Any] = dict(DEFAULT_SETTINGS)
        self.people: dict[str, dict[str, Any]] = {}
        self.book: Book | None = None  # what is there already, when this is a second time
        self.rate: float | None = None
        self.queue: list[str] = []
        self.pages = list(PAGES)
        self.step = 0

    # ── the way in ─────────────────────────────────────────────────────
    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        self.settings["money"] = SIGNS.get(self.hass.config.currency, self.hass.config.currency)
        return await self.async_step_currency()

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        entry = self._get_reconfigure_entry()
        if entry.state is not ConfigEntryState.LOADED:
            return self.async_abort(reason="not_running")
        self.book = entry.runtime_data.book
        self.settings = dict(self.book.settings)
        self.people = {p: {k: v[k] for k in ("role", "theme", "notify", "allowance", "trusted", "may_ask", "parents")} for p, v in self.book.people.items()}
        return await self.async_step_currency()

    def _called(self, unit: str) -> str:
        """What the money or coins are called, in this language."""
        name = self.settings[unit]
        return tr(self.hass.config.language, "coins") if name == "coins" else name

    def _form(self, step: str, fields: dict[Any, Any], errors: dict[str, str] | None = None, **words: str) -> ConfigFlowResult:
        people = len([p for p in self.people.values() if p["role"] != ROLE_TABLET]) or 1
        total = 3 + people + len(PAGES)
        return self.async_show_form(step_id=step, data_schema=vol.Schema(fields), errors=errors or {}, last_step=step == list(PAGES)[-1],
                                    description_placeholders={"step": str(self.step), "steps": str(total), **words})

    # ── money or coins, never both ─────────────────────────────────────
    async def async_step_currency(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            self.settings["unit"] = user_input["unit"]
            return await (self.async_step_money() if user_input["unit"] == MONEY else self.async_step_coins())
        self.step = 1
        return self._form("currency", {vol.Required("unit", default=self.settings["unit"]): _choose(list(UNITS), "unit", False)})

    async def async_step_money(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._amounts(MONEY, 12, user_input)

    async def async_step_coins(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._amounts(COINS, 24, user_input)

    async def _amounts(self, unit: str, longest: int, user_input: dict[str, Any] | None) -> ConfigFlowResult:
        turns = self.book is not None and self.book.settings["unit"] != unit and self.book.in_use()
        errors: dict[str, str] = {}
        if user_input is not None:
            name = user_input[unit].strip()
            if not 0 < len(name) <= longest:
                errors[unit] = "name_length"
            if turns and user_input["rate"] <= 0:
                errors["rate"] = "rate"
            if not errors:
                self.rate = user_input.pop("rate", None)
                if turns:
                    for person in self.people.values():
                        person["allowance"] = round(person["allowance"] * (self.rate if unit == MONEY else 1 / self.rate), 2)
                # the plain word is kept as it is, so it follows each reader's language
                plain = unit == COINS and name.casefold() in ("coins", tr(self.hass.config.language, "coins"))
                self.settings.update({**user_input, unit: "coins" if plain else name})
                return await self.async_step_family()
        now = {**self.settings, unit: self._called(unit), **(user_input or {})}
        self.step = 2
        fields: dict[Any, Any] = {vol.Required(unit, default=now[unit]): sel.TextSelector()}
        if turns:
            fields[vol.Required("rate", default=now.get("rate", 1))] = _number(1_000_000, "any")
        fields[vol.Required("value", default=now["value"])] = _number(1_000_000, "any")
        for key in ("approval", "approve"):
            fields[vol.Required(key, default=now[key])] = sel.BooleanSelector()
        return self._form(unit, fields, errors)

    # ── the family ─────────────────────────────────────────────────────
    async def _first_guess(self) -> dict[str, list[str]]:
        """Whoever is setting this up is a parent, and so are the other administrators."""
        guess: dict[str, list[str]] = {ROLE_PARENT: [], ROLE_MEMBER: [], ROLE_TABLET: []}
        request = current_request.get()
        me = request.get(KEY_HASS_USER) if request else None
        for state in self.hass.states.async_all("person"):
            user_id = state.attributes.get("user_id")
            user = await self.hass.auth.async_get_user(user_id) if user_id else None
            boss = user is not None and (user.is_admin or (me is not None and user.id == me.id))
            guess[ROLE_PARENT if boss else ROLE_MEMBER].append(state.entity_id)
        return guess

    async def async_step_family(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if not self.hass.states.async_all("person") and not self.people:
            return await self._next_page()  # nobody to choose from yet; the page asks later
        errors: dict[str, str] = {}
        if user_input is not None:
            roles = {ROLE_PARENT: user_input.get("parents", []), ROLE_MEMBER: user_input.get("children", []), ROLE_TABLET: user_input.get("screens", [])}
            chosen = [p for people in roles.values() for p in people]
            if not roles[ROLE_PARENT]:
                errors["parents"] = "no_parent"
            elif len(chosen) != len(set(chosen)):
                errors["base"] = "twice"
            elif set(self.people) - set(chosen) and self.book:
                errors["base"] = "missing"  # leaving out would empty a bank, so that is done on the page
            else:
                self.settings.update({k: user_input[k] for k in ("parent_bank", "ask_payout") if k in user_input})
                before, self.people = self.people, {}
                for role, people in roles.items():
                    for person in people:
                        old = before.get(person, {"theme": FIRST_LOOK[role], "notify": "", "allowance": 0.0, "trusted": False, "may_ask": True, "parents": []})
                        self.people[person] = {**old, "role": role}
                self.queue = [p for p, v in self.people.items() if v["role"] != ROLE_TABLET]
                return await self.async_step_person()
        else:
            roles = {r: [p for p, v in self.people.items() if v["role"] == r] for r in (ROLE_PARENT, ROLE_MEMBER, ROLE_TABLET)} if self.people else await self._first_guess()
        self.step = 3
        now = {**self.settings, **(user_input or {})}
        return self._form("family", {
            vol.Required("parents", default=roles[ROLE_PARENT]): PEOPLE,
            vol.Optional("children", default=roles[ROLE_MEMBER]): PEOPLE,
            vol.Optional("screens", default=roles[ROLE_TABLET]): PEOPLE,
            vol.Required("parent_bank", default=now["parent_bank"]): sel.BooleanSelector(),
            # coins aren't paid out
            **({vol.Required("ask_payout", default=now["ask_payout"]): sel.BooleanSelector()} if self.settings["unit"] == MONEY else {}),
        }, errors)

    async def async_step_person(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Once for each person."""
        if user_input is not None:
            person = self.people[self.queue.pop(0)]
            phone = user_input.pop("notify", NO_PHONE)
            if "approval" in user_input:
                user_input["trusted"] = not user_input.pop("approval")
            person.update(user_input, notify="" if phone == NO_PHONE else phone)
        if not self.queue:
            return await self._next_page()
        person, now = self.queue[0], self.people[self.queue[0]]
        parents = [p for p, v in self.people.items() if v["role"] == ROLE_PARENT]
        phones = sorted({s for s in self.hass.services.async_services_for_domain("notify") if s.startswith("mobile_app_")} | ({now["notify"]} - {""}))
        fields: dict[Any, Any] = {vol.Required("theme", default=now["theme"]): _choose(list(THEMES), "look")}
        if phones:
            options = [sel.SelectOptionDict(value=NO_PHONE, label="-")] + [
                sel.SelectOptionDict(value=p, label=p.removeprefix("mobile_app_").replace("_", " ")) for p in phones]
            fields[vol.Required("notify", default=now["notify"] or NO_PHONE)] = sel.SelectSelector(
                sel.SelectSelectorConfig(options=options, translation_key="phone", mode=sel.SelectSelectorMode.DROPDOWN))
        if now["role"] == ROLE_MEMBER or self.settings["parent_bank"]:
            fields[vol.Required("allowance", default=now["allowance"])] = _number(1_000_000, "any")
        if now["role"] == ROLE_MEMBER:
            if self.settings["approval"]:
                fields[vol.Required("approval", default=not now["trusted"])] = sel.BooleanSelector()
            if self.settings["ask_payout"] and self.settings["unit"] == MONEY:
                fields[vol.Required("may_ask", default=now["may_ask"])] = sel.BooleanSelector()
            if len(parents) > 1:
                fields[vol.Optional("parents", default=[p for p in now["parents"] if p in parents])] = sel.EntitySelector(
                    sel.EntitySelectorConfig(include_entities=parents, multiple=True))
        self.step += 1
        state = self.hass.states.get(person)
        return self._form("person", fields, name=state.name if state else person.removeprefix("person."), unit=self._called(self.settings["unit"]))

    # ── everything else ────────────────────────────────────────────────
    async def _next_page(self) -> ConfigFlowResult:
        if not self.pages:
            return await self._finish()
        step: Callable[[], Awaitable[ConfigFlowResult]] = getattr(self, f"async_step_{self.pages[0]}")
        return await step()

    async def _page(self, page: str, user_input: dict[str, Any] | None) -> ConfigFlowResult:
        if user_input is not None:
            if page == "time":
                user_input = {**user_input, "warn": int(user_input["warn"]), "reminder": user_input.get("reminder", "")[:5]}
            self.settings.update({k: int(v) if k in ("claim_max", "open_max") else v for k, v in user_input.items()})
            self.pages.remove(page)
            return await self._next_page()
        fields: dict[Any, Any] = {}
        for key in PAGES[page]:
            now = self.settings[key]
            if key == "late":
                fields[vol.Required(key, default=now)] = _choose(list(LATE), "late")
            elif key == "warn":
                fields[vol.Required(key, default=str(now))] = _choose([str(n) for n in sorted({*WARN, now})], "warn")
            elif key == "reminder":
                fields[vol.Optional(key, description={"suggested_value": now} if now else None)] = sel.TimeSelector()
            elif key in ("claim_max", "open_max"):
                fields[vol.Required(key, default=now)] = _number(99)
            else:
                fields[vol.Required(key, default=now)] = sel.BooleanSelector()
        self.step += 1
        return self._form(page, fields)

    async def async_step_privacy(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._page("privacy", user_input)

    async def async_step_children(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._page("children", user_input)

    async def async_step_time(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._page("time", user_input)

    async def async_step_tell(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._page("tell", user_input)

    async def async_step_fun(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        return await self._page("fun", user_input)

    async def _finish(self) -> ConfigFlowResult:
        answers = {"settings": self.settings, "people": self.people, "rate": self.rate}
        if self.source == SOURCE_RECONFIGURE:
            entry = self._get_reconfigure_entry()
            if entry.state is not ConfigEntryState.LOADED:
                return self.async_abort(reason="not_running")
            entry.runtime_data.begin(answers)
            return self.async_abort(reason="reconfigure_successful")
        # the book takes the answers over the first time it opens
        return self.async_create_entry(title=NAME, data={"answers": answers})
