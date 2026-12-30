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
    return book.save_chore({"title": "Dishes", "value": 10, "unit": "money", **v})


def todo(book, status="open"):
    return [t for t in book.tasks.values() if t["status"] == status]


def test_open_chore_becomes_the_finishers(book):
    add(book)
    task = todo(book)[0]
    assert task["person"] is None
    book.complete(task["id"], EMMA)
    assert task["person"] == EMMA and book.people[EMMA]["money"] == 0
    book.approve(task["id"], ANNA)
    assert book.people[EMMA]["money"] == 10 and task["by"] == ANNA
    with pytest.raises(ChoreError):
        book.approve(task["id"], PETER)
    with pytest.raises(ChoreError):
        book.complete(task["id"], OSCAR)
    assert book.people[EMMA]["money"] == 10


def test_without_approval_the_value_is_paid_at_once(book):
    add(book, approve=False, unit="coins", value=3)
    book.complete(todo(book)[0]["id"], OSCAR)
    assert book.people[OSCAR]["coins"] == 3 and book.people[OSCAR]["money"] == 0


def test_assigned_chore_pays_its_owner_whoever_ticks_it(book):
    add(book, assign="person", people=[EMMA])
    book.complete(todo(book)[0]["id"], OSCAR, approved=True)
    assert book.people[EMMA]["money"] == 10 and book.people[OSCAR]["money"] == 0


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
    assert book.people[EMMA]["money"] == 0 and book.people[EMMA]["done"] == 0
    assert task["status"] == "open" and task["person"] is None
    assert book.figures(EMMA)["month_money"] == 0 and book.figures(EMMA)["month_chores"] == 0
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
    book.adjust(EMMA, 5, "coins", "")
    book.adjust(EMMA, 40, "money", "Good report")
    book.pay_out(EMMA, 20)
    book.take_events()
    clock.days(30); book.roll(); book.roll()
    (s,) = book.data["statements"]
    assert (s["month"], s["money"], s["coins"], s["chores"]) == ("2026-12", 32.5, 5, 1)
    assert [k for k, _ in book.take_events()] == ["statement"]
    book.adjust(EMMA, 7, "money", "January")
    book.pay_statement(s["id"])
    assert book.people[EMMA]["money"] == 7 and book.people[EMMA]["coins"] == 5
    with pytest.raises(ChoreError):
        book.pay_statement(s["id"])
    clock.days(31); book.roll()
    assert book.data["statements"][-1]["money"] == 7  # paying December isn't part of January


def test_money_adds_up_without_float_dust(book):
    for _ in range(3):
        book.adjust(EMMA, 0.1, "money", "")
    assert book.people[EMMA]["money"] == 0.3


def test_rewards_exchange_and_goal(book):
    book.save_reward({"title": "Movie night", "cost": 20})
    reward = next(iter(book.data["rewards"]))
    with pytest.raises(ChoreError, match="20 more"):
        book.redeem(EMMA, reward)
    book.adjust(EMMA, 30, "coins", "")
    book.redeem(EMMA, reward)
    assert book.people[EMMA]["coins"] == 10 and not book.data["claims"][0]["given"]
    with pytest.raises(ChoreError):
        book.exchange(EMMA, 5)
    book.set_settings(coin_rate=0.5)
    book.exchange(EMMA, 5)
    assert (book.people[EMMA]["coins"], book.people[EMMA]["money"]) == (5, 2.5)
    book.set_goal(EMMA, "Skateboard", 400, "money")
    assert book.people[EMMA]["goal"]["amount"] == 400
    book.set_goal(EMMA, "", 0, "money")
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
    assert not todo(book) and book.people[EMMA]["money"] == 15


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


@pytest.mark.parametrize("bad", [{"title": " "}, {"value": -1}, {"assign": "person"}, {"repeat": "weekly"}, {"unit": "gold"}])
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
    assert err.value.text == "You need {missing} more {coins}" and err.value.values["missing"] == "20"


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
        before = book.people[EMMA]["money"]
        book.complete(task["id"], EMMA)
        assert book.people[EMMA]["money"] - before == paid
        book.undo(task["id"])
        assert book.people[EMMA]["money"] == before and task["value"] == 10
        book.complete(task["id"], EMMA, approved=True)  # a parent gives the full value
        assert book.people[EMMA]["money"] - before == 10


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
    assert book.people[EMMA]["money"] == 10
    clock.days(30)
    book.roll()
    book.roll()
    assert book.people[EMMA]["money"] == 110
    assert [(s["person"], s["month"], s["money"]) for s in book.data["statements"]] == [(EMMA, "2026-12", 110)]


def test_warning_time(book, clock):
    add(book, assign="person", people=[EMMA], time_to="16:00")
    for warn, found in ((60, 1), (15, 0), (0, 0)):
        book.set_settings(warn=warn)
        assert len(book.slots("15:00")) == found
