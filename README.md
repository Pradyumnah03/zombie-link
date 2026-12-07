# Rustfall

Tiny multiplayer 8-bit extraction shooter for phones.

The war between people and the Visitors ended with no winner. People hide in shelters underground; the Visitors' fleet drifts broken in orbit. Nobody can live on the surface now, so both sides pilot rigs into the ruined city by remote to strip what's left. Every rig in the city is run by someone: a person down in a shelter, or a Visitor up in the fleet. Every one is out for themselves. The rust storm, what's left of the war's last weapon, still rolls across the city and scrambles any signal it touches. Grass and pale flowers grow through the rubble, ivy hangs off the ruins, and the wrecks of both sides' old war machines lie where they fell. Loot better parts and salvage, stay ahead of the storm, and get your salvage out on an extraction pad, or be the last rig standing.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- **Controls.** Left thumb: the move stick in the bottom left. Right thumb: the aim stick in the bottom right. A small drag aims and shows a faint dotted line out to your gun's range; drag past the ring and you fire. A quick tap fires once the way you're facing. When you aren't aiming, the gun points the way you last walked (after you let go of an aim it holds there half a second first). Firing slows you a little for a moment, more with heavier guns. On a computer: WASD to walk, the mouse to aim, click (or space) to shoot.
- **Everyone launches together** with an arm pistol, spread out across the city. Up to 8 rigs per match. Bots (Rook, Ixil, Kade and friends) fill the empty places, and nothing on screen tells a bot's rig from a person's. While waiting for a launch you pick your side, a human shelter's walker or a Visitor's hovering one-eyed rig; it only changes the look, since everyone fights everyone.
- **Loot.** Stand at a crate for a second to search it. Crates drop rig parts and repair kits. Stand on gear to see how it compares with what you have, then tap EQUIP to swap; what you had drops on the ground. Every piece is a trade-off:
  - Weapon: arm pistol (starter), pulse rifle (rapid, mid range), scatter cannon (close burst), rail lance (long range, hits hard, but heavy)
  - Armor: scrap plating (+50), bulwark plating (+60 but slower), light frame (+25 and much faster)
  - Gadget: repair nanites (repair out of combat), overclock (speed burst when hit), sensor suite (shows rigs nearby at the screen edge)
- **The storm.** A rust storm that scrambles rig signals closes in, in stages. A dotted line shows where it will close to next, and a SAFE marker points there when it's off screen. Outside it your feed fills with static and your rig loses health every second, more with each stage, and armor doesn't help.
- **Salvage and extraction.** Crates give salvage as well as gear (drawn from a shuffled bag, so every piece turns up before any repeats), and a downed rig drops the salvage it carried. From 1:00, extraction pads open one after another inside the safe circle, each announced 15 seconds ahead. Stand on an open pad for 5 seconds without being hit and your rig leaves with its salvage, which goes to your stash. Everyone sees you extracting. Bots head for a pad once they carry enough.
- **One rig.** When yours goes down, its parts and salvage spill on the ground, the feed cuts to static (SIGNAL LOST) and you watch the rest of the match through other rigs' feeds. The last rig standing extracts with a 100-salvage bonus. If every human is out or extracted, the match ends a few seconds later.
- **Score.** Every kill pays a 25-salvage bounty straight into your stash, kept even if you go down later. Your match score is your bounties plus the salvage you get out (by extracting, or by being the last rig standing), and the results rank everyone by it. Kill a rig late and you can take the salvage and relics it was carrying, too.
- **Leaving.** Whenever your rig isn't in the field (watching, on the results, or waiting for a launch), a LEAVE button in the top left (or Esc) takes you out of the room and back to the join screen.
- **Matchmaking.** Before each match there's a short countdown, and everyone drops in together when it ends. While you wait, pick your side and a starter build. A build is unlocked for good with relics, then each launch with it costs salvage from your stash: Scavenger (arm pistol, free), Assault (pulse rifle, 2 relics, then 200 salvage), Brawler (scatter cannon, 2, then 200), Scout (arm pistol and light frame, 1, then 100) or Mechanic (arm pistol and repair nanites, 1, then 100). Tap a locked build you have the relics for to unlock it. Join during a match and you drop straight in: in the first 20 seconds a bot makes room, after that you're one rig more, placed inside the safe circle. Only in a match's last stretch (from 1:40) do you watch until the next countdown, which starts right away if only bots are left.
- **Relics** are things from before the war (a music box, a paper crane, a Visitor letter) found in some crates; some bots carry one. A downed rig drops its relics, and relics you extract go to your stash, to unlock builds with. You start with 3 relics and 300 salvage. Your stash, wins, side and build are kept on your phone.
- **Bots** fill each match to 8 rigs. For their first few minutes they mostly loot, and against people they react a little slower and aim a little worse than against each other, so a person can hold their own.
- **Rooms.** Each room holds up to 8 people. When one fills up, the next player gets a new room, so several matches can run at once.

## How it's built

- **Server:** [Colyseus](https://colyseus.io) (`server.js`). Each room runs one match from `game.js` (the rules, storm and bots) at 30 ticks a second. Colyseus handles matchmaking and sends each phone only what changed in the room's state, and (with state views) only the rigs, loot and crates near its own rig. The city's walls ride in the state too. Shots, hits and deaths go out as events, filtered the same way, and each phone draws its own tracers and sparks. Messages from phones are checked with [zod](https://zod.dev).
- **Collision:** [Rapier](https://rapier.rs) (`shared/sim.js`). Walls are boxes and rigs are circles; rigs slide along walls, and shots and line of sight are Rapier ray and shape casts.
- **Your rig moves instantly:** Colyseus input prediction. Your phone runs the same movement step as the server (`shared/sim.js`) the moment you push the stick, then checks it against the server's answer. Everyone else's rig is smoothed between updates.
- **Bots:** each new city gets a [Recast](https://recast-navigation-js.isaacmason.com) navigation mesh, so bots walk real paths around the ruins. What a bot does (run from the storm, back off, fight, search a crate, go loot) is a behavior tree from [rex plugins](https://rexrainbow.github.io/phaser3-rex-notes/docs/site/).
- **Client:** [Phaser](https://phaser.io) (`client.js`). All the 8-bit art is built in code from strings of palette letters, and the screen looks like a rig's camera feed: static and a feed readout, with a blast ring when a rig is wrecked nearby. The world camera zooms in so one art pixel is three screen pixels, and a second camera draws the HUD. The thumb sticks are [Rex's virtual joysticks](https://rexrainbow.github.io/phaser3-rex-notes/docs/site/virtualjoystick/), fixed in the bottom corners, and the sound effects are [ZzFX](https://github.com/KilledByAPixel/ZzFX).
- The server bundles `client.js` with [esbuild](https://esbuild.github.io) when it starts, and serves it compressed; Phaser loads from its own script tag. Needs Node 22 or newer.
- **Tests:** `npm test` runs the match rules and a check that bots don't get stuck.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Test and tune

    npm test                       # the rules: lobby, builds, extraction, relics, seeded replays
    npm run balance -- 40          # 40 bot-only matches, as fast as the CPU allows: length, extraction, gear
    npm run playtest -- --phones 2 # scripted iPhones play a real match against a local server

Every tunable number (lobby length, storm stages, pad schedule, bot calm time, relic chances...) is in the `T`
table at the top of `game.js`, and any of them can be overridden without editing code:

    TUNE='{"LOBBY":3,"PADS":[[5,10]]}' npm start
    TUNE='{"PEOPLE":true}' npm run balance        # bots treat each other like people: a stand-in for an all-human room
    npm run playtest -- --tune '{"VS_HUMAN":{"acquire":999,"spread":0.1,"calmSight":0}}'   # bots never shoot people

The server logs each match's seed. `SEED=<seed> npm start` starts a room on that match again (the bots and
loot replay; people don't). The play test's options are listed at the top of `tools/playtest.js`:
`--matches`, `--build`, `--side`, `--stash`, `--raiders`, `--greed`, `--seed`, `--shots <dir>`, `--verbose`.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
