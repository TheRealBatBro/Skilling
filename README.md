<p align="center"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/hero.webp" alt="Skilling: chores, rewards and pocket money for the whole family, in Home Assistant"></p>

<p align="center">
<a href="https://github.com/TheRealBatBro/Skilling/releases"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FTheRealBatBro%2FSkilling%2Fmain%2Fcustom_components%2Fskilling%2Fmanifest.json&query=%24.version&style=for-the-badge&label=version&color=0B7C86&labelColor=0C2A44" alt="Version"></a>
<a href="https://github.com/TheRealBatBro/Skilling/releases"><img src="https://img.shields.io/github/downloads/TheRealBatBro/Skilling/total?style=for-the-badge&label=downloads&color=5B8DEF&labelColor=0C2A44" alt="Downloads"></a>
<a href="#install"><img src="https://img.shields.io/badge/Marketplace-official%20list-2E9E6B?style=for-the-badge&labelColor=0C2A44" alt="In the official Marketplace list"></a>
<img src="https://img.shields.io/badge/Home%20Assistant-2026.10+-3AA3EE?style=for-the-badge&labelColor=0C2A44" alt="Home Assistant 2026.10 or newer">
<img src="https://img.shields.io/badge/languages-English%20%7C%20Dansk-F59A0B?style=for-the-badge&labelColor=0C2A44" alt="English and Danish">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-F2605A?style=for-the-badge&labelColor=0C2A44" alt="MIT license"></a>
</p>

<table><tr>
<td width="300"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/demo.webp" width="280" alt="A chore is ticked off and a coin drops into the jar"></td>
<td>

### Tick it off, and a coin drops in the jar

Skilling gives your family its own page in Home Assistant. Every finished chore is worth something, and it lands in a jar that fills up through the month.

1. **Add a chore** and say what it's worth
2. **Someone finishes it.** If it was up for grabs, it's theirs, and so is the money
3. **A parent approves**, on the page or straight from the notification
4. **On the 1st** the parents see what everyone earned, and mark it as paid

**[Install it](#install)** from the Home Assistant Marketplace in a few minutes. Everything stays in your own Home Assistant.

</td></tr></table>

## What it does

<table>
<tr><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/repeat.png" width="48" alt=""><br><b>Any kind of chore</b><br><sub>Once, daily, on certain days, monthly or every few days. For one person, in turns, one each, or up for grabs</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/clock-outline.png" width="48" alt=""><br><b>Time slots</b><br><sub>Morning, afternoon, evening or your own times, with the time left and a reminder before it ends</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/hand-coin.png" width="48" alt=""><br><b>Money or coins</b><br><sub>Your own currency, or coins to spend in a reward shop you fill yourself</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/piggy-bank.png" width="48" alt=""><br><b>A private bank each</b><br><sub>A jar that gets a coin for every chore. Only its owner and the parents can see it</sub></td></tr>
<tr><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/shield-check.png" width="48" alt=""><br><b>Parents decide</b><br><sub>Approve chores from the phone, and choose what children can see and do</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/bell-ring.png" width="48" alt=""><br><b>Month end</b><br><sub>The month is added up and sent to the parents, who pay with one tap</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/fire.png" width="48" alt=""><br><b>Worth coming back to</b><br><sub>Levels, days in a row, savings goals and a little party when the list is empty</sub></td><td width="25%" align="center" valign="top"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/icons/translate.png" width="48" alt=""><br><b>Your language</b><br><sub>English and Danish, following each person's profile. Add your own from the page</sub></td></tr>
</table>

## 50 looks, from preschool to parents

Ten for each age, in light and dark, with scenery that moves and coins of their own. Everyone picks theirs from live previews. Small kids get big pictures and big buttons; adults get a list.

<p align="center"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/looks.webp" alt="The 50 looks, ten for each age: among them Dino valley and Penguin party for small kids, Pirates and Ninja cats for bigger kids, Lo-fi cat and Capybara spa for teens, Laundry day and Lighthouse for adults, and clean ones in soft colours like Sage, Clay and Plum"></p>

## On the kitchen wall

Give a tablet the role *Shared screen* and open `/skilling/today/all`. Tap a chore, tap who did it. It can't approve, spend, or see anyone's private bank.

<p align="center"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/wall.webp" alt="Everyone's chores on a shared tablet"></p>

## On your dashboards

Six cards, ready in the card picker. No resources to add.

<p align="center"><img src="https://raw.githubusercontent.com/TheRealBatBro/Skilling/main/docs/cards.webp" alt="Skilling cards on a dashboard"></p>

| Card | Shows |
|---|---|
| **The whole app** `custom:skilling-app-card` | Every page, with its own menu. Options `page` (`today`, `bank`, `family` or `manage`) and `height` |
| **My list** `custom:skilling-today-card` | One person's chores for today. Options `person`, `look`, `show_open` |
| **Savings jar** `custom:skilling-bank-card` | The jar, the bank and the goal. Options `person`, `look` |
| **Up for grabs** `custom:skilling-open-card` | Chores anyone can take. Option `look` |
| **The family** `custom:skilling-family-card` | How far everyone is today. Option `look` |
| **To approve** `custom:skilling-approve-card` | What a parent needs to approve or pay. Hidden for everyone else |

Without `person`, a card shows whoever is looking. `look` is `tots`, `kids`, `teen`, `adult` or `clean`.

**Kiosk mode:** the whole app keeps people on the dashboard, while the other cards open the Skilling page when you tap a name or a jar. Put it in a pop-up, here with Bubble Card, and open it with a button that goes to `#skilling`:

```yaml
type: custom:bubble-card
card_type: pop-up
hash: "#skilling"
cards:
  - type: custom:skilling-app-card
```

## Install

[![Open Skilling in your Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=TheRealBatBro&repository=Skilling&category=integration)

Skilling is in the official list of the Home Assistant Marketplace (and HACS), so there's no custom repository to add.

1. Search for **Skilling** in the Marketplace and download it. The button above takes you straight there.
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration → Skilling**.
4. A guide takes you through every setting: money or coins, who's in the family, their looks and phones, and who can do what. Run it again at any time with **Reconfigure** on the integration.
5. Open **Skilling** in the sidebar and add the first chore.

Can't find it? Your list may be a few hours old. Restart Home Assistant to fetch a new one.

People come from **Settings → People** in Home Assistant. A person needs a Home Assistant user to have their own view.

### Versions and betas

Versions are written like Home Assistant's own: `0.2.0` is a finished version, and `0.3.0b1` a beta of the next one. Betas are only offered if you turn on pre-releases for Skilling in the Marketplace. Take a backup before you try one. [What's new in each version](CHANGELOG.md)

To install by hand, copy `custom_components/skilling` to `config/custom_components` and continue from step 2.

## Make it yours

Everything is under **Manage → Settings**, and only parents can open it.

| | You choose |
|---|---|
| **Money or coins** | Which of them the family uses and what it's called, what a new chore starts at, and whether parents have a bank too (off from the start). Switch at any time: everything is changed over, so everyone keeps what they have |
| **Approval** | Whether parents approve what children finish: for everyone, for some of the children, or not at all |
| **Being paid early** | Whether children can ask to be paid before the month ends, for everyone or child by child |
| **Who can see what** | Private banks (on from the start), whether children see how the others are doing, and sensors of the balances (off from the start) |
| **What children can do** | Choose a look, undo, finish early, save for a goal, buy rewards, save an open chore for later, and how many open chores they can take |
| **Time and late chores** | Late chores pay everything, half or nothing; what happens to chores that weren't done; reminders |
| **Notifications** | Each kind on or off |
| **Fun and motion** | Levels, days in a row, ranking, celebrations and moving backgrounds |

Each person also has a role, a look, a phone for notifications, fixed monthly pocket money, and their own choice of approval and of asking to be paid early.

| Role | Can |
|---|---|
| **Parent** | Everything. A chore a parent ticks off is approved at once |
| **Child** | Finish their own and open chores, and what you've allowed above |
| **Shared screen** | Tick off chores for anyone |

Home Assistant itself checks these rules. When banks are private, other people's balances and history are never sent to a child's screen.

<details>
<summary><b>How the month end works</b></summary>
<br>

Just after midnight on the 1st, each person's month is added up: money earned and fixed pocket money, minus what was already paid out or taken back. The parents get a notification and see the amounts under **Family**. **Mark as paid** takes the money out of the bank. Children can ask for some of it earlier with **Ask to be paid** in their bank, and a parent answers. If the family uses coins, nothing is paid out: the parents see what everyone earned, and the coins stay until they're spent in the reward shop.

</details>

<details>
<summary><b>Links to each page</b></summary>
<br>

| Link | Opens |
|---|---|
| `/skilling` | Today |
| `/skilling/today/all` | Everyone, for a shared screen |
| `/skilling/today/emma` | One person (`person.emma`) |
| `/skilling/bank`, `/skilling/bank/emma` | The bank |
| `/skilling/family` | Approvals, payments and this month |
| `/skilling/manage` | Chores, people, rewards and settings |

</details>

<details>
<summary><b>Sensors, actions and automations</b></summary>
<br>

- `sensor.skilling_<person>_left`, with days in a row and the list as attributes, `sensor.skilling_open` and `sensor.skilling_waiting`
- `sensor.skilling_<person>_bank`, when you turn on sensors of the balances. Everyone who can sign in to Home Assistant can read them
- Actions `skilling.add_chore`, `complete_chore`, `approve_chore` and `give_bonus`
- Event `skilling_event` with `type`: `assigned`, `pending`, `completed`, `approved`, `rejected`, `adjusted`, `redeemed`, `payout_asked`, `payout_declined`, `payout_cancelled`, `paid` or `statement`

```yaml
# The washing machine is done: put a chore on the list
triggers:
  - trigger: state
    entity_id: sensor.washer_current_status
    to: end
actions:
  - action: skilling.add_chore
    data: {title: Hang up the laundry, icon: mdi:washing-machine, value: 5}
```

</details>

## Translate it

Open **Manage → Languages**, pick a language and start writing. It's saved as you go, and everyone who uses Home Assistant in that language sees it at once. **Share with others** copies the translation and opens an issue here, so it can be included for everyone.

<details>
<summary><b>Contribute a translation as a file</b></summary>
<br>

Copy `custom_components/skilling/frontend/da.json` to your language code, translate the right-hand side, keep the words in `{braces}`, and add the code to `LANGS` in `skilling.js`. Home Assistant's own texts are in `translations/`, and notifications in `texts.py`. Or just use **Share with others** and paste.

</details>

## Good to know

Found a bug or have an idea? [Open an issue](https://github.com/TheRealBatBro/Skilling/issues).

<details>
<summary><b>For developers</b></summary>
<br>

`custom_components/skilling/book.py` holds every rule and has no Home Assistant imports. `frontend/skilling.js` is plain JavaScript without a build step. Install `requirements_test.txt` and the matching `home-assistant-frontend`, then run `pytest -q`.

</details>

## Thanks

Thanks to [@frenck](https://github.com/frenck) for reviewing Skilling for the Marketplace, and for the findings that made it safer and better behaved on dashboards.

<sub>Fonts: Fredoka and Google Sans Flex, SIL Open Font License 1.1. Icons: Material Design Icons, Apache License 2.0.</sub>
