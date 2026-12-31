"""The rules of the chore book, without Home Assistant."""
from datetime import datetime, timedelta, timezone

import pytest

from custom_components.skilling.book import Book, ChoreError

ANNA, PETER, EMMA, OSCAR, WALL = (f"person.{n}" for n in ("anna", "peter", "emma", "oscar", "wall"))


class Clock:
    def __init__(self, *when):
        self.t = datetime(*when, tzinfo=timezone.utc)

    def __call__(self):
        return self.t

    def days(self, n):
        self.t += timedelta(days=n)


@pytest.fixture
def clock():
    return Clock(2026, 12, 7, 15)  # a Monday


@pytest.fixture
def book(clock):
    b = Book(None, clock)
    b.set_person(ANNA, role="parent")
    b.set_person(PETER, role="parent")
    b.set_person(EMMA, theme="kids")
    b.set_person(OSCAR, theme="teen")
    b.set_person(WALL, role="tablet")
    b.roll()
    return b


def add(book, **v):
    return book.save_chore({"title": "Dishes", "value": 10, **v})


def todo(book, status="open"):
    return [t for t in book.tasks.values() if t["status"] == status]


def test_open_chore_becomes_the_finishers(book):
    add(book)
    task = todo(book)[0]
    assert task["person"] is None
    book.complete(task["id"], EMMA)
    assert task["person"] == EMMA and book.people[EMMA]["balance"] == 0
    book.approve(task["id"], ANNA)
    assert book.people[EMMA]["balance"] == 10 and task["by"] == ANNA
    with pytest.raises(ChoreError):
        book.approve(task["id"], PETER)
    with pytest.raises(ChoreError):
        book.complete(task["id"], OSCAR)
    assert book.people[EMMA]["balance"] == 10


def test_without_approval_the_value_is_paid_at_once(book):
    add(book, approve=False, value=3)
    book.complete(todo(book)[0]["id"], OSCAR)
    assert book.people[OSCAR]["balance"] == 3


def test_assigned_chore_pays_its_owner_whoever_ticks_it(book):
    add(book, assign="person", people=[EMMA])
    book.complete(todo(book)[0]["id"], OSCAR, approved=True)
    assert book.people[EMMA]["balance"] == 10 and book.people[OSCAR]["balance"] == 0


def test_open_chore_for_some_only_and_claiming(book):
    add(book, people=[EMMA])
    task = todo(book)[0]
    with pytest.raises(ChoreError):
        book.claim(task["id"], OSCAR)
    with pytest.raises(ChoreError):
        book.complete(task["id"], OSCAR)
    book.claim(task["id"], EMMA)
    assert task["person"] == EMMA
    book.release(task["id"])
    assert task["person"] is None
    with pytest.raises(ChoreError):
        book.complete(task["id"], WALL)


def test_undo_and_reject_take_the_value_back(book):
    add(book)
    task = todo(book)[0]
    book.complete(task["id"], EMMA, approved=True)
    book.undo(task["id"])
    assert book.people[EMMA]["balance"] == 0 and book.people[EMMA]["done"] == 0
    assert task["status"] == "open" and task["person"] is None
    assert book.figures(EMMA)["month_sum"] == 0 and book.figures(EMMA)["month_chores"] == 0
    book.complete(task["id"], EMMA)
    book.reject(task["id"])
    assert task["status"] == "open" and task["person"] == EMMA
    with pytest.raises(ChoreError):
        book.undo(task["id"])


def test_daily_replaces_yesterdays(book, clock):
    add(book, repeat="daily", assign="person", people=[EMMA])
    book.roll(); book.roll()
    assert len(todo(book)) == 1
    clock.days(1); book.roll()
    assert len(todo(book)) == 1 and len(todo(book, "missed")) == 1
    assert todo(book)[0]["date"] == "2026-12-08"
    old = todo(book, "missed")[0]
    with pytest.raises(ChoreError):
        book.complete(old["id"], EMMA)


def test_weekly_waits_until_next_time_and_catches_up_after_downtime(book, clock):
    add(book, repeat="weekly", days=[2])
    assert not todo(book)
    clock.days(4); book.roll()  # Home Assistant was off on Wednesday
    assert [t["due"] for t in todo(book)] == ["2026-12-09"]
    clock.days(4); book.roll()
    assert [t["due"] for t in todo(book)] == ["2026-12-09"]
    clock.days(1); book.roll()
    assert [t["due"] for t in todo(book)] == ["2026-12-16"]


def test_monthly_on_the_31st_and_every_n_days(book, clock):
    add(book, title="Filter", repeat="monthly", month_day=31)
    add(book, title="Plants", repeat="interval", every=3)
    assert [t["title"] for t in todo(book)] == ["Plants"]
    seen = set()
    for _ in range(85):
        clock.days(1); book.roll()
        seen |= {(t["title"], t["date"]) for t in book.tasks.values()}
    assert {d for t, d in seen if t == "Filter"} == {"2026-12-31", "2027-01-31", "2027-02-28"}
    plants = sorted(d for t, d in seen if t == "Plants")
    assert plants[:3] == ["2026-12-07", "2026-12-10", "2026-12-13"]


def test_rotation_skips_people_who_are_away(book, clock):
    add(book, repeat="daily", assign="rotate", people=[EMMA, OSCAR, PETER])
    who = [todo(book)[0]["person"]]
    for n in range(4):
        if n == 2:
            book.set_person(PETER, away=True)
        clock.days(1); book.roll()
        who.append(todo(book)[0]["person"])
    assert who == [EMMA, OSCAR, PETER, EMMA, OSCAR]


def test_everyone_gets_their_own(book, clock):
    add(book, title="Make bed", repeat="daily", assign="each", people=[EMMA, OSCAR])
    assert {t["person"] for t in todo(book)} == {EMMA, OSCAR}
    mine = next(t for t in todo(book) if t["person"] == EMMA)
    book.complete(mine["id"], None, approved=True)
    clock.days(1); book.roll()
    book.undo(mine["id"])
    assert mine["status"] == "missed" and len(todo(book)) == 2


def test_month_statement_and_payment(book, clock):
    add(book, value=12.5)
    book.complete(todo(book)[0]["id"], EMMA, approved=True)
    book.adjust(EMMA, 5, "")
    book.adjust(EMMA, 40, "Good report")
    book.pay_out(EMMA, 20)
    book.take_events()
    clock.days(30); book.roll(); book.roll()
    (s,) = book.data["statements"]
    assert (s["month"], s["amount"], s["chores"]) == ("2026-12", 37.5, 1)
    assert [k for k, _ in book.take_events()] == ["statement"]
    book.adjust(EMMA, 7, "January")
    book.pay_statement(s["id"])
    assert book.people[EMMA]["balance"] == 7
    with pytest.raises(ChoreError):
        book.pay_statement(s["id"])
    clock.days(31); book.roll()
    assert book.data["statements"][-1]["amount"] == 7  # paying December isn't part of January


def test_money_adds_up_without_float_dust(book):
    for _ in range(3):
        book.adjust(EMMA, 0.1, "")
    assert book.people[EMMA]["balance"] == 0.3


def test_rewards_and_goal(book):
    book.save_reward({"title": "Movie night", "cost": 20})
    reward = next(iter(book.data["rewards"]))
    with pytest.raises(ChoreError, match="20 more"):
        book.redeem(EMMA, reward)
    book.save_reward({"id": reward, "title": "Movie night", "cost": 20})  # changes the one there is
    book.save_reward({"id": '"><img src=x onerror=alert(1)>', "title": "Ice cream", "cost": 5})  # never an id from outside
    assert len(book.data["rewards"]) == 2 and all(k.isalnum() and k == r["id"] for k, r in book.data["rewards"].items())
    book.adjust(EMMA, 30, "")
    book.redeem(EMMA, reward)
    assert book.people[EMMA]["balance"] == 10 and not book.data["claims"][0]["given"]
    book.set_goal(EMMA, "Skateboard", 400)
    assert book.people[EMMA]["goal"]["amount"] == 400
    book.set_goal(EMMA, "", 0)
    assert book.people[EMMA]["goal"] is None


def test_streak(book, clock):
    add(book, repeat="daily", assign="person", people=[EMMA], approve=False)
    for _ in range(3):
        book.complete(todo(book)[0]["id"], None)
        clock.days(1); book.roll()
    assert book.streak(EMMA) == 3  # today isn't over yet
    clock.days(1); book.roll()
    assert book.streak(EMMA) == 0


def test_editing_keeps_or_replans_tasks(book, clock):
    cid = add(book, repeat="daily", assign="person", people=[EMMA])
    task = todo(book)[0]
    book.save_chore({**book.chores[cid], "title": "Plates", "value": 15})
    assert todo(book) == [task] and task["title"] == "Plates" and task["value"] == 15
    book.complete(task["id"], None, approved=True)
    book.save_chore({**book.chores[cid], "people": [OSCAR]})
    assert not todo(book)  # already done today
    clock.days(1); book.roll()
    assert todo(book)[0]["person"] == OSCAR
    book.delete_chore(cid)
    assert not todo(book) and book.people[EMMA]["balance"] == 15


def test_a_parent_must_stay_and_leaving_cleans_up(book):
    add(book, assign="person", people=[EMMA])
    book.complete(todo(book)[0]["id"], None)
    book.remove_person(EMMA)
    assert not todo(book, "pending") and next(iter(book.chores.values()))["assign"] == "open"
    book.remove_person(ANNA)
    with pytest.raises(ChoreError):
        book.remove_person(PETER)
    with pytest.raises(ChoreError):
        book.set_person(PETER, role="member")


def test_parents_chosen_per_child(book):
    assert book.parents_of(EMMA) == [ANNA, PETER]
    book.set_person(EMMA, parents=[ANNA])
    assert book.parents_of(EMMA) == [ANNA]


@pytest.mark.parametrize("bad", [{"title": " "}, {"value": -1}, {"assign": "person"}, {"repeat": "weekly"}])
def test_bad_chores_are_refused(book, bad):
    with pytest.raises(ChoreError):
        add(book, **bad)
    assert not book.chores


def test_survives_a_restart(book, clock):
    import json

    add(book, repeat="daily")
    again = Book(json.loads(json.dumps(book.data)), clock)
    again.roll()
    assert again.snapshot() == book.snapshot()


def test_time_slots(book, clock):
    cid = add(book, assign="person", people=[EMMA], repeat="daily", time_from="17:00", time_to="19:00")
    add(book, title="Open", time_from="17:00")
    task = next(t for t in todo(book) if t["person"])
    assert (task["time_from"], task["time_to"]) == ("17:00", "19:00")
    assert book.slots("16:59") == []
    assert book.slots("17:00") == [("starts", task)]  # nobody has the open one yet
    clock.t = clock.t.replace(hour=18, minute=45)
    assert book.slots("18:45") == [("ends", task)]
    book.save_chore({**book.chores[cid], "time_to": "20:00"})
    assert todo(book)[0]["id"] == task["id"] and task["time_to"] == "20:00"
    book.complete(task["id"], None)
    assert book.slots("17:00") == []
    with pytest.raises(ChoreError):
        add(book, time_from="19:00", time_to="17:00")
    clock.t = clock.t.replace(hour=23, minute=50)
    assert book.slots("23:50") == []


def test_errors_carry_their_text_for_translation(book):
    book.save_reward({"title": "Movie", "cost": 20})
    with pytest.raises(ChoreError) as err:
        book.redeem(EMMA, next(iter(book.data["rewards"])))
    assert err.value.text == "You need {missing} more" and err.value.values["missing"] == "20"


def test_data_from_before_time_slots(book, clock):
    add(book)
    for item in (*book.chores.values(), *book.tasks.values()):
        del item["time_from"], item["time_to"]
    again = Book(book.data, clock)
    assert todo(again)[0]["time_from"] == "" and again.slots("08:00") == []


def test_late_chores_can_be_worth_less(book, clock):
    for rule, paid in (("full", 10), ("half", 5), ("none", 0)):
        book.set_settings(late=rule)
        add(book, assign="person", people=[EMMA], time_to="14:00", approve=False)  # it's 15:00
        task = todo(book)[0]
        before = book.people[EMMA]["balance"]
        book.complete(task["id"], EMMA)
        assert book.people[EMMA]["balance"] - before == paid
        book.undo(task["id"])
        assert book.people[EMMA]["balance"] == before and task["value"] == 10
        book.complete(task["id"], EMMA, approved=True)  # a parent gives the full value
        assert book.people[EMMA]["balance"] - before == 10


def test_unfinished_chores_can_go_at_midnight(book, clock):
    book.set_settings(carry=False)
    add(book, repeat="weekly", days=[0], assign="person", people=[EMMA])
    add(book, title="Once", assign="person", people=[EMMA], due="2026-12-07")
    clock.days(1)
    book.roll()
    assert [t["title"] for t in todo(book)] == ["Once"]


def test_trusted_and_fixed_pocket_money(book, clock):
    book.set_person(EMMA, trusted=True, allowance=100)
    add(book, assign="person", people=[EMMA])
    book.complete(todo(book)[0]["id"], EMMA)
    assert book.people[EMMA]["balance"] == 10
    clock.days(30)
    book.roll()
    book.roll()
    assert book.people[EMMA]["balance"] == 110
    assert [(s["person"], s["month"], s["amount"]) for s in book.data["statements"]] == [(EMMA, "2026-12", 110)]


def test_warning_time(book, clock):
    add(book, assign="person", people=[EMMA], time_to="16:00")
    for warn, found in ((60, 1), (15, 0), (0, 0)):
        book.set_settings(warn=warn)
        assert len(book.slots("15:00")) == found


def test_money_becomes_coins_and_back(book, clock):
    """Everything keeps its worth, and nothing changes without a price."""
    add(book, value=10, repeat="daily", assign="person", people=[EMMA])
    book.complete(todo(book)[0]["id"], None, approved=True)
    book.set_person(EMMA, allowance=50.0)
    book.set_goal(EMMA, "Bike", 400)
    book.save_reward({"title": "Movie", "cost": 20})
    before = book.snapshot()
    for price in (None, 0):
        with pytest.raises(ChoreError):
            book.set_settings(unit="coins", rate=price)
    assert book.snapshot() == before
    book.set_settings(unit="coins", rate=0.5)
    emma, (row,), (reward,) = book.people[EMMA], book.data["ledger"], book.data["rewards"].values()
    assert (emma["balance"], emma["allowance"], emma["goal"]["amount"], row["amount"], reward["cost"]) == (20, 100, 800, 20, 40)
    assert {c["value"] for c in book.chores.values()} == {20} and book.settings["value"] == 20 and book.currency == "coins"
    clock.days(31); book.roll()
    book.pay_statement(book.data["statements"][0]["id"])
    assert book.people[EMMA]["balance"] == 120  # coins are kept, so there is nothing to hand over
    book.set_settings(unit="money", rate=0.5)
    assert book.people[EMMA]["balance"] == 60 and {c["value"] for c in book.chores.values()} == {10}


def old_book(**settings):
    def row(i, unit, amount, kind="chore"):
        return {"id": i, "at": "2026-12-01T10:00:00+01:00", "month": "2026-12", "person": EMMA, "amount": amount, "unit": unit, "kind": kind, "text": "", "task": i}

    task = {"title": "A", "note": "", "icon": "mdi:broom", "approve": True, "chore": "c", "date": "2026-12-01", "due": None, "open": True, "for": [],
            "person": None, "status": "open", "done_at": None, "by": None}
    return {
        "settings": {"money": "kr", "coins": "HA Coins", "coin_rate": 0.5, "unit": "money", **settings},
        "people": {ANNA: {"role": "parent", "theme": "adult", "notify": "", "parents": [], "away": False, "goal": None, "money": 0.0, "coins": 0.0, "done": 0},
                   EMMA: {"role": "member", "theme": "kids", "notify": "", "parents": [], "away": False, "allowance": 50.0, "money": 15.0, "coins": 20.0, "done": 2,
                          "goal": {"title": "Bike", "amount": 100, "unit": "coins"}}},
        "tasks": {"t": {"id": "t", "value": 4, "unit": "coins", "full": 8, **task}},
        "ledger": [row("a", "money", 15), row("b", "coins", 30), row("x", "coins", -10, "exchange")],
        "rewards": {"r": {"id": "r", "title": "Movie", "cost": 20, "icon": "mdi:gift"}},
        "statements": [{"id": "s", "month": "2026-11", "person": EMMA, "money": 15.0, "coins": 10.0, "chores": 1, "paid": None}],
    }


def test_a_bank_with_both_becomes_one(clock):
    book = Book(old_book(), clock)
    emma = book.people[EMMA]
    assert emma["balance"] == 25 and emma["allowance"] == 50 and emma["goal"] == {"title": "Bike", "amount": 50}
    assert (book.tasks["t"]["value"], book.tasks["t"]["full"], book.data["rewards"]["r"]["cost"], book.data["statements"][0]["amount"]) == (2, 4, 10, 20)
    assert [r["amount"] for r in book.data["ledger"]] == [15, 15]
    left = str(book.data)
    assert "'unit': 'coins'" not in left and "coin_rate" not in left and "'money': 15" not in left
    again = Book(book.data, clock)  # and only once
    assert again.people[EMMA]["balance"] == 25

    coins = Book(old_book(unit="coins"), clock)
    assert coins.people[EMMA]["balance"] == 50 and coins.people[EMMA]["allowance"] == 100


def test_an_old_bank_with_only_money_stays_money(clock):
    data = old_book(unit="coins", coin_rate=0.0)
    data.update(tasks={}, ledger=data["ledger"][:1], statements=[])
    data["people"][EMMA]["coins"] = 0.0
    book = Book(data, clock)
    assert book.settings["unit"] == "money" and book.people[EMMA]["balance"] == 15


def test_coins_lose_their_old_name_once(clock):
    assert Book(old_book(), clock).settings["coins"] == "coins"
    assert Book(old_book(coins="Stars"), clock).settings["coins"] == "Stars"
    book = Book(old_book(), clock)
    book.set_settings(coins="HA Coins")  # somebody who wants that name can have it
    assert Book(book.data, clock).settings["coins"] == "HA Coins"


def test_a_parent_has_no_bank_unless_wanted(book, clock):
    chore = add(book, assign="open", repeat="daily", approve=False)
    first = next(t for t in book.tasks.values() if t["chore"] == chore)
    book.complete(first["id"], ANNA)
    figures = book.figures(ANNA)
    assert book.people[ANNA]["balance"] == 0 and (figures["month_chores"], book.people[ANNA]["done"]) == (1, 1)
    # turning the bank on later neither pays for it nor takes anything when it's undone
    book.set_settings(parent_bank=True)
    book.undo(first["id"])
    assert book.people[ANNA]["balance"] == 0 and book.figures(ANNA)["month_chores"] == 0
    book.complete(first["id"], ANNA)
    assert book.people[ANNA]["balance"] == 10
    book.set_settings(parent_bank=False)
    book.undo(first["id"])
    assert book.people[ANNA]["balance"] == 0
    for deny in (lambda: book.adjust(ANNA, 5, ""), lambda: book.pay_out(ANNA, 5), lambda: book.set_goal(ANNA, "Bike", 5)):
        with pytest.raises(ChoreError, match="no bank"):
            deny()


def test_the_month_leaves_parents_out(book, clock):
    book.set_person(ANNA, allowance=50.0)
    book.set_person(EMMA, allowance=50.0)
    clock.days(30); book.roll()
    assert [s["person"] for s in book.data["statements"]] == [EMMA] and book.people[ANNA]["balance"] == 0


def test_approval_for_the_family_and_for_each_child(book):
    def finish(person):
        chore = add(book, assign="person", people=[person])
        task = next(t for t in book.tasks.values() if t["chore"] == chore)
        return book.complete(task["id"], person)["status"]

    assert finish(EMMA) == finish(OSCAR) == "pending"
    book.set_person(EMMA, trusted=True)
    assert (finish(EMMA), finish(OSCAR)) == ("done", "pending")
    book.set_settings(approval=False)
    assert finish(OSCAR) == "done"
    assert len(todo(book, "pending")) == 3  # what was already waiting still waits


def test_asking_to_be_paid(book, clock):
    book.adjust(EMMA, 50, "")
    for amount in (0, 51):
        with pytest.raises(ChoreError):
            book.ask_payout(EMMA, amount)
    book.ask_payout(EMMA, 20); book.ask_payout(EMMA, 40)
    assert [r["amount"] for r in book.data["requests"]] == [40]
    book.adjust(EMMA, -20, "")  # nobody can ask for more than they have
    wish = book.data["requests"][0]
    assert wish["amount"] == 30
    book.answer_payout(wish["id"], False)
    assert book.people[EMMA]["balance"] == 30 and not book.data["requests"]
    with pytest.raises(ChoreError):
        book.answer_payout(wish["id"], True)
    book.ask_payout(EMMA, 10)
    book.pay_out(EMMA, 5)  # being paid is the answer
    assert not book.data["requests"]
    book.ask_payout(EMMA, 10); book.cancel_payout(EMMA)
    assert not book.data["requests"]
    book.ask_payout(EMMA, 10)
    clock.days(30); book.roll()  # the month is ready to pay instead
    assert not book.data["requests"] and book.data["statements"][0]["amount"] == 25
    book.ask_payout(EMMA, 10)
    oscar = {"manage": False, "person": OSCAR, "role": "member"}
    assert not book.view(oscar)["requests"] and book.view({**oscar, "person": EMMA})["requests"]
    book.set_settings(unit="coins", rate=1)
    assert not book.data["requests"]
    with pytest.raises(ChoreError):
        book.ask_payout(EMMA, 10)


def test_reward_ids_from_before_are_replaced(book, clock):
    bad = '"><img src=x onerror=alert(1)>'
    book.save_reward({"title": "Good", "cost": 5})
    good = next(iter(book.data["rewards"]))
    book.data["rewards"][bad] = {"id": bad, "title": "Bad", "cost": 5, "icon": "mdi:gift"}
    again = Book(book.data, book.now)
    assert good in again.data["rewards"] and bad not in again.data["rewards"]
    assert all(k == r["id"] and k.isalnum() for k, r in again.data["rewards"].items())
    assert {r["title"] for r in again.data["rewards"].values()} == {"Good", "Bad"}


def test_the_same_person_twice_is_one_chore(book):
    add(book, assign="each", people=[EMMA, EMMA, OSCAR])
    assert len(todo(book)) == 2
