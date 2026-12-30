"""Skilling: chores, rewards and pocket money for the family."""
from __future__ import annotations

import json
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN, NAME, PANEL_URL, STATIC_URL
from .manager import Manager
from .services import async_setup_services
from .websocket import async_setup_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = ["sensor"]
HERE = Path(__file__).parent

type SkillingEntry = ConfigEntry[Manager]


def _version() -> str:
    """Version plus file time, so browsers fetch a changed page right away."""
    version = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))["version"]
    return f"{version}-{int((HERE / 'frontend' / 'skilling.js').stat().st_mtime)}"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(HERE / "frontend"), True)]
    )
    async_setup_websocket(hass)
    async_setup_services(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: SkillingEntry) -> bool:
    manager = Manager(hass)
    await manager.async_start()
    if answers := entry.data.get("answers"):
        # from the setup guide; saved before it is forgotten here, so a power cut loses nothing
        manager.begin(answers)
        await manager.async_save_now()
        hass.config_entries.async_update_entry(entry, data={})
    entry.runtime_data = manager
    # open pages compare this with their own version, and renew themselves when it's another one
    manager.version = await hass.async_add_executor_job(_version)
    entry.async_on_unload(manager.stop)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    script = f"{STATIC_URL}/skilling.js?v={manager.version}"
    # the same file holds the page and the dashboard cards
    frontend.add_extra_js_url(hass, script)
    entry.async_on_unload(lambda: frontend.remove_extra_js_url(hass, script))
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="skilling-panel",
        frontend_url_path=PANEL_URL,
        sidebar_title=NAME,
        sidebar_icon="mdi:piggy-bank",
        module_url=script,
        embed_iframe=False,
        require_admin=False,
        config={},
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: SkillingEntry) -> bool:
    if unloaded := await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        frontend.async_remove_panel(hass, PANEL_URL)
        await entry.runtime_data.async_save_now()
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: SkillingEntry) -> None:
    await Manager(hass).store.async_remove()
