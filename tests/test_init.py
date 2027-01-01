"""The integration inside Home Assistant."""
from datetime import UTC, datetime, timedelta

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_fire_time_changed, async_mock_service

from homeassistant.exceptions import ServiceValidationError
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util

DOMAIN = "skilling"
ANNA, EMMA, WALL = "person.anna", "person.emma", "person.wall"


@pytest.fixture
async def entry(hass, hass_admin_user, hass_read_only_user):
    for person, name, user in ((ANNA, "Anna", hass_admin_user.id), (EMMA, "Emma", hass_read_only_user.id), (WALL, "Wall", None)):
        hass.states.async_set(person, "home", {"user_id": user, "friendly_name": name})
    assert await async_setup_component(hass, "http", {})
    e = MockConfigEntry(domain=DOMAIN, title="Skilling")
    e.add_to_hass(hass)
    assert await hass.config_entries.async_setup(e.entry_id)
    await hass.async_block_till_done()
    return e


async def do(client, action, ok=True, **data):
    await client.send_json_auto_id({"type": "skilling/do", "action": action, "data": data})
    while (msg := await client.receive_json())["type"] == "event":
        pass
    assert msg["success"] is ok, msg
    return msg


@pytest.fixture
async def family(hass, entry, hass_ws_client):
    parent = await hass_ws_client(hass)
    await do(parent, "setup", people=[{"person": ANNA, "role": "parent", "theme": "adult"}, {"person": EMMA, "role": "member", "theme": "kids"}])
    await do(parent, "settings", bank_sensors=True)
    return parent


async def answer(hass, result, **steps):
    """Go through the guide, answering some steps and pressing Next on the others."""
    seen = []
    while result["type"] == "form":
        step = result["step_id"]
        seen.append(step)
        assert len(seen) < 30, seen
        words = result["description_placeholders"]
        assert int(words["step"]) <= int(words["steps"])
        given = steps.get(step, {})
        if isinstance(given, list):
            given = given.pop(0) if given else {}
        result = await hass.config_entries.flow.async_configure(result["flow_id"], given)
        if result["type"] == "form" and result["step_id"] == step and step != "person":
            return result, seen
    return result, seen


ALL_STEPS = ["currency", "money", "family", "person", "person", "privacy", "children", "time", "tell", "fun"]


async def test_the_guide_sets_everything_up(hass, hass_admin_user, hass_read_only_user):
    for person, name, user in ((ANNA, "Anna", hass_admin_user.id), (EMMA, "Emma", hass_read_only_user.id), (WALL, "Wall", None)):
        hass.states.async_set(person, "home", {"user_id": user, "friendly_name": name})
    async_mock_service(hass, "notify", "mobile_app_emma")
    hass.config.currency = "DKK"
    assert await async_setup_component(hass, "http", {})
    start = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result, seen = await answer(
        hass, start,
        money={"value": 7}, family={"parents": [ANNA], "children": [EMMA], "screens": [WALL]},
        person=[{"theme": "nordic"}, {"theme": "arcade", "notify": "mobile_app_emma", "allowance": 50, "approval": False, "may_ask": False}],
        privacy={"family": False}, children={"claim_max": 2}, time={"late": "half", "warn": "30", "reminder": "17:00:00"}, tell={"tell_new": False}, fun={"levels": False},
    )
    assert result["type"] == "create_entry" and seen == ALL_STEPS
    await hass.async_block_till_done()
    entry = result["result"]
    book = entry.runtime_data.book
    assert not entry.data  # the answers live in the book, not in two places
    emma, s = book.people[EMMA], book.settings
    assert (emma["theme"], emma["notify"], emma["allowance"], emma["trusted"], emma["may_ask"]) == ("arcade", "mobile_app_emma", 50, True, False)
    assert book.is_parent(ANNA) and book.people[ANNA]["theme"] == "nordic" and book.people[WALL]["role"] == "tablet"
    assert (s["unit"], s["money"], s["value"], s["family"], s["claim_max"], s["late"], s["warn"], s["reminder"], s["tell_new"], s["levels"]) == (
        "money", "kr", 7, False, 2, "half", 30, "17:00", False, False)


async def test_the_guide_asks_for_every_setting():
    from custom_components.skilling.book import DEFAULT_SETTINGS
    from custom_components.skilling.config_flow import PAGES

    asked = {k for keys in PAGES.values() for k in keys} | {"unit", "money", "coins", "value", "approve", "parent_bank", "approval", "ask_payout"}
    assert asked == set(DEFAULT_SETTINGS)


async def test_the_guide_refuses_what_cannot_be(hass, hass_admin_user):
    hass.states.async_set(ANNA, "home", {"user_id": hass_admin_user.id})
    for step, given, error in (("money", {"money": " "}, {"money": "name_length"}), ("family", {"parents": []}, {"parents": "no_parent"}),
                               ("family", {"parents": [ANNA], "children": [ANNA]}, {"base": "twice"})):
        start = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
        result, _ = await answer(hass, start, **{step: given})
        assert result["step_id"] == step and result["errors"] == error
        hass.config_entries.flow.async_abort(result["flow_id"])


async def test_the_guide_works_without_people(hass):
    assert await async_setup_component(hass, "http", {})
    start = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    result, seen = await answer(hass, start)
    assert result["type"] == "create_entry" and "family" not in seen


async def test_the_guide_can_run_again(hass, family, entry):
    book = entry.runtime_data.book
    book.adjust(EMMA, 30, "")
    book.set_person(EMMA, allowance=10.0)

    async def again(**steps):
        start = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "reconfigure", "entry_id": entry.entry_id})
        return (await answer(hass, start, **steps))[0]

    before = book.snapshot()
    result = await again()
    assert result["reason"] == "reconfigure_successful" and book.snapshot() == before  # pressing Next all the way changes nothing
    result = await again(family={"parents": [ANNA], "children": []})
    assert result["errors"] == {"base": "missing"} and book.people[EMMA]["balance"] == 30
    hass.config_entries.flow.async_abort(result["flow_id"])
    result = await again(currency={"unit": "coins"}, coins={"rate": 0.5, "coins": "Stars"}, fun={"cheer": False})
    assert result["reason"] == "reconfigure_successful"
    assert (book.people[EMMA]["balance"], book.people[EMMA]["allowance"], book.currency, book.settings["cheer"]) == (60, 20, "Stars", False)


async def test_page_and_script(hass, entry, hass_client_no_auth):
    assert "skilling" in hass.data["frontend_panels"]
    client = await hass_client_no_auth()
    assert (await client.get("/skilling_static/skilling.js")).status == 200
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "skilling" not in hass.data["frontend_panels"]


async def test_child_finishes_parent_approves(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    calls = async_mock_service(hass, "notify", "mobile_app_anna")
    await do(family, "save_person", person=ANNA, notify="mobile_app_anna")
    await do(family, "save_chore", title="Dishes", value=10)
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await child.send_json_auto_id({"type": "skilling/subscribe"})
    assert (await child.receive_json())["success"]
    data = (await child.receive_json())["event"]
    assert data["me"] == {"person": EMMA, "role": "member", "manage": False, "admin": False} and "notify" not in data
    task = data["tasks"][0]["id"]
    for action, extra in (("save_chore", {"title": "x"}), ("adjust", {"person": EMMA, "amount": 100}), ("settings", {"money": "€"}),
                          ("complete", {"task": task, "person": ANNA}), ("save_person", {"person": EMMA, "role": "parent"})):
        await do(child, action, ok=False, **extra)
    await do(child, "complete", task=task)
    await do(child, "approve", ok=False, task=task)
    await hass.async_block_till_done()
    assert calls[-1].data["title"] == "Emma finished a chore"
    assert hass.states.get("sensor.skilling_waiting").state == "1"
    assert hass.states.get("sensor.skilling_emma_bank").state == "0.0"
    await do(family, "approve", task=task)
    await hass.async_block_till_done()
    state = hass.states.get("sensor.skilling_emma_bank")
    assert state.state == "10.0" and state.attributes["unit_of_measurement"] == "kr"
    await do(child, "undo", ok=False, task=task)


async def test_approve_from_notification_needs_a_parent(hass, family, entry, hass_admin_user, hass_read_only_user):
    from homeassistant.core import Context

    book = entry.runtime_data.book
    book.save_chore({"title": "Dishes", "value": 5})
    task = next(iter(book.tasks))
    book.complete(task, EMMA)
    for user, status in ((hass_read_only_user, "pending"), (hass_admin_user, "done")):
        hass.bus.async_fire("mobile_app_notification_action", {"action": f"SKILLING_APPROVE_{task}"}, context=Context(user_id=user.id))
        await hass.async_block_till_done()
        assert book.tasks[task]["status"] == status


async def test_wall_tablet_ticks_off_but_nothing_else(hass, family, entry, hass_ws_client, hass_read_only_access_token, hass_read_only_user):
    hass.states.async_set(EMMA, "home", {"user_id": None})
    hass.states.async_set(WALL, "home", {"user_id": hass_read_only_user.id})
    await do(family, "save_person", person=WALL, role="tablet")
    await do(family, "save_chore", title="Dishes", value=10)
    task = next(iter(entry.runtime_data.book.tasks))
    wall = await hass_ws_client(hass, hass_read_only_access_token)
    await do(wall, "complete", ok=False, task=task)
    await do(wall, "complete", task=task, person=EMMA)
    await do(wall, "approve", ok=False, task=task)
    await do(wall, "goal", ok=False, person=EMMA, title="Bike", amount=1)


async def test_actions(hass, family, entry):
    async def call(name, **data):
        await hass.services.async_call(DOMAIN, name, data, blocking=True)

    await call("add_chore", title="Trash", value=4, assign="person", people=[EMMA])
    with pytest.raises(ServiceValidationError):
        await call("approve_chore", title="Trash")
    await call("complete_chore", title="trash")
    await call("give_bonus", person=EMMA, amount=6)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_emma_bank").state == "10.0"
    with pytest.raises(ServiceValidationError):
        await call("add_chore", title="Bad", repeat="weekly")


@pytest.fixture
def midday(freezer):
    """The same day and hour every time: late in the day the reminder would already be over."""
    freezer.move_to(datetime(2026, 6, 10, 20, tzinfo=UTC))


async def test_midnight_reminder_and_restart(midday, hass, family, entry, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_emma")
    await do(family, "save_person", person=EMMA, notify="mobile_app_emma")
    await do(family, "settings", reminder="17:00")
    await do(family, "save_chore", title="Bed", repeat="daily", assign="person", people=[EMMA])
    book = entry.runtime_data.book
    start = dt_util.now().replace(hour=16, minute=59, second=30, microsecond=0)
    assert dt_util.now() < start
    calls.clear()
    freezer.move_to(start + timedelta(seconds=33)); async_fire_time_changed(hass); await hass.async_block_till_done()
    assert [c.data["message"] for c in calls] == ["Bed"]
    freezer.move_to((start + timedelta(days=1)).replace(hour=0, minute=0, second=2)); async_fire_time_changed(hass); await hass.async_block_till_done()
    assert sorted(t["status"] for t in book.tasks.values()) == ["missed", "open"]
    before = book.snapshot()
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert entry.runtime_data.book is not book and entry.runtime_data.book.snapshot() == before


async def test_open_pages_follow_a_reload(hass, family, entry, hass_ws_client):
    page = await hass_ws_client(hass)
    await page.send_json_auto_id({"type": "skilling/subscribe", "language": "da"})
    assert (await page.receive_json())["success"]
    first = (await page.receive_json())["event"]
    assert first["version"]
    assert await hass.config_entries.async_reload(entry.entry_id)
    again = (await page.receive_json())["event"]
    assert again["version"] == first["version"] and again["people"].keys() == first["people"].keys()
    entry.runtime_data.book.save_reward({"title": "Movie night", "cost": 5}); entry.runtime_data.changed()
    while not (seen := (await page.receive_json())["event"])["rewards"]:
        pass
    assert seen["rewards"][0]["title"] == "Movie night"


async def test_only_a_known_kind_of_language_is_kept(hass, family, entry, hass_ws_client, hass_admin_user):
    page, book = await hass_ws_client(hass), entry.runtime_data.book
    for language, kept in (("da", "da"), ("x" * 100_000, "da"), ('"><img>', "da"), ("zh-Hans", "zh-Hans")):
        await page.send_json_auto_id({"type": "skilling/subscribe", "language": language})
        while (await page.receive_json())["type"] != "result":
            pass
        assert book.people[ANNA]["lang"] == kept


async def test_leaving_removes_sensors(hass, family, entry):
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_emma_bank")
    await do(family, "remove_person", person=EMMA)
    await hass.async_block_till_done()
    assert not hass.states.get("sensor.skilling_emma_bank")


async def test_everyone_in_their_own_language(hass, family, entry, hass_ws_client, hass_read_only_access_token, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_emma")
    await do(family, "save_person", person=EMMA, notify="mobile_app_emma")
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await child.send_json_auto_id({"type": "skilling/subscribe", "language": "da"})
    await child.receive_json(); await child.receive_json()
    await child.send_json_auto_id({"type": "skilling/do", "action": "settings", "data": {}, "language": "da"})
    assert (await child.receive_json())["error"]["message"] == "Det kan kun en forælder"
    await do(family, "save_chore", title="Bed", value=2.5, assign="person", people=[EMMA], repeat="daily", time_from="07:00", time_to="08:00")
    await hass.async_block_till_done()
    assert (calls[-1].data["title"], calls[-1].data["message"]) == ("Ny pligt", "Bed, værd 2,5 kr")
    day = (dt_util.now() + timedelta(days=1)).replace(hour=0, minute=0, second=2, microsecond=0)
    for hour, minute, title in ((0, 0, "Ny pligt"), (7, 0, "Så er det nu"), (7, 45, "15 minutter tilbage")):
        freezer.move_to(day.replace(hour=hour, minute=minute)); async_fire_time_changed(hass); await hass.async_block_till_done()
        assert calls[-1].data["title"] == title
    assert calls[-1].data["message"] == "Bed, inden 08:00"
    entry.runtime_data.test(EMMA, "mobile_app_emma")
    await hass.async_block_till_done()
    assert calls[-1].data["message"] == "Notifikationer virker"


async def test_danish_names(hass, hass_admin_user):
    hass.config.language = "da"
    hass.states.async_set(ANNA, "home", {"user_id": hass_admin_user.id, "friendly_name": "Anna"})
    e = MockConfigEntry(domain=DOMAIN, title="Skilling")
    e.add_to_hass(hass)
    assert await async_setup_component(hass, "http", {}) and await hass.config_entries.async_setup(e.entry_id)
    e.runtime_data.book.set_person(ANNA, role="parent")
    e.runtime_data.book.set_settings(bank_sensors=True, parent_bank=True)
    e.runtime_data.changed()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_anna_bank").attributes["friendly_name"] == "Anna bank"
    assert hass.states.get("sensor.skilling_open").attributes["friendly_name"] == "Ledige pligter"


async def test_families_can_translate(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    await do(family, "words", language="de", words={"Approve": "Genehmigen", "Hi {name}!": "Hallo {name}!", "Only a parent can do that": "Das kann nur ein Elternteil"})
    for bad in ({"Hi {name}!": "Hallo!"}, {"Hi {name}!": "Hallo {name} {name.__class__}"}, {"Approve": "{x}"}, {"Approve": "{"}, {"Not a text": "x"}):
        assert (await do(family, "words", ok=False, language="de", words=bad))["error"]["code"] == "not_done"
    assert "name" in (await do(family, "words", ok=False, language="de", words={"Hi {name}!": "Hallo!"}))["error"]["message"]
    await do(family, "words", ok=False, language="../x", words={"Approve": "x"})
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await child.send_json_auto_id({"type": "skilling/do", "action": "words", "data": {"language": "de", "words": {"Approve": "x"}}, "language": "de-AT"})
    assert (await child.receive_json())["error"]["message"] == "Das kann nur ein Elternteil"
    await child.send_json_auto_id({"type": "skilling/words", "language": "de-AT", "all": True})
    result = (await child.receive_json())["result"]
    assert result["words"]["Approve"] == "Genehmigen" and result["built_in"] == {} and len(result["texts"]) > 330
    assert entry.runtime_data.book.snapshot()["languages"] == {"de": 3}
    # a family can also correct a built-in translation, and take it back
    from custom_components.skilling.texts import tr

    await do(family, "words", language="da", words={"Approve": "Ja tak"})
    assert tr("da", "Approve", entry.runtime_data.words) == "Ja tak"
    await do(family, "words", language="da", words={"Approve": " "})
    assert tr("da", "Approve", entry.runtime_data.words) == "Godkend" and "da" not in entry.runtime_data.words


async def look(client):
    """What this person's screen gets."""
    await client.send_json_auto_id({"type": "skilling/subscribe"})
    while (msg := await client.receive_json())["type"] != "event":
        pass
    return msg["event"]


async def test_a_bank_is_private(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    book = entry.runtime_data.book
    book.set_person("person.noah", theme="teen")
    book.set_person(WALL, role="tablet")
    for person, amount in (("person.noah", 77.25), (EMMA, 12.5)):
        book.adjust(person, amount, "Secret " + person)
        book.set_goal(person, "Goal " + person, 999)
        book.save_chore({"title": "Job", "value": 33.75, "assign": "person", "people": [person]})
    for task in list(book.tasks.values()):
        book.complete(task["id"], None, approved=True)
    book.data["statements"].append({"id": "s", "month": "2026-11", "person": "person.noah", "amount": 55.5, "chores": 1, "paid": None})

    parent = await look(await hass_ws_client(hass))
    assert parent["people"]["person.noah"]["balance"] == 111.0 and parent["statements"]
    child = await look(await hass_ws_client(hass, hass_read_only_access_token))
    assert child["people"][EMMA]["balance"] == 46.25 and "balance" not in child["people"]["person.noah"]
    # nothing about the other bank is in there anywhere, however it's spelled
    assert not [x for x in ("77.25", "33.75}", "111.0", "55.5", "Secret person.noah", "Goal person.noah") if x in str(child)]
    assert [t["value"] for t in child["tasks"] if t["person"] == "person.noah"] == [0]
    assert {r["person"] for r in child["ledger"]} == {EMMA}

    await do(family, "settings", bank_private=False)
    child = await look(await hass_ws_client(hass, hass_read_only_access_token))
    assert child["people"]["person.noah"]["balance"] == 111.0
    await do(family, "settings", bank_private=True, family=False)
    child = await look(await hass_ws_client(hass, hass_read_only_access_token))
    assert child["people"]["person.noah"]["hidden"] and {t["person"] for t in child["tasks"]} == {EMMA}


async def test_bank_sensors_are_a_choice(hass, family):
    for on in (True, False, True):
        await do(family, "settings", bank_sensors=on)
        await hass.async_block_till_done()
        assert (hass.states.get("sensor.skilling_emma_bank") is not None) is on
        assert hass.states.get("sensor.skilling_emma_left")


async def test_parents_have_no_bank_unless_wanted(hass, family, entry):
    book = entry.runtime_data.book
    for on in (False, True, False):
        await do(family, "settings", parent_bank=on, bank_sensors=True)
        await hass.async_block_till_done()
        assert (hass.states.get("sensor.skilling_anna_bank") is not None) is on
        assert hass.states.get("sensor.skilling_anna_left") and hass.states.get("sensor.skilling_emma_bank")
        await do(family, "adjust", ok=on, person=ANNA, amount=5)
    view = book.snapshot()
    assert book.people[ANNA]["balance"] == 5 and view["people"][ANNA]["balance"] == 0 and not view["people"][ANNA]["bank"]
    assert not [r for r in view["ledger"] if r["person"] == ANNA]


async def test_parents_decide_what_children_can_do(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    child, book = await hass_ws_client(hass, hass_read_only_access_token), entry.runtime_data.book
    await do(child, "settings", ok=False, bank_private=False)
    for title in ("A", "B", "C"):
        book.save_chore({"title": title, "value": 1, "approve": False})
    a, b, c = book.tasks
    await do(family, "settings", looks=False, claim_max=1, open_max=1, goals=False)
    await do(child, "theme", ok=False, person=EMMA, theme="teen")
    await do(child, "goal", ok=False, person=EMMA, title="Bike", amount=1)
    await do(child, "claim", task=a, person=EMMA)
    await do(child, "claim", ok=False, task=b, person=EMMA)
    await do(child, "complete", task=a)
    await do(child, "complete", ok=False, task=b)
    await do(family, "complete", task=b, person=EMMA)
    await do(family, "settings", undo=False, claim=False, open_max=0)
    await do(child, "undo", ok=False, task=a)
    await do(child, "claim", ok=False, task=c, person=EMMA)
    tomorrow = (book.today() + timedelta(days=1)).isoformat()
    book.save_chore({"title": "Later", "due": tomorrow})
    later = list(book.tasks)[-1]
    await do(family, "settings", early=False)
    await do(child, "complete", ok=False, task=later)
    await do(family, "settings", early=True)
    await do(child, "complete", task=later)


async def test_notifications_can_be_turned_off(hass, family, entry):
    calls = async_mock_service(hass, "notify", "mobile_app_emma")
    await do(family, "save_person", person=EMMA, notify="mobile_app_emma")
    for on, count in ((False, 0), (True, 1)):
        await do(family, "settings", tell_bonus=on)
        await do(family, "adjust", person=EMMA, amount=1)
        await hass.async_block_till_done()
        assert len(calls) == count


async def test_coins_follow_the_language(hass, family, entry):
    manager = entry.runtime_data
    await do(family, "settings", unit="coins", rate=1)
    assert manager.currency("da") == "mønter" and manager.currency("en") == "coins"
    hass.config.language = "da"
    start = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "reconfigure", "entry_id": entry.entry_id})
    await answer(hass, start)
    assert manager.book.settings["coins"] == "coins"  # shown as "mønter" in the guide, and still follows the language
    await do(family, "settings", coins="Stars")
    assert manager.currency("da") == "Stars"


async def test_open_pages_learn_the_version(hass, family, entry, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "skilling/subscribe"})
    await client.receive_json()
    version = (await client.receive_json())["event"]["version"]
    assert version and hass.data["frontend_panels"]["skilling"].config["_panel_custom"]["module_url"].endswith(f"?v={version}")


async def test_children_ask_to_be_paid(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    child, book = await hass_ws_client(hass, hass_read_only_access_token), entry.runtime_data.book
    sent = async_mock_service(hass, "notify", "mobile_app_anna")
    await do(family, "save_person", person=ANNA, notify="mobile_app_anna")
    await do(family, "adjust", person=EMMA, amount=50)
    await do(child, "ask_payout", ok=False, person=ANNA, amount=5)
    await do(child, "ask_payout", person=EMMA, amount=20)
    await hass.async_block_till_done()
    assert len(sent) == 1 and "20" in sent[0].data["message"]
    wish = book.data["requests"][0]["id"]
    await do(child, "answer_payout", ok=False, id=wish, paid=True)  # only a parent answers
    await do(family, "answer_payout", id=wish, paid=True)
    assert book.people[EMMA]["balance"] == 30 and not book.data["requests"]
    told = async_mock_service(hass, "notify", "mobile_app_emma")
    await do(family, "save_person", person=EMMA, notify="mobile_app_emma")
    for paid in (False, True):  # the child hears the answer, whichever it is
        await do(child, "ask_payout", person=EMMA, amount=5)
        await do(family, "answer_payout", id=book.data["requests"][0]["id"], paid=paid)
        await hass.async_block_till_done()
    assert [m.data["title"] for m in told] == ["Not paid out this time", "You've been paid"]
    assert any(m.data["message"] == "clear_notification" for m in sent)  # nothing left for the parent to answer
    await do(family, "save_person", person=EMMA, may_ask=False)
    await do(child, "ask_payout", ok=False, person=EMMA, amount=5)
    await do(family, "save_person", person=EMMA, may_ask=True)
    await do(family, "settings", ask_payout=False)
    await do(child, "ask_payout", ok=False, person=EMMA, amount=5)


async def test_a_child_is_refused_everything_that_is_for_parents(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    from custom_components.skilling.actions import OWN, SCHEMAS, allow
    from custom_components.skilling.book import ChoreError
    assert set(OWN) == {"complete", "claim", "release", "undo", "redeem", "goal", "theme", "ask_payout", "cancel_payout"}
    for role, person in (("member", EMMA), ("tablet", EMMA), (None, None)):
        me = {"person": person, "role": role, "manage": False, "admin": False}
        for name in set(SCHEMAS) - set(OWN):
            with pytest.raises(ChoreError, match="Only a parent"):
                allow(entry.runtime_data, me, name, {})
        for name in ("redeem", "goal", "theme", "ask_payout", "cancel_payout"):  # and nobody does these for someone else
            with pytest.raises(ChoreError):
                allow(entry.runtime_data, me, name, {"person": ANNA})
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await do(child, "save_reward", ok=False, title="Free ice cream", cost=1)
    assert not entry.runtime_data.book.data["rewards"]


async def test_a_wish_that_falls_away_leaves_no_notification(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    child = await hass_ws_client(hass, hass_read_only_access_token)
    sent = async_mock_service(hass, "notify", "mobile_app_anna")
    await do(family, "save_person", person=ANNA, notify="mobile_app_anna")
    await do(family, "adjust", person=EMMA, amount=20)
    await do(child, "ask_payout", person=EMMA, amount=20)
    await do(family, "adjust", person=EMMA, amount=-20)
    await hass.async_block_till_done()
    assert not entry.runtime_data.book.data["requests"]
    assert [m.data["message"] == "clear_notification" for m in sent] == [False, True]
    assert sent[0].data["data"]["tag"] == sent[1].data["data"]["tag"]
