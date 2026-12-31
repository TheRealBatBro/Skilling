"""The chore book: chores, tasks, bank accounts and month statements.

Plain Python without Home Assistant imports, so every rule can be tested on its own.
A chore is the rule ("empty the dishwasher, every day, 5 kr"). A task is one
occurrence of it that somebody can finish.
"""
from __future__ import annotations

from calendar import monthrange
from collections.abc import Callable
from datetime import date, datetime, timedelta
from typing import Any
from uuid import uuid4

from .texts import fill

MONEY = "money"
COINS = "coins"
UNITS = (MONEY, COINS)

ROLE_PARENT = "parent"
ROLE_MEMBER = "member"
ROLE_TABLET = "tablet"  # a shared screen: may tick off chores for anyone, nothing else
ROLES = (ROLE_PARENT, ROLE_MEMBER, ROLE_TABLET)

THEMES = (  # ten looks for each age
    "tots", "meadow", "space", "dinos", "farm", "candy", "choochoo", "monsters", "ducks", "penguins",
    "kids", "jungle", "arcade", "pirates", "slime", "robots", "ghosts", "snacks", "dragons", "ninjas",
    "teen", "sunset", "city", "lofi", "mixtape", "lavalamp", "capybara", "boba", "disco", "doodles",
    "adult", "nordic", "peaks", "coffee", "lake", "laundry", "housecat", "autumn", "lanterns", "coast",
    "clean", "sand", "blueprint", "sage", "fog", "rose", "lavender", "clay", "butter", "plum",
)
ASSIGN = ("open", "person", "rotate", "each")
REPEAT = ("once", "daily", "weekly", "monthly", "interval")

OPEN, PENDING, DONE, MISSED = "open", "pending", "done", "missed"

KEEP_TASK_DAYS = 120
KEEP_LEDGER_DAYS = 800
LOOK_BACK_DAYS = 370

# what a task takes over from its chore
COPIED = ("title", "note", "icon", "value", "approve", "time_from", "time_to")

DEFAULT_SETTINGS: dict[str, Any] = {
    "unit": MONEY,  # a family uses money or coins, never both
    "money": "kr",  # what they are called
    "coins": "coins",  # this one is shown in each reader's language; a name of their own is kept as it is
    "approval": True,  # parents approve what children finish; `trusted` leaves one child out
    "approve": True,  # what a new chore starts out with
    "reminder": "",  # "17:00", or empty for no reminder
    "value": 10.0,  # what a new chore starts out with
    "parent_bank": False,  # parents do chores too, but without being paid for them
    "ask_payout": True,  # children can ask for their money before the month ends; `may_ask` is each child's own
    # who can see what
    "bank_private": True,  # a bank is for its owner and the parents
    "bank_sensors": False,  # everyone with a login can read a sensor, so this is a choice of its own
    "family": True,  # children see how far the others are
    # what children can do themselves
    "looks": True,
    "claim": True,
    "claim_max": 0,  # 0 means as many as they like
    "open_max": 0,
    "undo": True,
    "early": True,
    "goals": True,
    "shop": True,
    # time
    "late": "full",
    "carry": True,  # an unfinished chore stays until the next one comes
    "warn": 15,  # minutes before a time slot ends; 0 for never
    # notifications
    "tell_new": True,
    "tell_start": True,
    "tell_waiting": True,
    "tell_answer": True,
    "tell_bonus": True,
    "tell_month": True,
    # fun
    "levels": True,
    "streaks": True,
    "ranking": True,
    "cheer": True,
    "motion": True,
}
LATE = {"full": 1.0, "half": 0.5, "none": 0.0}
BANK = ("balance", "goal", "allowance", "month_sum")


class ChoreError(Exception):
    """Something the person can fix. The text is shown to them, in their language."""

    def __init__(self, text: str, /, **values: Any) -> None:
        super().__init__(fill(text, values))
        self.text = text
        self.values = values


def new_id() -> str:
    return uuid4().hex[:12]


def _round(value: float) -> float:
    return round(float(value) + 0.0, 2)


def empty() -> dict[str, Any]:
    return {
        "form": 2,
        "settings": dict(DEFAULT_SETTINGS),
        "people": {},
        "chores": {},
        "tasks": {},
        "ledger": [],
        "rewards": {},
        "claims": [],
        "statements": [],
        "requests": [],  # who would like to be paid now, at most one each
        "month": None,
        "words": {},  # translations the family wrote: {"de": {"Approve": "Genehmigen"}}
        "words_rev": 0,
    }


def matches(chore: dict[str, Any], day: date) -> bool:
    """Whether a repeating chore falls on this day."""
    repeat = chore["repeat"]
    if repeat == "daily":
        return True
    if repeat == "weekly":
        return day.weekday() in chore["days"]
    if repeat == "monthly":
        return day.day == min(chore["month_day"], monthrange(day.year, day.month)[1])
    if repeat == "interval":
        return (day - date.fromisoformat(chore["start"])).days % chore["every"] == 0
    return False


class Book:
    def __init__(self, data: dict[str, Any] | None, now: Callable[[], datetime]) -> None:
        self.data = {**empty(), **(data or {})}
        old = self.data["settings"]
        self.data["settings"] = {k: old.get(k, v) for k, v in DEFAULT_SETTINGS.items()}
        if data and data.get("form", 1) < 2 and old.get("coins") == "HA Coins":
            self.settings["coins"] = "coins"  # what they were called up to 0.2.0b1
        if "coin_rate" in old:
            self._one_currency(old)
        for item in (*self.data["chores"].values(), *self.data["tasks"].values()):
            item.setdefault("time_from", "")
            item.setdefault("time_to", "")
        for person in self.data["people"].values():
            person.setdefault("trusted", False)
            person.setdefault("may_ask", True)
            person.setdefault("allowance", 0.0)
        # up to 0.3.1 a reward could be saved with an id made up by the caller
        self.data["rewards"] = {r["id"]: r for old, r in self.data["rewards"].items() for r in [r if old.isalnum() else {**r, "id": new_id()}]}
        self.now = now
        self.events: list[tuple[str, dict[str, Any]]] = []

    def _one_currency(self, old: dict[str, Any]) -> None:
        """Up to 0.2.0b0 everyone had money and coins side by side. Join them into one balance."""
        people, rate = self.data["people"].values(), float(old["coin_rate"]) or 1.0
        used = {i["unit"] for k in ("chores", "tasks") for i in self.data[k].values() if i["value"]}
        used |= {r["unit"] for r in self.data["ledger"]} | {u for p in people for u in UNITS if p[u]}
        unit = self.settings["unit"] = used.pop() if len(used) == 1 else old.get("unit", COINS)

        def same(amount: float, was: str) -> float:
            return _round(amount if was == unit else amount * rate if unit == MONEY else amount / rate)

        for person in people:
            person["balance"] = _round(sum(same(person.pop(u), u) for u in UNITS))
            person["allowance"] = same(person.get("allowance", 0.0), MONEY)
            if person.get("goal"):
                person["goal"]["amount"] = same(person["goal"]["amount"], person["goal"].pop("unit"))
        for item in (*self.data["chores"].values(), *self.data["tasks"].values()):
            was = item.pop("unit")
            for key in ("value", "full"):
                if key in item:
                    item[key] = same(item[key], was)
        # exchanging between the two is no longer an event
        self.data["ledger"] = [r for r in self.data["ledger"] if r["kind"] != "exchange"]
        for row in self.data["ledger"]:
            row["amount"] = same(row["amount"], row.pop("unit"))
        for item in (*self.data["rewards"].values(), *self.data["claims"]):
            item["cost"] = same(item["cost"], COINS)
        for statement in self.data["statements"]:
            statement["amount"] = _round(sum(same(statement.pop(u), u) for u in UNITS))

    def begin(self, answers: dict[str, Any]) -> None:
        """Take over what was answered in the setup guide."""
        self.set_settings(rate=answers.get("rate"), **answers["settings"])
        # parents first, so there is always one
        for person, value in sorted(answers["people"].items(), key=lambda i: i[1]["role"] != ROLE_PARENT):
            self.set_person(person, **value)
        self.roll()

    def _switch(self, unit: str, rate: float | None) -> None:
        """Go from money to coins or back. Everything keeps its worth; rate is money per coin."""
        if not rate or rate <= 0:
            if self.in_use():
                raise ChoreError("Write what one coin is worth, so everyone keeps what they have")
            rate = 1.0
        factor = rate if unit == MONEY else 1 / rate
        lists = ((self.people.values(), ("balance", "allowance")), (self.chores.values(), ("value",)), (self.tasks.values(), ("value", "full")),
                 (self.data["ledger"], ("amount",)), (self.data["rewards"].values(), ("cost",)), (self.data["claims"], ("cost",)),
                 (self.data["statements"], ("amount",)), ([p["goal"] for p in self.people.values() if p["goal"]], ("amount",)), ([self.settings], ("value",)))
        for items, keys in lists:
            for item in items:
                for key in keys:
                    if key in item:
                        item[key] = _round(item[key] * factor)
        self.settings["unit"] = unit
        for person in list(self.people):
            self.cancel_payout(person)  # coins aren't paid out

    def in_use(self) -> bool:
        """Whether anything has a worth yet."""
        return bool(self.chores or self.tasks or self.data["ledger"] or self.data["rewards"]
                    or any(p["balance"] or p["allowance"] or p["goal"] for p in self.people.values()))

    @property
    def currency(self) -> str:
        """What the money or the coins are called here."""
        return self.settings[self.settings["unit"]]

    def slots(self, clock: str) -> list[tuple[str, dict[str, Any]]]:
        """Tasks whose time slot opens now, or closes soon."""
        today, warn = self.today().isoformat(), int(self.settings["warn"])
        soon = (self.now() + timedelta(minutes=warn)).strftime("%H:%M")
        found = []
        for task in self.tasks.values():
            if task["status"] != OPEN or not task["person"] or (task["due"] or today) != today:
                continue
            if task["time_from"] == clock:
                found.append(("starts", task))
            elif warn and task["time_to"] == soon and soon > clock:
                found.append(("ends", task))
        return found

    def set_words(self, language: str, words: dict[str, str]) -> None:
        """Add or change translations. An empty text takes one away again."""
        mine = self.data["words"].setdefault(language, {})
        for key, text in words.items():
            if text.strip():
                mine[key] = text.strip()
            else:
                mine.pop(key, None)
        if not mine:
            del self.data["words"][language]
        self.data["words_rev"] += 1

    # ── small helpers ──────────────────────────────────────────────────
    @property
    def settings(self) -> dict[str, Any]:
        return self.data["settings"]

    @property
    def people(self) -> dict[str, dict[str, Any]]:
        return self.data["people"]

    @property
    def tasks(self) -> dict[str, dict[str, Any]]:
        return self.data["tasks"]

    @property
    def chores(self) -> dict[str, dict[str, Any]]:
        return self.data["chores"]

    def today(self) -> date:
        return self.now().date()

    def _emit(self, kind: str, **payload: Any) -> None:
        self.events.append((kind, payload))

    def take_events(self) -> list[tuple[str, dict[str, Any]]]:
        events, self.events = self.events, []
        return events

    def is_parent(self, person: str | None) -> bool:
        return self.people.get(person or "", {}).get("role") == ROLE_PARENT

    def earners(self) -> list[str]:
        return [p for p, v in self.people.items() if v["role"] != ROLE_TABLET]

    def has_bank(self, person: str | None) -> bool:
        """Shared screens never have a bank, and parents only when the family wants it."""
        role = self.people.get(person or "", {}).get("role")
        return role == ROLE_MEMBER or (role == ROLE_PARENT and self.settings["parent_bank"])

    def _account(self, person: str | None) -> dict[str, Any]:
        found = self._person(person)
        if not self.has_bank(person):
            raise ChoreError("Parents have no bank here. It can be turned on under Settings")
        return found

    def parents_of(self, person: str) -> list[str]:
        """The parents who approve for, and pay, this person."""
        every = [p for p, v in self.people.items() if v["role"] == ROLE_PARENT]
        chosen = [p for p in self.people.get(person, {}).get("parents", []) if p in every]
        return chosen or every

    def _person(self, person: str | None) -> dict[str, Any]:
        found = self.people.get(person or "")
        if not found or found["role"] == ROLE_TABLET:
            raise ChoreError("Choose who this is for")
        return found

    def _task(self, task_id: str) -> dict[str, Any]:
        if task_id not in self.tasks:
            raise ChoreError("That chore is no longer on the list")
        return self.tasks[task_id]

    # ── people and settings ────────────────────────────────────────────
    def set_person(self, person: str, **changes: Any) -> None:
        old = self.people.get(person)
        value = {
            "role": ROLE_MEMBER,
            "theme": "adult",
            "notify": "",
            "parents": [],
            "away": False,
            "trusted": False,  # their chores count without anyone approving
            "may_ask": True,  # may ask to be paid before the month ends
            "allowance": 0.0,  # fixed pocket money each month
            "goal": None,
            "lang": "",  # the language this person last used Home Assistant in
            "balance": 0.0,
            "done": 0,
            **(old or {}),
            **changes,
        }
        if value["role"] not in ROLES or value["theme"] not in THEMES:
            raise ChoreError("Unknown role or theme")
        if old and old["role"] == ROLE_PARENT and value["role"] != ROLE_PARENT:
            self._keep_a_parent(person)
        self.people[person] = value
        if not self.has_bank(person):
            self.cancel_payout(person)

    def remove_person(self, person: str) -> None:
        if person not in self.people:
            return
        if self.is_parent(person):
            self._keep_a_parent(person)
        self.cancel_payout(person)
        del self.people[person]
        for task in list(self.tasks.values()):
            if task["person"] == person and task["status"] in (OPEN, PENDING):
                if task["open"] and task["status"] == OPEN:
                    task["person"] = None
                else:
                    del self.tasks[task["id"]]
        for chore in self.chores.values():
            chore["people"] = [p for p in chore["people"] if p != person]
            if not chore["people"] and chore["assign"] != "open":
                chore["assign"] = "open"

    def _keep_a_parent(self, leaving: str) -> None:
        if not [p for p, v in self.people.items() if v["role"] == ROLE_PARENT and p != leaving]:
            raise ChoreError("Someone has to be the parent. Make another person a parent first")

    def set_settings(self, rate: float | None = None, **changes: Any) -> None:
        if changes.get("unit", self.settings["unit"]) != self.settings["unit"]:
            self._switch(changes["unit"], rate)
        self.data["settings"].update({k: v for k, v in changes.items() if k in DEFAULT_SETTINGS})

    # ── chores ─────────────────────────────────────────────────────────
    def save_chore(self, value: dict[str, Any]) -> str:
        today = self.today()
        old = self.chores.get(value.get("id") or "")
        chore = {
            "id": old["id"] if old else new_id(),
            "title": "",
            "note": "",
            "icon": "mdi:broom",
            "value": 0.0,
            "assign": "open",
            "people": [],
            "repeat": "once",
            "days": [],
            "month_day": 1,
            "every": 2,
            "due": None,
            "time_from": "",  # the time slot, "17:00" to "19:00"; empty means any time
            "time_to": "",
            "approve": self.data["settings"]["approve"],
            "start": today.isoformat(),
            "last": None,
            "turn": 0,
            "active": True,
            **(old or {}),
            **{k: v for k, v in value.items() if k not in ("id", "last", "turn", "start", "active")},
        }
        chore["title"] = chore["title"].strip()
        chore["value"] = _round(chore["value"])
        chore["days"] = sorted(set(chore["days"]))
        chore["people"] = [p for p in dict.fromkeys(chore["people"]) if p in self.earners()]
        if not chore["title"]:
            raise ChoreError("Give the chore a name")
        if chore["value"] < 0:
            raise ChoreError("The value can't be negative")
        if chore["assign"] not in ASSIGN or chore["repeat"] not in REPEAT:
            raise ChoreError("Unknown choice")
        if chore["assign"] != "open" and not chore["people"]:
            raise ChoreError("Choose who should do it, or leave it open for anyone")
        if chore["assign"] == "person":
            chore["people"] = chore["people"][:1]
        if chore["repeat"] == "weekly" and not chore["days"]:
            raise ChoreError("Choose at least one day of the week")
        if chore["repeat"] == "interval" and chore["every"] < 1:
            raise ChoreError("Repeat at least every 1 day")

        if chore["time_from"] and chore["time_to"] and chore["time_to"] <= chore["time_from"]:
            raise ChoreError("The time slot has to end after it starts")

        plan = ("assign", "people", "repeat", "days", "month_day", "every", "due")
        moved = old and any(old[k] != chore[k] for k in plan)
        self.chores[chore["id"]] = chore
        if old and not moved:
            for task in self.tasks.values():
                if task["chore"] == chore["id"] and task["status"] == OPEN:
                    task.update({k: chore[k] for k in COPIED})
            return chore["id"]
        if moved:
            # a new plan starts today; what was already finished stays finished
            mine = [t for t in self.tasks.values() if t["chore"] == chore["id"]]
            for task in mine:
                if task["status"] == OPEN:
                    del self.tasks[task["id"]]
            kept = [t["date"] for t in mine if t["status"] in (PENDING, DONE)]
            chore.update(start=today.isoformat(), last=max(kept) if kept else None, active=True)
        self._generate(chore, today, fresh=True)
        return chore["id"]

    def delete_chore(self, chore_id: str) -> None:
        if self.chores.pop(chore_id, None) is None:
            raise ChoreError("That chore is already gone")
        for task in list(self.tasks.values()):
            if task["chore"] == chore_id and task["status"] == OPEN:
                del self.tasks[task["id"]]

    def _latest(self, chore: dict[str, Any], today: date) -> date | None:
        """The newest occurrence that hasn't been put on the list yet."""
        first = date.fromisoformat(chore["start"])
        if chore["last"]:
            first = max(first, date.fromisoformat(chore["last"]) + timedelta(days=1))
        first = max(first, today - timedelta(days=LOOK_BACK_DAYS))
        day = today
        while day >= first:
            if matches(chore, day):
                return day
            day -= timedelta(days=1)
        return None

    def _generate(self, chore: dict[str, Any], today: date, fresh: bool = False) -> None:
        if not chore["active"]:
            return
        if chore["repeat"] == "once":
            if chore["last"]:
                return
            day, due = today, chore["due"]
        else:
            found = self._latest(chore, today)
            if found is None:
                return
            day, due = found, found.isoformat()

        here = [p for p in chore["people"] if p in self.people and not self.people[p]["away"]]
        who: list[str | None]
        if chore["assign"] == "open":
            who = [None]
        elif chore["assign"] == "rotate":
            order = chore["people"]
            who = []
            for step in range(len(order)):
                candidate = order[(chore["turn"] + step) % len(order)]
                if candidate in here:
                    who = [candidate]
                    chore["turn"] = (chore["turn"] + step + 1) % len(order)
                    break
        else:
            who = list(here)

        chore["last"] = day.isoformat()
        for task in self.tasks.values():
            if task["chore"] == chore["id"] and task["status"] == OPEN:
                task["status"] = MISSED
        for person in who:
            task_id = new_id()
            self.tasks[task_id] = {
                "id": task_id,
                "chore": chore["id"],
                "date": day.isoformat(),
                "due": due,
                "open": person is None,
                "for": chore["people"] if person is None else [],
                "person": person,
                "status": OPEN,
                "done_at": None,
                "by": None,
                **{k: chore[k] for k in COPIED},
            }
            if fresh and person:
                self._emit("assigned", person=person, task=dict(self.tasks[task_id]))

    # ── finishing chores ───────────────────────────────────────────────
    def is_late(self, task: dict[str, Any]) -> bool:
        today = self.today().isoformat()
        due = task["due"] or today
        return due < today or bool(due == today and task["time_to"] and self.now().strftime("%H:%M") >= task["time_to"])

    def is_early(self, task: dict[str, Any]) -> bool:
        today = self.today().isoformat()
        due = task["due"] or today
        return due > today or bool(due == today and task["time_from"] and self.now().strftime("%H:%M") < task["time_from"])

    def _check_limit(self, person: str) -> None:
        """How many open chores one person can finish in a day."""
        most, today = int(self.settings["open_max"]), self.today().isoformat()
        if most and sum(t["open"] and t["person"] == person and (t["done_at"] or "")[:10] == today for t in self.tasks.values()) >= most:
            raise ChoreError("No more open chores today. {n} a day is the most", n=most)

    def check_claims(self, person: str) -> None:
        """How many open chores one person can save for later."""
        most = int(self.settings["claim_max"])
        if most and sum(t["open"] and t["person"] == person and t["status"] == OPEN for t in self.tasks.values()) >= most:
            raise ChoreError("Finish one you already saved first. {n} at a time is the most", n=most)

    def claim(self, task_id: str, person: str) -> None:
        task = self._task(task_id)
        self._person(person)
        if task["status"] != OPEN or not task["open"]:
            raise ChoreError("That chore isn't up for grabs")
        if task["person"] and task["person"] != person:
            raise ChoreError("Someone else already took that one")
        self._may_take(task, person)
        task["person"] = person

    def release(self, task_id: str) -> None:
        task = self._task(task_id)
        if task["status"] == OPEN and task["open"]:
            task["person"] = None

    @staticmethod
    def _may_take(task: dict[str, Any], person: str) -> None:
        if task["for"] and person not in task["for"]:
            raise ChoreError("That chore is meant for someone else")

    def complete(self, task_id: str, person: str | None, approved: bool = False) -> dict[str, Any]:
        """Finish a task. An open one becomes the finisher's, and so does its value."""
        task = self._task(task_id)
        if task["status"] != OPEN:
            raise ChoreError("That chore is already done")
        if task["person"]:
            person = task["person"]
        self._person(person)
        if task["open"]:
            self._may_take(task, person)
        if not approved:
            if task["open"]:
                self._check_limit(person)
            if self.settings["late"] != "full" and self.is_late(task):
                task["full"] = task["value"]  # to give it back if it's undone
                task["value"] = _round(task["value"] * LATE[self.settings["late"]])
        task.update(person=person, done_at=self.now().isoformat(), status=PENDING)
        if approved or not self.needs_approval(task):
            self._settle(task, None)
        else:
            self._emit("pending", person=person, task=dict(task))
        return task

    def needs_approval(self, task: dict[str, Any]) -> bool:
        """Whether a parent has to say yes: for the family, for this chore and for this person."""
        return self.settings["approval"] and task["approve"] and not self.people.get(task["person"] or "", {}).get("trusted")

    def approve(self, task_id: str, parent: str | None) -> None:
        task = self._task(task_id)
        if task["status"] != PENDING:
            raise ChoreError("That chore isn't waiting for approval")
        self._settle(task, parent)
        self._emit("approved", person=task["person"], task=dict(task))

    def _settle(self, task: dict[str, Any], parent: str | None) -> None:
        task.update(status=DONE, by=parent)
        self.people[task["person"]]["done"] += 1
        self._post(task["person"], task["value"] if self.has_bank(task["person"]) else 0.0, "chore", task["title"], task=task["id"], icon=task["icon"])
        self._emit("completed", person=task["person"], task=dict(task))

    def undo(self, task_id: str) -> None:
        """Put a finished task back on the list and take its value back out of the bank."""
        task = self._task(task_id)
        if task["status"] == DONE:
            person = self.people.get(task["person"])
            if person:
                person["done"] = max(0, person["done"] - 1)
                # what it paid back then, which for a parent may have been nothing
                paid = [r["amount"] for r in self.data["ledger"] if r.get("task") == task["id"] and r["person"] == task["person"]]
                self._post(task["person"], -sum(paid) if paid else -task["value"], "undo", task["title"], task=task["id"], icon=task["icon"])
        elif task["status"] != PENDING:
            raise ChoreError("Only a finished chore can be undone")
        if "full" in task:
            task["value"] = task.pop("full")
        newer = any(
            t["chore"] == task["chore"] and t["date"] > task["date"] and (t["open"] or t["person"] == task["person"] or not self._is_each(task))
            for t in self.tasks.values()
        )
        task.update(status=MISSED if newer else OPEN, done_at=None, by=None)
        if task["open"]:
            task["person"] = None

    def _is_each(self, task: dict[str, Any]) -> bool:
        return self.chores.get(task["chore"], {}).get("assign") == "each"

    def reject(self, task_id: str) -> None:
        task = self._task(task_id)
        if task["status"] != PENDING:
            raise ChoreError("That chore isn't waiting for approval")
        person = task["person"]
        self.undo(task_id)
        if task["status"] == OPEN:
            task["person"] = person  # they get the first go at fixing it
        self._emit("rejected", person=person, task=dict(task))

    # ── bank ───────────────────────────────────────────────────────────
    def _post(self, person: str, amount: float, kind: str, text: str, **more: Any) -> None:
        amount = _round(amount)
        account = self.people[person]
        account["balance"] = _round(account["balance"] + amount)
        if request := self._request(person):  # nobody can be paid more than they have
            request["amount"] = min(request["amount"], max(0.0, account["balance"]))
            if not request["amount"]:
                self.cancel_payout(person)
        now = self.now()
        if amount or kind in ("chore", "undo"):
            self.data["ledger"].append(
                {"id": new_id(), "at": now.isoformat(), "month": now.strftime("%Y-%m"), "person": person,
                 "amount": amount, "kind": kind, "text": text, **more}
            )

    def adjust(self, person: str, amount: float, text: str) -> None:
        self._account(person)
        if not amount:
            raise ChoreError("Enter an amount")
        self._post(person, amount, "bonus" if amount > 0 else "deduct", text.strip())
        self._emit("adjusted", person=person, amount=_round(amount), text=text.strip())

    def _request(self, person: str) -> dict[str, Any] | None:
        return next((r for r in self.data["requests"] if r["person"] == person), None)

    def _drop_request(self, person: str) -> None:
        self.data["requests"] = [r for r in self.data["requests"] if r["person"] != person]

    def ask_payout(self, person: str, amount: float) -> None:
        """A child would like some of their money now. Asking again changes the amount."""
        account, amount = self._account(person), _round(amount)
        if not (self.settings["ask_payout"] and account["may_ask"]):
            raise ChoreError("A parent has turned that off")
        if self.settings["unit"] != MONEY:
            raise ChoreError("Coins aren't paid out. They can be spent in the reward shop")
        if amount <= 0 or amount > account["balance"]:
            raise ChoreError("There isn't that much money in the bank")
        self._drop_request(person)
        self.data["requests"].append({"id": new_id(), "person": person, "amount": amount, "at": self.now().isoformat()})
        self._emit("payout_asked", person=person, amount=amount)

    def cancel_payout(self, person: str) -> None:
        if self._request(person):
            self._drop_request(person)
            self._emit("payout_cancelled", person=person)

    def answer_payout(self, request_id: str, paid: bool) -> None:
        request = next((r for r in self.data["requests"] if r["id"] == request_id), None)
        if not request:
            raise ChoreError("That has already been answered")
        if paid:
            self.pay_out(request["person"], request["amount"])
        else:
            self._drop_request(request["person"])
            self._emit("payout_declined", person=request["person"], amount=request["amount"])

    def pay_out(self, person: str, amount: float) -> None:
        """Hand over money now, outside the month statement."""
        account = self._account(person)
        amount = _round(amount)
        if amount <= 0 or amount > account["balance"]:
            raise ChoreError("There isn't that much money in the bank")
        asked = self._request(person) is not None
        self._drop_request(person)  # being paid is the answer
        self._post(person, -amount, "payout", "")
        self._emit("paid", person=person, amount=amount, asked=asked)

    def set_goal(self, person: str, title: str, amount: float) -> None:
        account = self._account(person)
        if not title.strip() or amount <= 0:
            account["goal"] = None
        else:
            account["goal"] = {"title": title.strip(), "amount": _round(amount)}

    # ── rewards ────────────────────────────────────────────────────────
    def save_reward(self, value: dict[str, Any]) -> None:
        title = value.get("title", "").strip()
        cost = _round(value.get("cost") or 0)
        if not title or cost <= 0:
            raise ChoreError("Give the reward a name and a price")
        old = self.data["rewards"].get(value.get("id") or "")
        reward_id = old["id"] if old else new_id()  # an id is ours to give, never the caller's
        self.data["rewards"][reward_id] = {"id": reward_id, "title": title, "cost": cost, "icon": value.get("icon") or "mdi:gift"}

    def delete_reward(self, reward_id: str) -> None:
        self.data["rewards"].pop(reward_id, None)

    def redeem(self, person: str, reward_id: str) -> None:
        account = self._account(person)
        reward = self.data["rewards"].get(reward_id)
        if not reward:
            raise ChoreError("That reward is no longer in the shop")
        if account["balance"] < reward["cost"]:
            raise ChoreError("You need {missing} more", missing=f"{_round(reward['cost'] - account['balance']):g}")
        self._post(person, -reward["cost"], "reward", reward["title"], icon=reward["icon"])
        claim = {"id": new_id(), "person": person, "title": reward["title"], "icon": reward["icon"],
                 "cost": reward["cost"], "at": self.now().isoformat(), "given": None}
        self.data["claims"].append(claim)
        self._emit("redeemed", person=person, claim=dict(claim))

    def give(self, claim_id: str) -> None:
        for claim in self.data["claims"]:
            if claim["id"] == claim_id:
                claim["given"] = self.now().isoformat()

    # ── the turn of a day and a month ──────────────────────────────────
    def roll(self) -> None:
        """Bring the book up to today. Safe to call at any time, any number of times."""
        today = self.today()
        for chore in self.chores.values():
            self._generate(chore, today)
        if not self.settings["carry"]:
            for task in self.tasks.values():
                if task["status"] == OPEN and task["due"] and task["due"] < today.isoformat() and self.chores.get(task["chore"], {}).get("repeat") != "once":
                    task["status"] = MISSED
        month = today.strftime("%Y-%m")
        if self.data["month"] and self.data["month"] < month:
            self._close_month(self.data["month"])
        self.data["month"] = month
        self._prune(today)

    def _close_month(self, month: str) -> None:
        made = []
        for person in filter(self.has_bank, self.earners()):
            if self.people[person]["allowance"]:
                self._post(person, self.people[person]["allowance"], "allowance", "", month=month)
            rows = [r for r in self.data["ledger"] if r["person"] == person and r["month"] == month]
            # money is what there is to hand over; coins are what was earned, and stay in the bank
            leave = ("statement",) if self.settings["unit"] == MONEY else ("statement", "reward", "payout")
            amount = _round(sum(r["amount"] for r in rows if r["kind"] not in leave))
            count = sum(r["kind"] == "chore" for r in rows) - sum(r["kind"] == "undo" for r in rows)
            if not rows or (not amount and count <= 0):
                continue
            statement = {"id": f"{month}_{person}", "month": month, "person": person, "amount": max(0.0, amount),
                         "chores": max(0, count), "paid": None}
            self.data["statements"].append(statement)
            made.append(statement)
            if statement["amount"] and self.settings["unit"] == MONEY:
                self.cancel_payout(person)  # the month is ready to pay, so there's nothing left to ask for
        if made:
            self._emit("statement", month=month, statements=[dict(s) for s in made])

    def pay_statement(self, statement_id: str) -> None:
        for statement in self.data["statements"]:
            if statement["id"] != statement_id:
                continue
            if statement["paid"]:
                raise ChoreError("That month is already paid")
            person = statement["person"]
            if person in self.people:
                self._account(person)
            if person in self.people and self.settings["unit"] == MONEY:
                amount = min(statement["amount"], max(0.0, self.people[person]["balance"]))
                self._post(person, -amount, "statement", statement["month"])
                self._emit("paid", person=person, amount=amount, month=statement["month"])
            statement["paid"] = self.now().isoformat()
            return
        raise ChoreError("That month isn't in the book")

    def _prune(self, today: date) -> None:
        old = (today - timedelta(days=KEEP_TASK_DAYS)).isoformat()
        for task in list(self.tasks.values()):
            if task["status"] in (DONE, MISSED) and task["date"] < old:
                del self.tasks[task["id"]]
        chore_ids = {t["chore"] for t in self.tasks.values() if t["status"] in (OPEN, PENDING)}
        week = (today - timedelta(days=7)).isoformat()
        for chore in list(self.chores.values()):
            # a finished one-off leaves the list of chores after a week
            if chore["repeat"] == "once" and chore["last"] and chore["last"] < week and chore["id"] not in chore_ids:
                del self.chores[chore["id"]]
        cut = (today - timedelta(days=KEEP_LEDGER_DAYS)).isoformat()
        self.data["ledger"] = [r for r in self.data["ledger"] if r["at"] >= cut]

    # ── figures ────────────────────────────────────────────────────────
    def streak(self, person: str) -> int:
        """Days in a row with every chore done. Days without chores neither add nor break."""
        days: dict[str, bool] = {}
        today = self.today().isoformat()
        for task in self.tasks.values():
            if task["person"] != person:
                continue
            if task["status"] in (PENDING, DONE):
                days.setdefault(task["date"], True)
            elif not task["open"] and (task["status"] == MISSED or (task["due"] or "9") < today):
                days[task["date"]] = False
        count = 0
        for day in sorted(days, reverse=True):
            if not days[day]:
                break
            count += 1
        return count

    def figures(self, person: str) -> dict[str, Any]:
        month = self.today().strftime("%Y-%m")
        rows = [r for r in self.data["ledger"] if r["person"] == person and r["month"] == month and r["kind"] not in ("statement", "payout", "reward")]
        mine = [t for t in self.tasks.values() if t["person"] == person]
        today = self.today().isoformat()
        return {
            "month_sum": _round(sum(r["amount"] for r in rows)),
            "month_chores": max(0, sum(r["kind"] == "chore" for r in rows) - sum(r["kind"] == "undo" for r in rows)),
            "left": sum(t["status"] == OPEN and (t["due"] or today) <= today for t in mine),
            "done_today": sum(t["status"] in (PENDING, DONE) and (t["done_at"] or "")[:10] == today for t in mine),
            "waiting": sum(t["status"] == PENDING for t in mine),
            "streak": self.streak(person),
        }

    def view(self, me: dict[str, Any]) -> dict[str, Any]:
        """What this reader may see. Decided here, so a hidden bank never leaves Home Assistant."""
        data = self.snapshot()
        if me["manage"]:
            return data
        own, settings = me["person"], self.settings
        locked = lambda p: settings["bank_private"] and p != own  # noqa: E731
        hidden = lambda p: not settings["family"] and me["role"] != ROLE_TABLET and p not in (None, own)  # noqa: E731
        people = {}
        for person, value in data["people"].items():
            value = {k: v for k, v in value.items() if k not in ("notify", "lang")}
            if locked(person):
                value = {**{k: v for k, v in value.items() if k not in BANK}, "locked": True}
            if hidden(person):
                value = {k: value[k] for k in ("role", "theme", "bank")} | {
                    "locked": True, "hidden": True, "away": False, "trusted": False, "parents": [],
                    "done": 0, "left": 0, "done_today": 0, "waiting": 0, "streak": 0, "month_chores": 0}
            people[person] = value
        # what a finished chore paid is part of the bank
        tasks = [
            {k: v for k, v in {**t, "value": 0}.items() if k != "full"} if t["status"] != OPEN and locked(t["person"]) else t
            for t in data["tasks"] if not hidden(t["person"])
        ]
        return {
            **data, "people": people, "tasks": tasks, "chores": [],
            **{k: [x for x in data[k] if not locked(x["person"]) and not hidden(x["person"])] for k in ("ledger", "claims", "statements", "requests")},
        }

    def snapshot(self) -> dict[str, Any]:
        """Everything the screens need."""
        recent = (self.today() - timedelta(days=45)).isoformat()
        bank = {p: self.has_bank(p) for p in self.people}
        rows = lambda name: [r for r in self.data[name] if bank.get(r["person"], True)]  # noqa: E731
        return {
            "today": self.today().isoformat(),
            "settings": self.data["settings"],
            "words_rev": self.data["words_rev"],
            "languages": {lang: len(words) for lang, words in self.data["words"].items()},
            "people": {p: {**v, **self.figures(p), **({} if self.settings["streaks"] else {"streak": 0}), "bank": bank[p],
                           **({} if bank[p] else {"balance": 0.0, "month_sum": 0.0, "goal": None})} for p, v in self.people.items()},
            "chores": [c for c in self.chores.values() if c["repeat"] != "once" or any(t["chore"] == c["id"] and t["status"] == OPEN for t in self.tasks.values())],
            "tasks": [t for t in self.tasks.values() if t["status"] in (OPEN, PENDING) or (t["status"] == DONE and t["date"] >= recent)],
            "ledger": rows("ledger")[-400:],
            "rewards": list(self.data["rewards"].values()),
            "claims": rows("claims")[-60:],
            "statements": rows("statements")[-120:],
            "requests": rows("requests"),
        }
