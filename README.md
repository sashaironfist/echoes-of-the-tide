# Echoes of the Tide

A fast 2D multiplayer puzzle-action game for 1–4 players: solo, on one screen (keyboard, gamepads, touch), or online with friends, with bots for empty seats. Plain HTML, CSS and JavaScript, with no build step.

**Play now:** https://sashaironfist.github.io/echoes-of-the-tide/

Small mechanical divers explore a sunken dungeon that shares one water level. Every 15 seconds the tide rises or falls by one tier, opening some passages and flooding others. Grab glowing Echo Pearls in the depths, then bank them on dry upper ledges or in air vents before your oxygen runs out.

## Play

Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8000
```

then visit http://localhost:8000.

## Publishing updates

Run `sh stamp.sh` before pushing. It adds a fresh `?v=` stamp to the script and stylesheet links in `index.html`, so browsers never pair a new page with old cached code.

## Ways to play

- **Dive alone:** you alone in co-op, with a smaller quota.
- **Race the bots:** free-for-all against three bots, or 1 v 1, 2 v 2 or 3 v 3 with bots on both sides (pick it under *Your dive*).
- **Couch dive:** 2–4 players sharing a keyboard and gamepads; any seat can be a bot.

Every mode menu offers **Co-op, Free-for-all, 1 v 1, 2 v 2 and 3 v 3**. Team formats always field full teams: missing players are bots, so 3 v 3 works with one person.

The home screen only has your name tag, a card summing up your dive (click it to change gadget, difficulty, wreck, bot race format and switches), the four ways to play, the guide, and a **Lights off** button for dark mode.
- **Online:** host a **public** room (listed for everyone under Online) or a **private** room (join only with its 5-letter code or invite link, `?room=CODE`). Up to 4 people per room; the host can fill empty seats with bots.

Online play is peer-to-peer over WebRTC using [Trystero](https://github.com/dmotz/trystero), which finds other players through public Nostr relays, so no game server is needed and it runs straight from GitHub Pages. The host's browser runs the match: guests send inputs, the host sends back snapshots 20 times a second, and each guest predicts its own diver locally so controls stay responsive. If a guest leaves mid-match a bot takes over their diver; if the host leaves, the room closes. Some strict corporate or school networks block WebRTC.

## Dungeons

Each dungeon has its own look, and its own creatures when Creatures is on:

| Dungeon | Look | Creatures |
|---|---|---|
| The Drowned Nave | Mossy stone brick, ruined arches | Crabs, jellyfish |
| The Twin Cisterns | Blue ceramic tiles, pipes | Eels, jellyfish |
| The Sunken Spiral | A round coral cave, kelp forest | Jellyfish, crabs |
| The Flooded Gallery | A marble palace with a stepped roof, standing in open sea | Eels, crabs, jellyfish |
| The Coral Shafts | A volcano: jagged glowing walls, stalactites, a mound in the middle | Magma crabs, jellyfish |
| The Sinking Galleon | Wooden planks, a curved hull with a breach, masts and sails | Sword pirates (they lunge), pirate gunners (slow shots you can dodge) |

The Drowned Nave and The Twin Cisterns keep the classic rectangular room. All are mirrored left to right, so versus is fair. The menu background shows whichever dungeon is picked.

## Switches

- **Treasure chests** (on by default): a chest washes in every ~26 s. First to touch it gets 10 seconds of iron lungs (no air loss), turbo fins, a pearl magnet, a bubble shield (can't be bumped or stomped), or two free pearls.
- **Heavy boots:** tap down twice to put them on and walk the bottom instead of floating; tap twice again to take them off.
- **Map events:** about every 40 s: vent surge, pearl shower, riptide, or the tide slipping. The galleon lurches and the volcano rumbles.
- **Creatures:** touching one stuns you, costs air and knocks a carried pearl loose. Difficulty sets how many there are and how fast they move.
- **Rising flood:** the water keeps creeping up on top of the tide, in every dungeon. Slow on Easy, faster on Hard, or set *Rising flood speed* in Custom (1 means the dungeon is full just as time runs out).

## Phones

On a phone the game uses a slim HUD and big touch controls: a thumb pad (slide for diagonals), Jump and Action. Turned sideways, the controls float over the corners and the dungeon fills the screen; a dive goes full screen automatically where the browser allows.

## Rules

- **Shifting tide:** every 15 s the global water level moves one tier. The HUD and the yellow wall mark forecast the next direction.
- **Oxygen and banking:** air drains while your helmet is underwater. Refill by surfacing, standing on a dry ledge, or sitting in an active air vent. Pearls count only once banked, at a shell shrine or an active vent. If you run dry, you drop everything you carry.
- **Pearls:** swim or walk into a pearl to collect it (the action button also grabs one within reach).
- **Co-op:** reach the team quota (6 + 4 per diver) before time runs out. A diver who runs dry floats until a teammate touches them or harpoons them. If everyone runs dry, the dive fails.
- **Free-for-all:** the first diver to bank 5 pearls wins. Bump rivals to knock a pearl loose, or flip levers to shut gates on them.
- **Teams (1 v 1, 2 v 2, 3 v 3):** two sides with one pot each, first to 5 / 8 / 10. Teammates can't bump each other.
- **Head-stomp:** in any rival mode, landing on someone stuns them and steals a pearl they're carrying.
- **Always on:** crates float on the water in every map (stepping stones that rise and fall with the tide); big air bubbles drift up from the deep and refill 35% air when caught; under 25% air a countdown of seconds left shows over your diver.
- **Stars:** up to 3 per dive. Co-op: win, with 30% of the time left, nobody ran dry. Rivals: win, by 2+, with 30% of the time left. Your best per wreck shows next to its name.
- **Match length:** 3, 4 or 5 minutes.

## Controls

The game uses movement plus one context-sensitive action button. The button flips a lever, grabs a pearl, bumps a rival, or fires your gadget, depending on what is nearby. Up jumps, swims up and climbs ladders; down drops through ledges.

| Seat | Move | Action |
|---|---|---|
| Solo / online | WASD or arrows (or gamepad 1, or touch) | F, Space or Enter |
| Keys 1 | W A S D | F / Space |
| Keys 2 | Arrows | Enter / `/` |
| Keys 3 | I J K L | U / O |
| Keys 4 | Numpad 8 4 5 6 | Numpad 0 |
| Gamepad | Stick / d-pad, A jumps | B, X or trigger |

Esc opens the menu (and pauses local games), M mutes, and the Full screen button above the game fills the display. Any seat can also be set to touch buttons or a bot.

## Roles

| Role | Gadget |
|---|---|
| Pump | Lowers the water one tier in a local zone for 6 s |
| Anchor | Locks the local water level for 5 s, making a bridge or a safe air pocket |
| Harpoon | Reels in a pearl from across a gap, or tugs a diver to you (and rescues a downed teammate) |
| Magnet | Pulls every pearl within reach straight to you, even through walls |
| Jet | A burst of speed in the direction you hold: cross gaps or rocket out of deep water |
| Air Bell | Drops a bell of air for 8 s; anyone inside refills their tank |
| Shock | Pulse around you: stuns rivals and knocks pearls loose (versus), or revives downed teammates (co-op) |

## Difficulty

| Setting | Easy | Normal | Hard |
|---|---|---|---|
| Oxygen lost per second underwater | 5 | 7.5 | 10.5 |
| Tide shifts every | 20 s | 15 s | 10 s |
| New pearl every | 5.5 s | 7.5 s | 9.5 s |
| Co-op quota | ×0.75 | ×1 | ×1.25 |
| Versus target | 4 | 5 | 6 |
| Gadget cooldowns | ×0.75 | ×1 | ×1.25 |
| Bots | Gentle | Normal | Sharp |

**Custom** lets you set each of these yourself, plus the time limit (1–15 min), extra pearls in play, and a limit on gadget uses per diver. Choose *Edit custom rules…* next to Difficulty. Online, the host's rules apply to everyone.

## IU Arena build

`arena/` is a separate build of the same game for [IU Arena](https://iuarena.org). The site at the repository root is unchanged.

- **Build:** `node tools/build-arena.mjs` makes `arena/index.html`, `arena/style.css` and `arena/game.js` from `index.html`, `style.css` and `js/*.js`. The fonts (`arena/fonts/`, licenses in `LICENSES.txt`) are bundled locally. Rebuild after changing the game, before pushing.
- **What differs:** no Google Fonts, no preconnect links, no CDN. Online play uses Arena's room (`js/arena.js`) instead of Trystero: press Online and you join the dive hosted by whoever got there first, so there are no room codes or public list. Other players never see typed names (everyone is "Diver"). Settings and stars are saved with `IUArena.storage` (`settings.v1`, `progress.v1`), checked when read; without `IUArena` they last for the session.
- **Arena hooks:** the Dive alone button has `data-iu-start`; `IUArenaTest` provides `state`, `save`, `progress`, `join`, `send` and `received`, reading the real game.
- **Tests:** `cd tools/arena-test && npm install && npx playwright install chromium && npm test` (about 6 minutes). It rebuilds `arena/`, then checks files and sizes, runs Arena's launch check at 1280×720 and 390×844, plays a real one-minute dive on both screens, checks that stars survive a fresh window (and that the game runs without `IUArena`), and simulates two players in one Arena room (local stand-in, not Arena's servers). `npm test -- --quick` skips the play-throughs.
- **Stars are not proof:** they're saved on the player's side and are only for showing progress. Nothing in the game trusts them, and IU has no server-side check for them.

## Project layout and extending it

Each system is a registry you can add to without touching the rest:

| File | What it holds | To extend |
|---|---|---|
| `js/config.js` | All tuning numbers, difficulty presets, custom-rule ranges | Add a preset to `DIFFICULTIES` or a field to `CUSTOM_FIELDS` |
| `js/levels.js` | ASCII dungeon maps (legend at top of file) | Push a new map onto `LEVELS`; the lobby lists it |
| `js/features.js` | Teams, head-stomp, chests and power-ups, air bubbles, floating crates, heavy boots, map events, stars | Add to `POWERS`, `MAP_EVENTS`/`EVENT_SETS` |
| `js/creatures.js` | Creatures and which dungeon has which | Add to `CREATURES` and `CREATURE_SETS` |
| `js/roles.js` | Roles and gadgets (`use` and `bot` hooks) | Add an entry to `ROLES` |
| `js/modes.js` | Game modes (`setup`, `check`, `timeUp`, `status`) and the formats menus offer | Add an entry to `MODES`, then to `FORMATS` |
| `js/input.js` | Keyboard schemes, gamepads, touch, remote players | Add a source to `SOURCES`/`makeCtrl` |
| `js/net.js` | Online rooms, public room list, snapshots and prediction | Add fields to `hostSnapshot`/`applySnap` |
| `js/audio.js` | Synthesized sound effects | Add to `SFX` |
| `js/game.js` | Simulation: tide, water, physics, pearls, actions | |
| `js/bot.js` | Grid path-finding bots that skip pearls someone else is clearly heading for, each with its own small preferences | |
| `js/render.js` | Canvas drawing, dungeon themes | Add a look to `THEMES` (tile style, backdrop, water colour) |
| `js/ui.js` | Lobby, HUD, overlays, main loop | |
| `js/store.js` | Where settings and stars are saved (localStorage on the site) | |
| `js/arena.js` | IU Arena build only: IUArena storage, Arena rooms, test hooks | |
| `tools/` | `build-arena.mjs` and the Arena tests | |
