# Changelog

Versions follow Home Assistant's own way of writing them: `0.2.0b0` is the first beta of 0.2.0, `0.2.0b1` the next, and `0.2.0` the finished version.

## 0.3.3

- Skilling is in the official list of the Home Assistant Marketplace: search for it and download it, with no custom repository to add. The instructions now say so
- Nothing else has changed in Skilling itself

## 0.3.2

- Security: a reward could be saved with an id of the caller's own making, and that id was put into the page as it was. A parent who isn't an administrator could use it to run a script in the browser of anyone who opened the page. Rewards now only get ids that Skilling makes, ids saved before are replaced, and the page escapes every id
- The dashboard cards no longer reload the dashboard by themselves after an update. They show a notice with a Reload button, and nothing happens until someone selects it. Skilling's own page still loads the new version by itself
- Dashboard cards keep up when Skilling is reloaded under Devices & services. Before, they stood still until the dashboard was opened again
- When a wish to be paid falls away, because the month ended, the money was spent or the person left, the parents' notification goes away too
- A chore saved with the same person twice only gives one chore

## 0.3.1

- The whole app as a card now fits the screen on a phone held sideways, also in a pop-up
- With large text, the tabs on Manage become two rows, so none of them is hidden
- The longest names of looks are no longer cut on the narrowest phones

## 0.3.0

- Children can ask to be paid before the month ends, from their bank. The parents get a notification and answer under Family or in the child's bank: Paid, or Not now. Turn it off for everyone or for one child in Manage, Settings, Being paid early
- Approval has its own place in Manage, Settings: turn it off for the whole family, or choose which children's chores a parent approves. It's also on each person, and in the setup guide
- Made for more sizes of phones: a phone held sideways gets the compact pages with the menu at the side, and on small phones and with large text, names, tabs and buttons are no longer cut or broken in two
- A child whose chores don't need approval can undo them, without asking a parent
- `skilling_event` has three new types: `payout_asked`, `payout_declined` and `payout_cancelled`

## 0.2.2

- In the card with the whole app, buttons at the bottom of a sheet, such as Done and Save, are no longer behind the phone's own buttons
- The card fits the room there is in a pop-up, so its menu and messages, such as the one with Undo, are always on the screen

## 0.2.1

- In the card with the whole app, what floats up in the scenery keeps to the height of the card
- Each version now comes as one file, so GitHub can count the downloads

## 0.2.0

The first finished version. The betas below tell the whole story; in short:

- A page for the whole family: today, a savings bank, the family and everything a parent needs to manage
- Chores for anyone, for one person, in turns or one each, once or repeating, with time slots, reminders and approval
- Money **or** coins, with a jar for each person, goals, a reward shop and the month added up for the parents
- Private banks, and settings for what children can see and do
- 50 moving looks, ten for each age, in light and dark
- Six dashboard cards, one of them with the whole app, for a pop-up or a dashboard in kiosk mode
- A setup guide, English and Danish, and a page to add your own language

If you followed the betas, there's nothing to do. From now on, betas are pre-releases, only offered to those who turn them on.

## 0.2.0b7

- A card with the whole app, `custom:skilling-app-card`: every page, with its own menu. Put it in a pop-up on a dashboard in kiosk mode, and nobody needs the rest of Home Assistant to get to Skilling
- On a dashboard you had scrolled down, a card's pop-up could open partly outside the screen. It now always opens in view

## 0.2.0b6

- 35 new looks, so there are ten for each age, all with moving scenery in light and dark
- The clean looks come in soft colours too: Sage, Mist, Dusty rose, Lavender, Clay, Butter and Plum
- Choosing a look shows one age at a time
- Parents no longer have a bank: they do chores without being paid for them. Turn it on in Manage, Settings, Money or coins, or in the setup guide. What was in a parent's bank is kept, and comes back when it's turned on
- Undoing a chore takes back exactly what it paid

## 0.2.0b5

- After an update, pages that are already open load the new version by themselves, once nobody is in the middle of something
- Open pages come back by themselves when Home Assistant restarts, also when Skilling starts late
- Looks no longer grow for a moment when you choose one
- Everything on a page slides in when you open it, also the What's new button

## 0.2.0b4

- On a phone, the tabs on Manage, the people on Everyone and the folded headings slide in like the rest of the page

## 0.2.0b3

- On a phone, the menu is no longer behind the phone's own buttons
- Much less scrolling on a phone: Manage has tabs, people and finished chores fold, the bank starts with the latest history, and everything is tighter
- On a phone, the + is in the menu, so it no longer covers a chore

## 0.2.0b2

- Coins are simply called coins, in each person's language, unless you give them a name of your own

## 0.2.0b1

- **15 looks**, three for each age, with moving scenery, their own coins and live previews when you choose
- **Money or coins, not both.** The family picks one, and each person has one balance. A bank that had both is joined into one, using what a coin was worth, or 1 to 1 if that wasn't set. You can still switch later, and everyone keeps what they have
- **A setup guide** when you add Skilling, through every setting. Run it again with **Reconfigure** on the integration
- **What's new** at the top of Manage
- Coins stay inside the jar

If you use Skilling in automations: `unit` is gone from `skilling.add_chore` and `skilling.give_bonus`, and the sensors `_money` and `_coins` are now one, `sensor.skilling_<person>_bank`.

## 0.2.0b0

The first public beta. Please [tell what doesn't work](https://github.com/TheRealBatBro/Skilling/issues).

- The Skilling page with today, bank, family and manage, and links to each
- Chores for anyone, one person, in turns or one each; once or repeating; with an optional time slot
- Money and coins, a savings jar for each person, goals, a reward shop and monthly pocket money
- Private banks: only the owner and the parents can see a balance
- Settings for money, privacy, what children can do, late chores, notifications and motion, only for parents
- Fixed monthly pocket money, and trusted people who skip approval
- Approval, undo, streaks, levels, reminders and notifications
- Five looks, five dashboard cards, sensors and actions
- English and Danish, and a page to add your own language
