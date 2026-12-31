"""Every text a person can see exists in every language, with the same placeholders."""
import ast
import json
import pathlib
import re

from custom_components.skilling.texts import DA, month_name, number, tr

HERE = pathlib.Path(__file__).parents[1] / "custom_components" / "skilling"
JS = (HERE / "frontend" / "skilling.js").read_text(encoding="utf-8")
WORDS = json.loads((HERE / "frontend" / "da.json").read_text(encoding="utf-8"))
LIT = r"'((?:[^'\\]|\\.)*)'"


def holes(text):
    return sorted(re.findall(r"{(\w+)}", text))


def js_texts():
    found = set()
    for m in re.finditer(rf"\b(?:t|h)\(\s*(?:\w+ \? )?{LIT}(?:\s*:\s*{LIT})?", JS):
        found |= {x for x in m.groups() if x}
    for m in re.finditer(rf"\btn\([^']+{LIT},\s*{LIT}", JS):
        found |= set(m.groups())
    for name in ("THEMES", "ROLES", "REPEATS", "ASSIGNS"):
        found |= set(re.findall(rf": {LIT}", re.search(rf"const {name} = {{(.*?)}};", JS).group(1)))
    for name, about in re.findall(rf"', {LIT}, {LIT}\]", re.search(r"const ADDED = \[(.*?)^\];", JS, re.S | re.M).group(1)):
        found |= {name, about}
    found |= set(re.findall(rf"\[{LIT}, '", re.search(r"const IDEAS = \[(.*?)\];", JS, re.S).group(1)))
    found |= set(re.findall(rf"\[{LIT}, '", re.search(r"const SLOTS = \[(.*?)\];", JS, re.S).group(1)))
    found |= set(re.findall(rf"\[{LIT}, 'mdi", re.search(r"const VIEWS = {(.*?)};", JS).group(1)))
    looks = re.search(r"const LOOKS = {(.*?)};", JS, re.S).group(1)
    found |= set(re.findall(rf": \['\w+', {LIT}\]", looks))
    for m in re.finditer(rf"Card, {LIT}, {LIT}\]", JS):
        found |= set(m.groups())
    return found


def test_page_is_translated():
    texts = js_texts()
    assert len(texts) > 270
    assert not sorted(texts - WORDS.keys())
    assert {k for k, v in WORDS.items() if holes(k) != holes(v)} == set()


def server_texts():
    """First argument of ChoreError and tr, and title and message of notifications."""
    found = set()
    for file in HERE.glob("*.py"):
        for node in ast.walk(ast.parse(file.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            name = getattr(node.func, "id", getattr(node.func, "attr", ""))
            args = {"ChoreError": node.args[:1], "tr": node.args[1:2], "_send": node.args[1:3]}.get(name, [])
            for arg in args:
                found |= {n.value for n in ast.walk(arg) if isinstance(n, ast.Constant) and isinstance(n.value, str)}
    return {t for t in found if re.sub(r"{\w+}", "", t).strip(" :,") and t not in ("starts", "text", "value")}


def test_server_is_translated():
    texts = server_texts()
    assert len(texts) > 45
    assert not sorted(texts - DA.keys())
    assert {k for k, v in DA.items() if holes(k) != holes(v)} == set()


def test_home_assistant_texts_match():
    def keys(node, path=""):
        return {p for k, v in node.items() for p in keys(v, f"{path}.{k}")} if isinstance(node, dict) else {path}

    en, da = (json.loads((HERE / "translations" / f"{x}.json").read_text(encoding="utf-8")) for x in ("en", "da"))
    assert keys(en) == keys(da)


def test_language_choice():
    assert tr("da-DK", "Approve") == "Godkend" and tr("sv", "Approve") == "Approve" and tr(None, "Approve") == "Approve"
    assert month_name("da", "2026-05") == "Maj" and month_name("en", "2026-05") == "May"
    assert number("da", 12.5) == "12,5" and number("en", 10.0) == "10"


def test_looks_match():
    """The page, the server and the setup guide know the same looks, ten in each group."""
    from collections import Counter

    from custom_components.skilling.book import THEMES

    page = re.findall(r"(\w+): \['(\w+)', '", re.search(r"const LOOKS = {(.*?)};", JS, re.S).group(1))
    scenes = re.findall(r"^  (\w+): \(", re.search(r"const SCENES = {(.*?)^};", JS, re.S | re.M).group(1), re.M)
    guide = json.loads((HERE / "translations" / "en.json").read_text(encoding="utf-8"))["selector"]["look"]["options"]
    assert {k for k, _ in page} == set(THEMES) == set(guide) == {*scenes, "clean"}
    assert set(Counter(g for _, g in page).values()) == {10}


def test_ids_are_escaped():
    """What ends up in the page's attributes comes from the server or the address bar, so it goes through esc()."""
    bare = re.findall(r' (?:data-(?:key|id|p|v|k|path)|lang)="[^"$\n]*\$\{(?!esc\()[^}]*\}', JS)
    assert not bare, bare
