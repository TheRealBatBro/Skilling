"""Texts that come from the server: errors, notifications and names. English is the key."""
from __future__ import annotations

import re
from typing import Any

DA: dict[str, str] = {
    # errors
    "Choose who this is for": "Vælg, hvem det er til",
    "That chore is no longer on the list": "Pligten er ikke længere på listen",
    "Unknown role or theme": "Ukendt rolle eller stil",
    "Someone has to be the parent. Make another person a parent first": "Der skal være en forælder. Gør først en anden til forælder",
    "Give the chore a name": "Giv pligten et navn",
    "The value can't be negative": "Værdien kan ikke være negativ",
    "Unknown choice": "Ukendt valg",
    "Choose who should do it, or leave it open for anyone": "Vælg, hvem der skal gøre det, eller lad den være åben for alle",
    "Choose at least one day of the week": "Vælg mindst én ugedag",
    "Repeat at least every 1 day": "Gentag mindst hver dag",
    "The time slot has to end after it starts": "Tidsrummet skal slutte, efter at det er begyndt",
    "That chore is already gone": "Pligten er allerede væk",
    "That chore isn't up for grabs": "Den pligt er ikke ledig",
    "Someone else already took that one": "Den har en anden allerede taget",
    "That chore is meant for someone else": "Den pligt er til en anden",
    "That chore is already done": "Den pligt er allerede klaret",
    "That chore isn't waiting for approval": "Den pligt venter ikke på godkendelse",
    "Only a finished chore can be undone": "Kun en klaret pligt kan fortrydes",
    "Enter an amount": "Skriv et beløb",
    "Parents have no bank here. It can be turned on under Settings": "Forældre har ingen bank her. Det kan slås til under Indstillinger",
    "There isn't that much money in the bank": "Så mange penge er der ikke i banken",
    "Coins aren't paid out. They can be spent in the reward shop": "Mønter bliver ikke udbetalt. De kan bruges i belønningsbutikken",
    "That has already been answered": "Det er der allerede svaret på",
    "Write what one coin is worth, so everyone keeps what they have": "Skriv, hvad én mønt er værd, så alle beholder det, de har",
    "Give the reward a name and a price": "Giv belønningen et navn og en pris",
    "That reward is no longer in the shop": "Den belønning er ikke længere i butikken",
    "You need {missing} more": "Du mangler {missing}",
    "That month is already paid": "Den måned er allerede betalt",
    "That month isn't in the book": "Den måned findes ikke i bogen",
    "Only a parent can do that": "Det kan kun en forælder",
    "It's already approved. Ask a parent to undo it": "Den er allerede godkendt. Bed en forælder om at fortryde den",
    "You aren't part of the family here yet. Ask a parent to add you": "Du er ikke med i familien her endnu. Bed en forælder om at tilføje dig",
    "You can only do that for yourself": "Det kan du kun gøre for dig selv",
    "Unknown action": "Ukendt handling",
    "Check what you entered: {field}": "Tjek det, du har skrevet: {field}",
    "Unknown text: {text}": "Ukendt tekst: {text}",
    "Keep the words in braces as they are: {text}": "Lad ordene i krøllede parenteser stå: {text}",
    "Choose at least one parent": "Vælg mindst én forælder",
    "Skilling isn't set up yet": "Skilling er ikke sat op endnu",
    "There is no chore called “{title}” to do that with right now": "Der er ingen pligt, der hedder “{title}”, som det kan gøres med lige nu",
    "coins": "mønter",
    # notifications
    "{name} finished a chore": "{name} har klaret en pligt",
    "{title}, worth {value}": "{title}, værd {value}",
    "Approve": "Godkend",
    "Chore approved": "Pligt godkendt",
    "{title}: {value} is in your bank": "{title}: {value} er i din bank",
    "Almost there": "Næsten i mål",
    "{title} needs another go": "{title} skal have en tur til",
    "New chore": "Ny pligt",
    "You got a bonus": "Du har fået en bonus",
    "{value} for {reason}": "{value} for {reason}",
    "{name} would like to be paid": "{name} vil gerne have udbetalt",
    "{value} now, before the month ends": "{value} nu, før måneden slutter",
    "Not paid out this time": "Ikke udbetalt denne gang",
    "Your {value} are still safe in the bank": "Dine {value} står stadig trygt i banken",
    "You've been paid": "Du har fået udbetalt",
    "{value} from your bank": "{value} fra din bank",
    "{name} picked a reward": "{name} har valgt en belønning",
    "{title} for {value}": "{title} for {value}",
    "{month} is ready to pay": "{month} er klar til at blive betalt",
    "{month} is over": "{month} er slut",
    "{name}: {value} for {count} chores": "{name}: {value} for {count} pligter",
    "One chore left today": "Én pligt tilbage i dag",
    "{count} chores left today": "{count} pligter tilbage i dag",
    "It's time": "Så er det nu",
    "{title}, before {time}": "{title}, inden {time}",
    "{n} minutes left": "{n} minutter tilbage",
    "No more open chores today. {n} a day is the most": "Ikke flere ledige pligter i dag. {n} om dagen er det højeste",
    "Finish one you already saved first. {n} at a time is the most": "Gør en af dem, du har gemt, færdig først. {n} ad gangen er det højeste",
    "A parent has turned that off": "Det har en forælder slået fra",
    "It's too early for that one": "Det er for tidligt til den",
    "Test from Skilling": "Test fra Skilling",
    "Notifications work": "Notifikationer virker",
}
DA_MONTHS = ("Januar", "Februar", "Marts", "April", "Maj", "Juni", "Juli", "August", "September", "Oktober", "November", "December")
EN_MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


HOLE = re.compile(r"{(\w+)}")


def base(language: str | None) -> str:
    """da-DK and da share one translation."""
    return (language or "en").lower().split("-")[0]


def fill(text: str, values: dict[str, Any]) -> str:
    """Put values in their places. Nothing but plain names counts, since people write these texts."""
    return HOLE.sub(lambda m: str(values.get(m[1], "")), text)


def fits(key: str, text: str) -> bool:
    """A translation keeps the same places as the original, and no other braces."""
    return sorted(set(HOLE.findall(key))) == sorted(set(HOLE.findall(text))) and not re.search(r"[{}]", HOLE.sub("", text))


def is_danish(language: str | None) -> bool:
    return (language or "").lower().split("-")[0] == "da"


def tr(language: str | None, text: str, words: dict[str, dict[str, str]] | None = None, /, **values: Any) -> str:
    """The text in this language: the family's own translation, the built-in one, or English."""
    own = (words or {}).get(base(language), {}).get(text)
    if own or is_danish(language):
        text = own or DA.get(text, text)
    return fill(text, values) if values else text


def month_name(language: str | None, month: str) -> str:
    return (DA_MONTHS if is_danish(language) else EN_MONTHS)[int(month[5:7]) - 1]


def number(language: str | None, value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return text.replace(".", ",") if is_danish(language) else text
