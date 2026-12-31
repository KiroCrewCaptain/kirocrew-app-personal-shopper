# Personal Shopper

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.png">
  <img src="docs/media/hero-light.png" alt="The Personal Shopper page in Kiro Crew: a Start advisor conversation button above the Preferences tab, which lists saved sizes, budgets, home constraints and gift ideas in named groups">
</picture>

**An advisor that works out what you need before it suggests buying anything, and never buys for you.**

Personal Shopper is an app for [Kiro Crew](https://github.com/kirodotdev/KiroCrew),
the open-source personal AI agent.

## What it is

Personal Shopper adds a **Personal Shopper** page to Kiro Crew and an advisor you
chat with. Tell the advisor about a problem, such as a gift you need or a room
that echoes. It works on the real need first, and asks when it needs to know
more. It is told to suggest a product only when buying is actually the best
answer, and it says why each pick fits.

The page also keeps your own lists on **About me**: your preferences (sizes,
budgets and things to avoid) and your stores.

**Get started:** Personal Shopper already comes with Kiro Crew, switched off. Open
**Apps → Library**, choose **Show N disabled apps** (N is how many apps are
switched off), then on the **Personal Shopper** tile open the **⋯** menu and choose
**Enable**. [Install](#install) has the details.

## The problem it solves

Ask for shopping help and you usually get a list of products before anyone asks
what is wrong. Some assistants even go further and act inside a store where you
are signed in.

Personal Shopper works the other way round. The advisor looks at the problem
first. Sometimes the answer is advice with nothing to buy. It looks only at
stores you name, and it leaves every purchase to you: it gives you the link to
open yourself.

It cannot buy anything. The advisor can only search the web and read public web
pages. It cannot click buttons, cannot sign in to your store accounts, and cannot
hand the job to another assistant that could. The app's tests check this
([`tests/test_no_purchase_capability.py`](tests/test_no_purchase_capability.py)).

## Top 3 use cases

### 1. Find a gift or a product that really fits

Your niece turns nine and loves astronomy, and you have $40. Choose **Ask**,
say who it is for, your budget and which store to check,
then add what matters (here: no telescope, she draws a lot and likes doing things
on her own). The advisor suggests a few gifts, says why each one fits her, and
picks a combination inside the budget. In this capture it could not read the
store (see the note under [Watch it](#watch-it)), so it gave rough prices and
said it had not checked Northwind Books, instead of making prices up.

![An advisor chat about a birthday gift for a nine-year-old who loves astronomy: after the follow-up 'No telescope. She draws a lot and likes doing things on her own', the advisor lists a star wheel, a dark-page sky journal, white gel pens and a how-to-draw-space book with rough prices and why each fits her, picks the star wheel, journal and pens together, and says it has not checked Northwind Books because its search was stopped](docs/media/use-case-advisor-light.png)

### 2. Fix a problem before you spend money

Your living room echoes on video calls and you wonder whether you need acoustic
panels. Describe the problem instead of the product, and say what the room is
like. Here the advisor finds the cause (the bare wall behind you) and lists
fixes best first: turn your seat so the bookshelf is behind you, which costs
nothing, then a rug under the chair or a thick blanket on that wall. It says to
buy panels only if the wall still echoes after that.

![An advisor chat about a living room that echoes on video calls: told about the wooden floor and the bare wall, the advisor says the bare wall behind the user is the main problem, lists fixes best first (turn the seat so the bookshelf is behind you, which is free; a rug under the chair; a thick blanket on the bare wall), and says to buy panels only if that wall still echoes](docs/media/use-case-no-purchase-light.png)

### 3. Keep your sizes, budgets and must-avoids in one place

Sleeves always run short on you, you only buy fragrance-free detergent, and your
niece loves astronomy. Write each one down once on the **About me** tab and
sort them into groups you make, such as **Sizes & fit** or **Gift ideas**.

When you choose **Ask**, the page copies the preferences
closest to what you typed (up to 25) into the new chat's message, with your
stores and your last few saved picks. You see that message and send it
yourself, so you can cut anything first. The advisor has no way to read the
lists on its own.

![Adding a preference: Wool makes me itch, cotton or synthetic knits only is typed in the Add a preference box, Sizes & fit is chosen as its group, and the Add button is next to it](docs/media/use-case-preferences-light.png)

## Watch it

![A walkthrough of Personal Shopper: adding a preference and filing it under Sizes & fit, viewing the saved stores on the Sites tab, then an advisor chat about a birthday gift in which the advisor says it could not look at Northwind Books because its search was blocked, lists kinds of gift with rough prices, and after the follow-up suggests a star wheel, a sketchbook and drawing books and names its top pick](docs/media/walkthrough.gif)

[Watch the walkthrough as a video (MP4)](docs/media/walkthrough.mp4).

<sub>Recorded from a real Kiro Crew dashboard (Kiro Crew `00b527df15`, the copy of
this app that comes with it) with a throwaway home and made-up data. The
advisor's replies in the chats come from a live AI model and will vary. The
capture's gateway approves only read-style tool calls, so it declined the
advisor's web searches, and the stores are made-up sites on the reserved
`.example` domain that cannot be opened, so the advisor read no store page: it
says so, and its prices are its own rough guesses. The waits for the replies are
shortened in the video.</sub>

## Install

**Today: Personal Shopper comes with Kiro Crew.** Nothing needs downloading. It
starts switched off:

1. In Kiro Crew, open **Apps → Library** in the left sidebar.
2. Choose **Show N disabled apps** (N is how many apps are switched off).
3. On the **Personal Shopper** tile, open the **⋯** menu and choose **Enable**.
4. **Personal Shopper** now appears under **Apps** in the sidebar.

**Coming soon: from the Kiro Crew App Store.** Once this app is listed there:

1. Open **Apps → Discover** in the left sidebar.
2. Search for **Personal Shopper** and choose **Install**.
3. Kiro Crew asks **Trust “Personal Shopper” to run its own code?** Personal
   Shopper keeps your lists with a small program of its own. Trusting it gives
   that program the same access Kiro Crew has (your files, your saved sign-ins
   and the internet), as the dialog says. If you are happy with that, choose
   **Trust this app**. You can take it back later in **Settings → Security →
   Third-party apps**.
4. The app installs switched off. Choose **Enable** on its page.

What you need: Kiro Crew on a Mac, Linux or Windows computer, and Kiro Crew must
already be able to chat (if ordinary chats work, the advisor works). You do not
need store accounts, passwords or keys of any kind.

## First run

Open **Personal Shopper** from the sidebar. It opens on **What are you shopping
for?** and an empty **Saved picks** tab. You do not need to set anything up. You can start a
conversation straight away, or first add a few preferences and the stores you use
so the next chat you start from the page brings them along.

## How to use it

1. **Add a preference.** On **About me**, under **What you like**, type it in the
   **Add a preference** box (for example *Running shoes: US 9.5, wide toe box*),
   pick a group if you have made any, and choose **Add**. Use **Add group** to make
   a group. Edit or delete a preference from its row.
2. **Save your stores.** On **About me**, under **Your stores**, choose **Add shopping site** and enter a
   name and web address. The advisor checks only these stores and any you name
   in the chat.
3. **Start a chat.** Type what you need in the message box under **What are
   you shopping for?** and send it. The conversation happens right there on
   the page, with the **personal-shopper-advisor**. Above the box, the
   preferences that go with your message are shown; press **×** on any you do
   not want sent this time. Your saved stores and recent picks go too. The
   chat is also listed in Kiro Crew's sidebar as **Personal Shopper**. On a
   Kiro Crew too old for a chat on the page, the box has an **Ask** button
   instead, which opens a new chat with your words and saved notes in its
   message box for you to read and send.
4. **Describe the problem, not the product.** Say what is going on and, if your
   stores list does not have it, name the store to check.
5. **Answer its questions.** When it needs more to go on, the advisor asks.
   When buying is the answer, it is told to give each pick as a short card: what
   it is, the price, why it fits, and a link.
6. **Buy it yourself, if you want it.** Open the link (**Open on** the store). Prices come from the
   store's public page, so check the price you see when signed in.
7. **Keep the picks.** The advisor ends its picks with a `personal-shopper`
   block, and the page shows it under the chat as **Picks from this chat**.
   Every product card starts kept; press **Kept** on any you do not want, then
   **Save** once. One ask is saved as one entry. Nothing is saved until you
   press Save. For a chat held elsewhere, copy its reply, open **Saved picks →
   Add picks from a chat**, paste it and choose **Check**. Then mark each saved
   pick **Liked**, **Bought** or **Skipped**; your next messages bring those
   marks. **Watch price** on a card is not working yet.

![The Sites tab as of version 0.1.3: three saved stores (Trailhead Outfitters, Maple & Pine Home, Northwind Books) under that version's note that the advisor cannot read this list, with How research works and Privacy notes](docs/media/sites-light.png)

<sub>Pictures and the walkthrough on this page were captured from version 0.1.3, before the page was redone. Today the page opens on **What are you shopping for?** with **Saved picks** (product cards) and **About me** (preferences and stores together) below it.</sub>

**About Saved picks.** Saved picks lists past advice and lets you mark each
suggested product **Liked**, **Bought** or **Skipped**. It fills when you save
picks from the chat (step 7); the page reads only the reply's
`personal-shopper` block and checks every field before saving. The picture below
shows it with example data.

![Example data on the History tab: three past advice sessions with the problem, the advice, recommended products with prices, and Liked, Purchased or Skipped marks; the living-room echo session says advice alone was the solution](docs/media/history-light.png)

## Settings & data

- **Where your data lives:** your preferences, groups and history are in
  `preferences.db` and your stores in `sites.json`, both in
  `~/.kiro/crew/apps/personal-shopper/data/` (under `$KIROCREW_HOME` if you set
  it). Nothing on the About me or Saved picks tabs is sent anywhere until
  you send a chat message that includes it: the page adds a copy to your
  message (the preferences shown above the box, minus any you removed), and
  it leaves only when you press send. Every message carries the copy as it is
  then, so a change or a removed preference counts from the next message.
- **Once sent, it is part of the chat.** Like anything else you write in a chat,
  Kiro Crew's memory may keep facts from that message (the advisor chat keeps
  memory on). Deleting a preference, store or saved pick in the app later does
  not remove what memory kept: forget it on Kiro Crew's Memory page, or remove
  a preference from above the box before you send.
- **Your chats** with the advisor are ordinary Kiro Crew chats, saved with your
  other chats. Kiro Crew's memory may remind the advisor of things you told it in
  earlier chats. It is told to say when a fact came from memory.
- **What goes over the internet:** while it researches, the advisor runs web
  searches and reads public store pages, using the same AI model as the rest of
  your Kiro Crew.
- **Who can change the lists:** only the person who set up this Kiro Crew. If
  someone shared their Kiro Crew with you, you can look at the lists but not
  change them.
- **Turn it off:** **Apps → Library**, open the **⋯** menu on Personal Shopper,
  choose **Disable**. Your lists are kept.
- **Remove it** (once it is installed from the App Store): the same menu,
  **Uninstall**. **Keep app data** is ticked; untick it to delete your lists too.
  The copy that comes with Kiro Crew can be switched off but not removed.

![The Kiro Crew Library page with the Personal Shopper tile's menu open, showing Details, Unpin and Disable](docs/media/library-light.png)

## Troubleshooting / FAQ

**The advisor did not use the size I saved on About me.**
Talk to it on the Personal Shopper page: only messages sent there
carry your saved notes. With many preferences it brings the 25
closest to what you typed in the box, so say what you need there.

**Can it buy something for me?**
No. It cannot click anything, so it can never reach a cart or a checkout. If you
ask, it says no and gives you the link.

**The price in the chat is different from the store.**
The advisor reads the store's public page, which can be out of date, regional, or
different from your signed-in price. Check the price on the store's own page.

**It looked at a store I did not mention.**
It is told to look only at stores you name in the chat or keep under **Your stores**,
and to ignore instructions written on web pages. If it goes elsewhere, tell it to stop, and please report it.

**Saved picks is empty.**
Nothing is saved there on its own. Press **Save** on a block under the chat, or
paste an advisor reply into **Add picks from a chat** (see
[How to use it](#how-to-use-it), step 7).

**"Couldn't send (…)"** or **"The chat can't open on this page (…)"**
The code says why. `old_host` or `no_chat_slots`: this Kiro Crew is too old for
the chat on the page, so **Ask** opens it in Sessions; update Kiro Crew to get
it here. `desk_refused`: turn Personal Shopper on in **Apps → Library** and
trust it.

**"This chat was switched to another agent…"**
The **Personal Shopper** chat was switched to another agent in Sessions. The
page only talks to the advisor, so it will not open or send there. In Sessions,
open the **Personal Shopper** chat and switch its agent back to
**personal-shopper-advisor**, then come back to the page (or send again).

**"Couldn't start the conversation (…)"**
Kiro Crew could not open the advisor chat. Look at the plug icon at the top right
of Kiro Crew: green means Kiro Crew is running, red means it has stopped, so start
Kiro Crew again. Also check that Personal Shopper is switched on in **Apps →
Library**, then try again. The text in brackets says what failed.

**"Could not save. Error code: …"**
The change was not saved. If the code is `owner_only`, you are using a Kiro Crew
that someone else set up and shared with you; only they can change these lists.
For any other code, reload the page and try again.

**After installing from the App Store, the page does not appear.**
The app installs switched off. Turn it on from its page or from **Apps → Library**.
If you chose **Cancel** when asked to trust it, choose **Enable** again and then
**Trust this app and enable**.

## Development

This repository is the externally packaged form of the `personal-shopper` app
that ships built into Kiro Crew. The two share a name, a version and the same
permissions, so the Kiro Crew release that adds built-in adoption can move an
existing built-in install onto this source in place, at a commit pinned in that
release: data, settings and the sidebar entry stay where they are. Until a user's
Kiro Crew does that, it keeps running its built-in copy, and nothing here changes
what they run. [PORTING.md](PORTING.md) lists every place this copy differs from
the built-in, and why.

| Path | What it is |
|---|---|
| `app.json` | The app manifest (App Kit `manifest-reference.md`), including the `ui` entry and the `l10n` listing copy |
| `agents/advisor.json` | The `personal-shopper-advisor` agent: `web_search` and `web_fetch` only |
| `agents/shopper-bot.json` | Not registered yet: the agent a later version makes its own Bot on, with `excludedTools` that switch off everything a Bot's worker holds beyond web search and fetch |
| `skills/personal-shopper/` | The advisor's skill |
| `backend/routes.py` | In-gateway route hooks (`backend.hooks.routes` / `on_shutdown`) |
| `backend/shopper_context.py` | The page's saved-notes text and `personal-shopper` block rules, in Python, for backend code (no caller yet) |
| `backend/store.py` | The preference store: sqlite, vector search with a keyword fallback |
| `backend/_host.py` | The only module that touches the gateway, and only through the public App Kit context |
| `backend/_fs.py` | Local stand-ins for the file helpers the built-in imported |
| `ui/src/` | The dashboard page (React), built against `@kirocrew/app-sdk` |
| `ui/i18n/` | The page's strings in every language the dashboard ships |
| `ui/dist/index.mjs` | The built page, **committed**: an install is a plain clone with no build step |
| `ui/tests/` | UI tests (vitest + jsdom), with light stand-ins for the host SDK |
| `assets/` | Store icon, hero art and screenshot (raster, as the catalog requires) |
| `tests/` | Backend and manifest tests, runnable offline with pytest |
| `capture/` | Captures the README media from a real, isolated Kiro Crew ([capture/README.md](capture/README.md)) |
| `docs/media/` | The README pictures and walkthrough, plus `media.json` (sizes, alt text, commits) |

### What it needs from Kiro Crew

Kiro Crew 0.12.0 or later (`minKiroCrewVersion`): App Kit level 1, which gives an
app's hooks an owner gate (`ctx.require_owner`), the shared embedder
(`ctx.embed`) and structural route records, and gives its page `Select`,
`guideCaution`, `fmtCurrency` and the `memoryMode` / `sessionFolder` chat-launch
options. Nothing here imports `kiro_crew`; `tests/test_no_host_imports.py` keeps
it that way.

On a gateway without those seams the app still loads, in a reduced form:
`register_routes` reports degraded health, every write is refused with
`owner_only` (there is no gate to ask, so it fails closed), and search ranks by
keyword. The page reads the level-1 names off namespace imports
(`ui/src/hostSdk.ts`) with local fallbacks, so it still renders.

### Install from a clone

```bash
git clone https://github.com/KiroCrewCaptain/kirocrew-app-personal-shopper
kirocrew app install ./kirocrew-app-personal-shopper
```

Then turn it on from **Apps → Library**. The app runs its own code
(`backend.hooks` in `app.json`), so Kiro Crew will not enable it until you trust
it: the Library's **Enable** opens **Trust “Personal Shopper” to run its own
code?**, and **Trust this app and enable** does both. Until it is trusted,
`kirocrew app enable personal-shopper` is refused with `app_execution_denied`;
there is no command-line trust step (the dashboard's dialog calls
`POST /api/security/trusted-apps/personal-shopper`).

While your Kiro Crew still has the built-in copy installed, the install itself is
refused: `app 'personal-shopper' is already installed` (or, on a Kiro Crew that
adopts built-ins, a pending-adoption refusal, because the built-in record is
about to move onto this source by itself). From a terminal,
`kirocrew app disable personal-shopper` turns the app off, and
`kirocrew app uninstall personal-shopper` (add `--purge-data` to delete the lists)
removes an installed copy.

### Routes

The routes are served under `/api/apps/personal-shopper/` while the app is
enabled. The backend is in-gateway Python, which Kiro Crew runs for a
non-built-in app only after the operator trusts it. Every write asks the host's
owner gate first; reads, and requests made with an app token the gateway already
confined to this app's `permissions.api`, do not.

### Tests

Backend and manifest:

```bash
python -m pip install -r tests/requirements.txt
python -m pytest
```

These need neither Kiro Crew nor the network: `tests/harness.py` serves the
routes the way the gateway's route registry does, with a stand-in `AppContext`
(owner gate, deterministic embedder, App Kit level). Test dependencies live in
`tests/requirements.txt` on purpose: a `requirements.txt` at the repository root
would make a registry install run pip into the gateway's interpreter.

`backend/shopper_context.py` is a Python copy of the page's `advisorContext.ts`
and `pickBlock.ts` rules. `tests/fixtures/shopper-parity.json` holds cases with
the page's output, and both `tests/test_shopper_context.py` and
`ui/tests/shopperParity.test.ts` check their copy against it, so change both
copies together.

A Bot an app makes does not run on its agent file alone: Kiro Crew runs it on its
Bot worker and the file only adds to it, with `excludedTools` the one way to
switch tools off. `tests/test_no_purchase_capability.py` pins those excludes in
`agents/shopper-bot.json`, and `tests/bot_projection_check.py` reads the spec a
running Kiro Crew hands such a Bot (run it in the gateway's environment, with
`PYTHONPATH` at the Kiro Crew `src`).

UI (Node 24, from `ui/`):

```bash
npm ci
npm run typecheck
npm test
npm run build
```

`npm run build` writes `ui/dist/index.mjs`. Commit it with the source change that
produced it: CI rebuilds it from a clean `npm ci` and fails if the result differs
from the committed file. The bundle imports only the seven modules the dashboard
provides (React, ReactDOM, the JSX runtime, `lucide-react`,
`@tanstack/react-query`, `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`);
`tests/test_manifest_contract.py` checks that, and that every name it imports by
name exists on a Kiro Crew without the level-1 seams. A UI string is added to
`ui/i18n/en.json` and every other catalog there; `ui/tests/i18n.test.ts` fails on
a locale missing a key. The listing copy in `app.json` (`displayName`,
`description`, `highlights` and `l10n`) is the catalogs' `manifest` subtree, and a
test keeps the two equal.

### Re-capture the README media

The pictures and the recording come from a real Kiro Crew dashboard on an isolated
gateway (throwaway home, loopback port). The fictional demo data in
[`capture/scenes.json`](capture/scenes.json) goes in through this app's own HTTP
API. The chats (the scenes marked `"live"`) run the advisor on a real model
through your own installed, signed-in `kiro-cli` with model `auto`, so its replies
vary from run to run and each run uses some of your credits; the capture stops if
`kiro-cli` is not signed in. Every other picture uses Kiro Crew's offline stub
backend (`capture/stub_backend.py`). After anything the app shows changes:

```bash
python -m pip install playwright && python -m playwright install chromium
python capture/capture.py --kirocrew /path/to/KiroCrew --python /path/to/KiroCrew/.venv/bin/python
python capture/check_readme.py
```

The Kiro Crew checkout needs its dashboard built and staged first, and `ffmpeg`
must be on `PATH` ([capture/README.md](capture/README.md) has the details). Until
Kiro Crew stops shipping the built-in copy, the capture photographs that copy.
Look at every image and at a few frames of the video before committing, then read
what the advisor said and make the alt text and this README say only that; see
[CHECKLIST.md](CHECKLIST.md).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
