"""The version is written the way Home Assistant does it, and the changelog tells about it."""
import json
import pathlib
import re

from awesomeversion import AwesomeVersion

ROOT = pathlib.Path(__file__).parents[1]
VERSION = json.loads((ROOT / "custom_components" / "skilling" / "manifest.json").read_text(encoding="utf-8"))["version"]


def test_version():
    assert re.fullmatch(r"\d+\.\d+\.\d+(b\d+)?", VERSION)
    assert AwesomeVersion(VERSION).beta is ("b" in VERSION)


def test_changelog_is_newest_first():
    listed = re.findall(r"^## (\S+)$", (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), re.M)
    assert listed[0] == VERSION
    assert listed == sorted(listed, key=AwesomeVersion, reverse=True)


def test_whats_new_is_about_this_version():
    page = (ROOT / "custom_components" / "skilling" / "frontend" / "skilling.js").read_text(encoding="utf-8")
    listed = re.findall(r"^  \['([\d.b]+)', 'mdi:", page, re.M)
    assert listed[0] == VERSION, "add a line about this version to ADDED in skilling.js"
    assert listed == sorted(listed, key=AwesomeVersion, reverse=True)
