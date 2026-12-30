# Skilling

Chores, rewards and pocket money for the whole family, as its own page in Home Assistant.

- **Chores** once, every day, on certain days, monthly or every few days
- **Time slots**: morning, afternoon, evening or your own times, with the time left, and a reminder when it starts and 15 minutes before it ends
- **Open or assigned**: up for grabs, one person, taking turns, or everyone their own
- **Worth something**: money in your own currency, or HA Coins (call them what you like)
- **A bank for each person**, drawn as a jar that fills with a coin for every chore
- **Month end**: the month is added up and shown to the parents, who pay with one tap
- **Five looks**: small kids, bigger kids, teen, adult and clean, each in light and dark
- **English and Danish**, following each person's Home Assistant language, and you can add your own
- Approval by a parent, undo, streaks, levels, savings goals, a reward shop, notifications and a daily reminder

![Small kids, bigger kids, teen and parents](https://raw.githubusercontent.com/TheRealBatBro/HA-Skilling/main/docs/looks.png)

![Dashboard cards](https://raw.githubusercontent.com/TheRealBatBro/HA-Skilling/main/docs/cards.png)

![A shared screen for the whole family](https://raw.githubusercontent.com/TheRealBatBro/HA-Skilling/main/docs/wall.png)

## Install

1. In the Home Assistant Marketplace (or HACS), choose to add a custom repository, enter `https://github.com/TheRealBatBro/HA-Skilling` with type *Integration*, and download it.

   [![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=TheRealBatBro&repository=HA-Skilling&category=integration)

   Or copy `custom_components/skilling` to your `config/custom_components`.
2. Restart Home Assistant.
3. **Settings → Devices & services → Add integration → Skilling**.
4. Open **Skilling** in the sidebar and choose who's in the family.

People come from Home Assistant (**Settings → People**). A person needs a Home Assistant user to have their own view.

## Who can do what

| Role | Can |
|---|---|
| Parent | Everything: add and approve chores, give bonuses, pay out, change settings. A chore a parent ticks off is approved at once |
| Child | Finish their own and open chores, undo until it's approved, save for a goal, buy rewards, change their look |
| Shared screen | A tablet on the wall: tick off chores for anyone (it asks who did it). It can't approve or spend |

These rules are checked by Home Assistant itself, not only hidden on the page. Balances are also sensors, so everyone with a Home Assistant login can see them.

## Links

| Link | Opens |
|---|---|
| `/skilling` | Today |
| `/skilling/today/all` | Everyone, for a shared screen |
| `/skilling/today/emma` | One person (`person.emma`) |
| `/skilling/bank`, `/skilling/bank/emma` | The bank |
| `/skilling/family` | Approvals, payments and this month |
| `/skilling/manage` | Chores, people, rewards and settings |

## Cards

Add them from the card picker; no resource needs to be added.

| Card | Shows |
|---|---|
| `custom:skilling-today-card` | One person's list, with a tick for each. Options `person`, `look`, `show_open` |
| `custom:skilling-bank-card` | The jar, the bank and the savings goal. Options `person`, `look` |
| `custom:skilling-open-card` | Chores up for grabs. Option `look` |
| `custom:skilling-family-card` | How far everyone is today. Option `look` |
| `custom:skilling-approve-card` | What a parent needs to approve or pay. Hidden for everyone else |

Without `person`, a card shows whoever is looking. `look` is `tots`, `kids`, `teen`, `adult` or `clean`.

## Languages

Each person sees Skilling in the language of their own Home Assistant profile, and gets notifications in it too. English and Danish are included.

To add a language, or change a text: **Manage → Languages**. Pick a language and fill in what you like; it's saved as you go, and the rest stays in English. **Share with others** copies the translation and opens an issue here, so it can be included for everyone. Contributors can also add a file directly, see below.

## Month end

Just after midnight on the 1st, each person's month is added up: money earned, minus what was already paid out or taken back. The parents get a notification (choose where under Manage → People) and see the amounts under Family. **Mark as paid** takes the money out of the bank. Coins stay until they're spent in the reward shop, or exchanged for money if you've set what a coin is worth.

## For automations

- Sensors: `sensor.skilling_<person>_money`, `_coins` and `_left` (with streak and the list as attributes), `sensor.skilling_open`, `sensor.skilling_waiting`
- Actions: `skilling.add_chore`, `complete_chore`, `approve_chore`, `give_bonus`
- Event `skilling_event` with `type`: `assigned`, `pending`, `completed`, `approved`, `rejected`, `adjusted`, `redeemed`, `paid`, `statement`

```yaml
# The washing machine is done: put a chore on the list
triggers:
  - trigger: state
    entity_id: sensor.washer_current_status
    to: end
actions:
  - action: skilling.add_chore
    data: {title: Hang up the laundry, icon: mdi:washing-machine, value: 5, unit: money}
```

## Contributing a translation

Copy `custom_components/skilling/frontend/da.json` to your language code, translate the right-hand side, keep the words in `{braces}`, and add the code to `LANGS` in `skilling.js`. Home Assistant's own texts are in `translations/`, and notifications in `texts.py`. Or just use **Share with others** and paste.

## Development

`docker build` an image with `requirements_test.txt` plus the matching `home-assistant-frontend`, then `pytest -q`. `book.py` holds every rule and has no Home Assistant imports. `frontend/skilling.js` is plain JavaScript without a build step.

Fonts: Fredoka and Google Sans Flex, SIL Open Font License 1.1 (`frontend/FONTS-LICENSE.txt`).
