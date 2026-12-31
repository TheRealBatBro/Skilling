"""What can be done, by whom. Shared by the page, the cards and the actions."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.helpers import config_validation as cv

from .book import ASSIGN, LATE, PENDING, REPEAT, ROLE_TABLET, ROLES, THEMES, UNITS, ChoreError
from .manager import Manager
from .texts import HOLE, fits

AMOUNT = vol.All(vol.Coerce(float), vol.Range(min=-1_000_000, max=1_000_000))
VALUE = vol.All(vol.Coerce(float), vol.Range(min=0, max=1_000_000))
TEXT = vol.All(str, vol.Length(max=120))
ICON = vol.All(str, vol.Match(r"^[a-z0-9]+:[a-z0-9-]+\Z"))
ISO_DAY = vol.All(cv.date, lambda d: d.isoformat())
LANGUAGE = vol.All(str, vol.Match(r"^[a-z]{2,3}\Z"))
TIME = vol.Any("", vol.Match(r"^([01]\d|2[0-3]):[0-5]\d\Z"))

CHORE = {
    vol.Optional("id"): vol.Any(None, str),
    vol.Required("title"): TEXT,
    vol.Optional("note"): vol.All(str, vol.Length(max=500)),
    vol.Optional("icon"): ICON,
    vol.Optional("value"): VALUE,
    vol.Optional("assign"): vol.In(ASSIGN),
    vol.Optional("people"): [cv.entity_domain("person")],
    vol.Optional("repeat"): vol.In(REPEAT),
    vol.Optional("days"): [vol.All(vol.Coerce(int), vol.Range(min=0, max=6))],
    vol.Optional("month_day"): vol.All(vol.Coerce(int), vol.Range(min=1, max=31)),
    vol.Optional("every"): vol.All(vol.Coerce(int), vol.Range(min=1, max=365)),
    vol.Optional("due"): vol.Any(None, ISO_DAY),
    vol.Optional("time_from"): TIME,
    vol.Optional("time_to"): TIME,
    vol.Optional("approve"): bool,
}
PERSON = {vol.Required("person"): cv.entity_domain("person")}
TASK = {vol.Required("task"): str}

SWITCHES = (
    "approval", "ask_payout", "parent_bank", "bank_private", "bank_sensors", "family", "looks", "claim", "undo", "early", "goals", "shop", "carry",
    "tell_new", "tell_start", "tell_waiting", "tell_answer", "tell_bonus", "tell_month",
    "levels", "streaks", "ranking", "cheer", "motion",
)
# what a parent can turn off for everyone else
SWITCHED = {"theme": "looks", "claim": "claim", "undo": "undo", "goal": "goals", "redeem": "shop"}

SCHEMAS: dict[str, dict] = {
    # anyone in the family, for themselves
    "complete": {**TASK, vol.Optional("person"): cv.entity_domain("person")},
    "claim": {**TASK, **PERSON},
    "release": TASK,
    "undo": TASK,
    "redeem": {**PERSON, vol.Required("reward"): str},
    "goal": {**PERSON, vol.Required("title"): TEXT, vol.Required("amount"): VALUE},
    "theme": {**PERSON, vol.Required("theme"): vol.In(THEMES)},
    # parents only
    "approve": TASK,
    "reject": TASK,
    "save_chore": CHORE,
    "delete_chore": {vol.Required("id"): str},
    "adjust": {**PERSON, vol.Required("amount"): AMOUNT, vol.Optional("text", default=""): TEXT},
    "pay_out": {**PERSON, vol.Required("amount"): VALUE},
    "pay_statement": {vol.Required("id"): str},
    "ask_payout": {**PERSON, vol.Required("amount"): VALUE},
    "cancel_payout": PERSON,
    "answer_payout": {vol.Required("id"): str, vol.Required("paid"): bool},
    "save_reward": {vol.Optional("id"): vol.Any(None, str), vol.Required("title"): TEXT, vol.Required("cost"): VALUE, vol.Optional("icon"): ICON},
    "delete_reward": {vol.Required("id"): str},
    "give": {vol.Required("id"): str},
    "test_notify": {vol.Required("person"): cv.entity_domain("person"), vol.Required("notify"): cv.slug},
    "save_person": {
        **PERSON,
        vol.Optional("role"): vol.In(ROLES),
        vol.Optional("theme"): vol.In(THEMES),
        vol.Optional("notify"): vol.Any("", cv.slug),
        vol.Optional("parents"): [cv.entity_domain("person")],
        vol.Optional("away"): bool,
        vol.Optional("trusted"): bool,
        vol.Optional("may_ask"): bool,
        vol.Optional("allowance"): VALUE,
    },
    "remove_person": PERSON,
    "setup": {vol.Required("people"): vol.All([{**PERSON, vol.Required("role"): vol.In(ROLES), vol.Required("theme"): vol.In(THEMES)}], vol.Length(min=1))},
    "words": {vol.Required("language"): LANGUAGE, vol.Required("words"): {str: vol.All(str, vol.Length(max=500))}},
    "settings": {
        vol.Optional("money"): vol.All(str, vol.Strip, vol.Length(min=1, max=12)),
        vol.Optional("coins"): vol.All(str, vol.Strip, vol.Length(min=1, max=24)),
        vol.Optional("approve"): bool,
        vol.Optional("reminder"): TIME,
        vol.Optional("value"): VALUE,
        vol.Optional("unit"): vol.In(UNITS),
        vol.Optional("rate"): VALUE,  # money per coin, when going from one to the other
        vol.Optional("late"): vol.In(LATE),
        vol.Optional("warn"): vol.All(vol.Coerce(int), vol.Range(min=0, max=180)),
        vol.Optional("claim_max"): vol.All(vol.Coerce(int), vol.Range(min=0, max=99)),
        vol.Optional("open_max"): vol.All(vol.Coerce(int), vol.Range(min=0, max=99)),
        **{vol.Optional(name): bool for name in SWITCHES},
    },
}
OWN = ("complete", "claim", "release", "undo", "redeem", "goal", "theme", "ask_payout", "cancel_payout")
TABLET = ("complete", "claim", "release", "undo")
VALIDATE = {name: vol.Schema(schema) for name, schema in SCHEMAS.items()}


def role_of(manager: Manager, user: Any) -> dict[str, Any]:
    """Who the signed-in user is in this family."""
    person = manager.person_of(user.id)
    known = manager.book.people.get(person or "")
    return {
        "person": person,
        "role": known["role"] if known else None,
        # until a parent is chosen, an administrator sets things up
        "manage": manager.book.is_parent(person) or bool(user.is_admin and not (known and known["role"] != "parent")),
        "admin": bool(user.is_admin),
    }


def allow(manager: Manager, me: dict[str, Any], name: str, data: dict[str, Any]) -> None:
    if me["manage"]:
        return
    if name not in OWN:
        raise ChoreError("Only a parent can do that")
    task = manager.book.tasks.get(data.get("task", ""))
    person = data.get("person") or (task or {}).get("person")
    if name == "undo" and task and task["status"] != PENDING and manager.book.needs_approval(task):
        raise ChoreError("It's already approved. Ask a parent to undo it")
    if name in SWITCHED and not manager.book.settings[SWITCHED[name]]:
        raise ChoreError("A parent has turned that off")
    if name == "complete" and task and not manager.book.settings["early"] and manager.book.is_early(task):
        raise ChoreError("It's too early for that one")
    if me["role"] == ROLE_TABLET and name in TABLET:
        return
    if not me["person"] or me["role"] is None:
        raise ChoreError("You aren't part of the family here yet. Ask a parent to add you")
    if person and person != me["person"] or (task and task["person"] not in (None, me["person"])):
        raise ChoreError("You can only do that for yourself")


def run(manager: Manager, me: dict[str, Any], name: str, raw: dict[str, Any]) -> Any:
    """Check and carry out one action, then tell every screen."""
    if name not in SCHEMAS:
        raise ChoreError("Unknown action")
    try:
        data = VALIDATE[name](raw)
    except vol.Invalid as err:
        raise ChoreError("Check what you entered: {field}", field=".".join(str(p) for p in err.path) or str(err)) from err
    allow(manager, me, name, data)
    book, result = manager.book, None
    parent = me["person"] if book.is_parent(me["person"]) else None

    if name == "complete":
        person = data.get("person") or (me["person"] if me["role"] != ROLE_TABLET else None)
        # a parent ticking off a chore has already seen that it's done
        result = book.complete(data["task"], person, approved=me["manage"])["id"]
    elif name == "claim":
        if not me["manage"]:
            book.check_claims(data["person"])
        book.claim(data["task"], data["person"])
    elif name == "release":
        book.release(data["task"])
    elif name == "undo":
        book.undo(data["task"])
    elif name == "approve":
        book.approve(data["task"], parent)
    elif name == "reject":
        book.reject(data["task"])
    elif name == "redeem":
        book.redeem(data["person"], data["reward"])
    elif name == "goal":
        book.set_goal(data["person"], data["title"], data["amount"])
    elif name == "theme":
        if data["person"] not in book.people:
            raise ChoreError("Choose who this is for")
        book.set_person(data["person"], theme=data["theme"])
    elif name == "save_chore":
        result = book.save_chore(data)
    elif name == "delete_chore":
        book.delete_chore(data["id"])
    elif name == "adjust":
        book.adjust(data["person"], data["amount"], data["text"])
    elif name == "pay_out":
        book.pay_out(data["person"], data["amount"])
    elif name == "ask_payout":
        book.ask_payout(data["person"], data["amount"])
    elif name == "cancel_payout":
        book.cancel_payout(data["person"])
    elif name == "answer_payout":
        book.answer_payout(data["id"], data["paid"])
    elif name == "pay_statement":
        book.pay_statement(data["id"])
    elif name == "save_reward":
        book.save_reward(data)
    elif name == "delete_reward":
        book.delete_reward(data["id"])
    elif name == "give":
        book.give(data["id"])
    elif name == "test_notify":
        manager.test(data["person"], data["notify"])
    elif name == "save_person":
        book.set_person(data.pop("person"), **data)
        book.roll()
    elif name == "remove_person":
        book.remove_person(data["person"])
    elif name == "setup":
        if not any(p["role"] == "parent" for p in data["people"]):
            raise ChoreError("Choose at least one parent")
        for entry in sorted(data["people"], key=lambda p: p["role"] != "parent"):  # there is always a parent
            book.set_person(entry["person"], role=entry["role"], theme=entry["theme"])
    elif name == "words":
        for key, text in data["words"].items():
            if key not in manager.texts:
                raise ChoreError("Unknown text: {text}", text=key[:60])
            if text.strip() and not fits(key, text):
                raise ChoreError("Keep the words in braces as they are: {text}", text=" ".join(HOLE.findall(key)) or "-")
        book.set_words(data["language"], data["words"])
    elif name == "settings":
        book.set_settings(**data)
    manager.changed()
    return result
