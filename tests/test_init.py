"""The integration inside Home Assistant."""
from datetime import timedelta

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
    return parent


async def test_flow(hass):
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] == "form"


async def test_page_and_script(hass, entry, hass_client_no_auth):
    assert "skilling" in hass.data["frontend_panels"]
    client = await hass_client_no_auth()
    assert (await client.get("/skilling_static/skilling.js")).status == 200
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "skilling" not in hass.data["frontend_panels"]


async def test_child_finishes_parent_approves(hass, family, entry, hass_ws_client, hass_read_only_access_token):
    calls = async_mock_service(hass, "notify", "mobile_app_anna")
    await do(family, "save_person", person=ANNA, notify="mobile_app_anna")
    await do(family, "save_chore", title="Dishes", value=10, unit="money")
    child = await hass_ws_client(hass, hass_read_only_access_token)
    await child.send_json_auto_id({"type": "skilling/subscribe"})
    assert (await child.receive_json())["success"]
    data = (await child.receive_json())["event"]
    assert data["me"] == {"person": EMMA, "role": "member", "manage": False, "admin": False} and "notify" not in data
    task = data["tasks"][0]["id"]
    for action, extra in (("save_chore", {"title": "x"}), ("adjust", {"person": EMMA, "amount": 100, "unit": "money"}), ("settings", {"money": "€"}),
                          ("complete", {"task": task, "person": ANNA}), ("save_person", {"person": EMMA, "role": "parent"})):
        await do(child, action, ok=False, **extra)
    await do(child, "complete", task=task)
    await do(child, "approve", ok=False, task=task)
    await hass.async_block_till_done()
    assert calls[-1].data["title"] == "Emma finished a chore"
    assert hass.states.get("sensor.skilling_waiting").state == "1"
    assert hass.states.get("sensor.skilling_emma_money").state == "0.0"
    await do(family, "approve", task=task)
    await hass.async_block_till_done()
    state = hass.states.get("sensor.skilling_emma_money")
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
    await do(wall, "exchange", ok=False, person=EMMA, coins=1)


async def test_actions(hass, family, entry):
    async def call(name, **data):
        await hass.services.async_call(DOMAIN, name, data, blocking=True)

    await call("add_chore", title="Trash", value=4, unit="coins", assign="person", people=[EMMA])
    with pytest.raises(ServiceValidationError):
        await call("approve_chore", title="Trash")
    await call("complete_chore", title="trash")
    await call("give_bonus", person=EMMA, amount=6, unit="coins")
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_emma_coins").state == "10.0"
    with pytest.raises(ServiceValidationError):
        await call("add_chore", title="Bad", repeat="weekly")


async def test_midnight_reminder_and_restart(hass, family, entry, freezer):
    calls = async_mock_service(hass, "notify", "mobile_app_emma")
    await do(family, "save_person", person=EMMA, notify="mobile_app_emma")
    await do(family, "settings", reminder="17:00")
    await do(family, "save_chore", title="Bed", repeat="daily", assign="person", people=[EMMA])
    book = entry.runtime_data.book
    start = dt_util.now().replace(hour=16, minute=59, second=30, microsecond=0)
    if start.date() < book.today():
        start += timedelta(days=1)
    calls.clear()
    freezer.move_to(start + timedelta(seconds=33)); async_fire_time_changed(hass); await hass.async_block_till_done()
    assert [c.data["message"] for c in calls] == ["Bed"]
    freezer.move_to((start + timedelta(days=1)).replace(hour=0, minute=0, second=2)); async_fire_time_changed(hass); await hass.async_block_till_done()
    assert sorted(t["status"] for t in book.tasks.values()) == ["missed", "open"]
    before = book.snapshot()
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert entry.runtime_data.book is not book and entry.runtime_data.book.snapshot() == before


async def test_leaving_removes_sensors(hass, family, entry):
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_emma_money")
    await do(family, "remove_person", person=EMMA)
    await hass.async_block_till_done()
    assert not hass.states.get("sensor.skilling_emma_money")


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
    assert (calls[-1].data["title"], calls[-1].data["message"]) == ("Ny pligt", "Bed, værd 2,5 HA Coins")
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
    e.runtime_data.changed()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.skilling_anna_money").attributes["friendly_name"] == "Anna penge"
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
