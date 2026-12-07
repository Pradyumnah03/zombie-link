# Rustfall

Tiny multiplayer 8-bit extraction shooter for phones.

On the Night of Two Suns, the night the Visitors' ship reached orbit, Earth's cities burned. It's 2209. Humans scrape by in small settlements built into the ruins; the Visitors are stuck on their dying ship in orbit. Nobody can walk into the dead cities, so both sides pilot rigs into them by remote to strip what's left. You're the keeper of the relay station on the city wall, flying rigs for whichever side hires you. Every one is out for themselves, because there isn't enough for all of them. The city is sealed: its gates open for a few minutes at a time, and a rig still inside when they shut is lost. Grass and pale flowers grow through the rubble, ivy hangs off the ruins, and wrecks lie where they fell: human tanks from the Night, and both sides' rigs from twenty-three years of salvage runs. Loot better parts and salvage, and get your salvage out on an extraction pad before the gates close, or be the last rig standing.

Both sides tell the story of that night, and their stories don't agree: see [LORE.md](LORE.md).

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- **Controls.** Left thumb: the move stick in the bottom left. Right thumb: the aim stick in the bottom right. A small drag aims and shows a faint dotted line out to your gun's range; drag past the ring and you fire. A quick tap fires once the way you're facing. When you aren't aiming, the gun points the way you last walked (after you let go of an aim it holds there half a second first). Firing slows you a little for a moment, more with heavier guns. On a computer: WASD to walk, the mouse to aim, click (or space) to shoot.
- **Everyone launches together** with an arm pistol, spread out across the city. Up to 8 rigs per match. Bots (Rook, Ixil, Kade and friends) fill the empty places, and nothing on screen tells a bot's rig from a person's. While waiting for a launch you pick your side, humans (a walker) or Visitors (a hovering one-eyed rig); it changes the look and the builds you can pick (each side has its own), but everyone fights everyone.
- **Loot.** Stand at a crate for a second to search it. A crate lays what it held out in a row on its open side: rig parts, repair kits, and in a vault a relic. Stand by gear and the loot card shows it: a tab for each piece within reach, and the one you've picked side by side with what you have in that slot (EQUIPPED and NEW, with bars for hit, rate, range, aim, speed or armor, and an arrow where the new one is better or worse). Tap the button (or press E; Q looks at the next) to swap, and what you had drops in its place.
  - Weapon: arm pistol (starter), pulse rifle (rapid, mid range), rivet SMG (sprays fast, loose aim), scatter cannon (close burst), rail lance (long range, hits hard, but heavy), ricochet gun (shots bounce off walls twice), nail driver (punches through the first rig it hits into the next), frag tube (slow shells that blast everyone near them who isn't behind a wall, never the shooter)
  - Armor: scrap plating (+55), bulwark plating (+60 but slower), light frame (+35 and much faster)
  - Gadget: repair nanites (repair out of combat), overclock (speed burst when hit), sensor suite (shows rigs nearby at the screen edge)
  - **Visitor make.** Both makes lie in the city (both sides' rigs have been going down there for years), and crates hold either; anyone can use either. Each Visitor piece fills the same role as a human one, with a twist (see LORE.md: the Visitors never built weapons, so their guns are planting, tending and signaling gear turned to fighting). Their guns fire teal beams, sing instead of bang, and drop no shells. Thorn spitter (the Visitors' sidearm, heals you a little on a hit), chorus rifle (rapid, tears armor twice as fast), seed bloom (close burst whose seeds skip off a wall once), needle swarm (sprays needles through rigs), echo horn (bounces once, heals on a hit), seed pod (slow pod, wider blast), light spear (fast bolt that tears armor), greeting horn (long range, hits hard, heals you). Seed husk (+50, grows back out of a fight), reef carapace (+60, slower, takes half from blasts), drift veil (+30, fastest). Choir seeds (repair out of combat), surge sac (speed burst when hit), listening ear (gunshots show at the screen edge from twice as far).
- **The gates.** Every match ends at 3:00, when the gates close: every pad shuts and any rig still in the city goes down with everything it carries. The countdown is always at the top of the screen (orange in the last minute, flashing red in the last 30 seconds, and the feed breaks up in the last 10), and the feed calls out 60, 30 and 10.
- **The city** is new every match: the Seal walled the city into hundreds of sectors, and each launch goes into a different one (see LORE.md). A sector is split into districts that fight differently: downtown (big blocks, cars in the streets, long lanes), ruins (gutted buildings you can walk into, corners), a yard (sandbag bunkers, tank hulks and chain-link fences you can see and shoot through but not walk through) and an open plaza that's dangerous to cross. Each looks its part too: downtown's patched asphalt, manholes and slate or concrete blocks, the ruins' brick dust and rubble, the yard's concrete slabs, oil stains and tyre tracks, the plaza's flagstones with weeds in the cracks; shell craters and rain puddles everywhere. The wrecks are both sides' (olive human tanks, dark Visitor walkers), and some cars still show their old paint. The ground is only paint: anything that looks like cover is cover. Crates stand against anything solid, so there's loot everywhere.
- **Salvage and the bag.** Crates give salvage as well as gear (drawn from a shuffled bag, so every piece turns up before any repeats), and a downed rig drops the salvage it carried. What you carry goes in your bag: 8 slots, each a stack of up to 50 salvage or one relic (the boxes under your gear, top left). A full bag takes nothing more: what doesn't fit stays on the ground, and it's time to get out. The first slot is the safe pocket: if you go down, it's kept and goes to your stash (a relic if you carry one, else a stack of 50 salvage); everything else drops where you fell.
- **Extraction: call the lift and hold the pad.** From 1:00, extraction pads open one after another around the city, each announced 22 seconds ahead. Stand on an open pad for a second and you call the lift (walking across doesn't): the whole city is told, the pad counts down from 12 at everyone's screen edge, and the Seal hears it. Every rig still on the pad when the lift comes leaves with what it carries, to its stash; being hit doesn't stop it, so hold the pad. Anyone can step on and ride out with you, or come to stop you. Once the gates are too close for a lift to come, a pad shuts. Bots head for a pad once their bag is full or they carry enough, or when the gates are about to close.
- **The Seal.** The city's old quarantine system is still running (see LORE.md): its sentries, hazard-yellow drones marked SEAL, guard the loot: every vault has one beside it, and the rest each watch over a crate. A sentry circles its post and fires on any rig it sees, human or Visitor; it comes to look at a gunshot or a vault being cracked nearby, but won't be drawn far from its post, and once its post is looted it moves on to the nearest shut crate. A called lift is the exception: that brings them from anywhere. A sentry is tough, and a downed one drops a little salvage; the Seal sends another later, to loot nobody is guarding, far from every rig. Its shots show red, and you hear them out of view as red flashes at the screen edge.
- **One rig.** When yours goes down, its parts and salvage spill on the ground, the feed cuts to static (SIGNAL LOST) and you watch the rest of the match through other rigs' feeds. The last rig standing gets a 100-salvage bonus: a bot's match ends there and it leaves with it, but a person left on their own carries it like any salvage and still has to reach a pad before the gates close. Only getting out makes it a win. If every human is out or extracted, the match ends a few seconds later.
- **What you get out with, you keep.** Extract and the gear you got out with (weapon, armor, gadget) is your next launch's kit: your build's own kit fills any empty slot, and the build costs nothing that launch, only its trait counts. Go down, or get caught by the gates, and it's gone: you start from your build again. It's only ever the one launch, never a store of gear. The phone keeps it (like the stash) and the server checks it's real gear.
- **Score.** Every kill pays a 25-salvage bounty straight into your stash, kept even if you go down later. Your match score is your bounties plus the salvage you get out (by extracting, or by being the last rig standing), and the results rank everyone by it. Kill a rig late and you can take the salvage and relics it was carrying, too.
- **Leaving.** Whenever your rig isn't in the field (watching, on the results, or waiting for a launch), a LEAVE button in the top left (or Esc) takes you out of the room and back to the join screen.
- **Matchmaking.** Before each match there's a short countdown, and everyone drops in together when it ends. While you wait, pick your side and a starter build. Scavenger (arm pistol) is free, and its trait, SCROUNGER, gets 50% more salvage from crates; the others are unlocked for good by a set in your archive, then each launch with one costs salvage from your stash: Scout (rivet SMG and light frame, HOME set, then 100), Mechanic (arm pistol and repair nanites, SIGNALS, then 100), Brawler (scatter cannon and scrap plating, THE SEA, then 200), Assault (pulse rifle, THE NIGHT, then 200), Demolisher (frag tube, THE CITY, then 250) or Trickshot (ricochet gun and overclock, THE ROAD, then 250). A Visitor picks from the Visitor twins of the same builds, unlocked by the same sets at the same price: Gleaner (thorn spitter, free, SCROUNGER), Drifter (needle swarm and drift veil), Tender (thorn spitter and choir seeds), Sower (seed bloom and seed husk), Chorister (chorus rifle), Planter (seed pod), Herald (echo horn and surge sac). Switching sides switches your pick to its twin. Join during a match and you drop straight in: in the first 20 seconds a bot makes room, after that you're one rig more, placed somewhere in the city. Only in a match's last stretch (from 1:40) do you watch until the next countdown, which starts right away if only bots are left.
- **Vaults and relics.** Relics are things from before the Night (a music box, a paper crane, a Visitor letter), and the only place they come from is a vault: 3 per map (4 on the biggest), steel-blue crates that show at the edge of everyone's screen. A vault takes 4 seconds to crack (a crate takes 1), everyone is told who's cracking it, and its marker blinks. It holds a relic, more salvage and gear. A relic is named when it's picked up, usually one you're still missing. A downed rig drops the relics it carried, by name.
- **The archive** (the ARCHIVE button on the join screen and under the builds) is where relics you get out go: 32 of them in 8 sets of 4. Each relic has two readings (see LORE.md), the humans' and the Visitors': getting one out opens the reading of the side you flew for, so you need to get it out as each side to read both (tap a relic in the archive to read it). The launch screen's operator log is your side's too. A full set unlocks something for good: the six builds, then QUICK HANDS (crates and vaults open 30% faster) and DEEP POCKETS (extracting pays 25% more salvage). A relic you already have pays 75 salvage instead. Each day one relic is wanted (the same for everyone) and pays 225 salvage on top. Your first extraction each day pays double, and the stash line counts your streak of days with one.
- **Plating**, bought in the archive with salvage (300, 700, 1500), is armor your rig always starts with: 10, 20 or 30, on top of any armor gear. New operators start with 300 salvage. Your stash, archive, plating, wins, side and build are kept on your phone.
- **Bots** fill each match to 8 rigs. For their first few minutes they mostly loot, and against people they react a little slower and aim a little worse than against each other, so a person can hold their own.
- **Rooms.** Each room holds up to 8 people. When one fills up, the next player gets a new room, so several matches can run at once.

## How it's built

- **Server:** [Colyseus](https://colyseus.io) (`server.js`). Each room runs one match from `game.js` (the rules, gates and bots) at 30 ticks a second. Colyseus handles matchmaking and sends each phone only what changed in the room's state, and (with state views) only the rigs, loot and crates near its own rig. The city's walls ride in the state too. Shots, hits and deaths go out as events, filtered the same way, and each phone draws its own tracers and sparks. Messages from phones are checked with [zod](https://zod.dev).
- **Collision:** [Rapier](https://rapier.rs) (`shared/sim.js`). Walls are boxes and rigs are circles; rigs slide along walls, and shots and line of sight are Rapier ray and shape casts.
- **Your rig moves instantly:** Colyseus input prediction. Your phone runs the same movement step as the server (`shared/sim.js`) the moment you push the stick, then checks it against the server's answer. Everyone else's rig is smoothed between updates.
- **Bots:** each new city gets a [Recast](https://recast-navigation-js.isaacmason.com) navigation mesh, so bots walk real paths around the ruins. What a bot does (back off, head for a pad, fight, hunt, camp, search a crate, go loot) is a behavior tree from [rex plugins](https://rexrainbow.github.io/phaser3-rex-notes/docs/site/), with a little commitment layered on top: once a bot starts something it keeps at it for a moment, so it doesn't flip between two choices every tick. Each bot plays one way (`STYLES` in game.js): hunters chase what they lose sight of and go toward gunfire, looters stay out of trouble, campers wait in cover near an open pad. Every bot remembers where its target slipped out of sight and goes round after it, and ducks behind something when it's hurt or between shots of a slow gun. People get the same hearing as bots: a gunshot out of view flashes at the screen edge, toward it.
- **Client:** [Phaser](https://phaser.io) (`client.js`). All the 8-bit art is built in code from strings of palette letters, and the screen looks like a rig's camera feed: static and a feed readout, with a blast ring when a rig is wrecked nearby. The world camera zooms in so one art pixel is three screen pixels, and a second camera draws the HUD. Every screen sees the same 800 world units across its short side and at most 1280 across its long side (dark bands cover the rest), so a big monitor never sees a rig a phone can't; the longest guns reach 360, inside that view. The thumb sticks are [Rex's virtual joysticks](https://rexrainbow.github.io/phaser3-rex-notes/docs/site/virtualjoystick/), fixed in the bottom corners, and the sound effects are [ZzFX](https://github.com/KilledByAPixel/ZzFX).
- The server bundles `client.js` with [esbuild](https://esbuild.github.io) when it starts, and serves it compressed; Phaser loads from its own script tag. Needs Node 22 or newer.
- **Tests:** `npm test` runs the match rules and a check that bots don't get stuck.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Test and tune

    npm test                       # the rules: lobby, builds, extraction, vaults and relics, seeded replays
    npm run balance -- 40          # 40 bot-only matches, as fast as the CPU allows: length, extraction, gear, space
    npm run playtest -- --phones 2 # scripted iPhones play a real match against a local server
    npm run logs                   # how real people play on the live server (see Play log below)

The balance run ends with a space scorecard: how long it takes to walk across the map, when a rig first sees
another, how long rigs are on each other's screens, crates in view, time to kill (measured, and each gun on paper),
and sightlines (how many lines of sight run past the longest gun's range). Then a lift scorecard, each line
against a target (in `tools/lift.js`): how many called lifts got someone out (60-75%), how many were contested,
i.e. someone on the pad was hit (40-60%), how often a holder went down (15-30%), riders per lift (1.2-1.5: are
people sharing?), how often the Seal came (30-50%) and how often everyone left the pad early (under 20%).
Bots fight anyone on a pad, so riders only means something in `npm run logs`, which prints the same scorecard
for people's lifts on the live server. It also reports the bag (how many lives fill it, and when), the Seal
(lives it hurt, sentries downed), lifts called, what the safe pocket kept, and how long a server step takes.

Every tunable number (lobby length, gate time, pad schedule, bot calm time, vaults...) is in the `T`
table at the top of `game.js`, and any of them can be overridden without editing code:

    TUNE='{"LOBBY":3,"PADS":[[5,10]]}' npm start
    TUNE='{"PEOPLE":true}' npm run balance        # bots treat each other like people: a stand-in for an all-human room
    npm run playtest -- --tune '{"VS_HUMAN":{"acquire":999,"spread":0.1,"calmSight":0}}'   # bots never shoot people

The server logs each match's seed. `SEED=<seed> npm start` starts a room on that match again (the bots and
loot replay; people don't). The play test's options are listed at the top of `tools/playtest.js`:
`--matches`, `--build`, `--side`, `--stash`, `--raiders`, `--greed`, `--seed`, `--shots <dir>` (with `--every <s>` for a
screenshot every few seconds and `--shotphones <n>` for more phones than the first), `--log <file>`, `--verbose`. Each phone's
line ends with its frame rate and ping over the life.

## Play log

The server writes a `stat {...}` JSON line to its log when someone joins or leaves and when a person's life in
the field ends (how it ended, by whom, how long, shots and hits, damage, crates, gear swaps, how far they walked,
when they first saw another rig, the bag, the Seal, lifts and the safe pocket). Each match with people in it
logs how long the server's steps took, and each phone sends its frame rate and ping when a life ends. Nobody is named: a person is a random id their phone made up, plus the day
it first played. `npm run logs -- --days 7` reads the live service's logs through Render's API (it needs
`RENDER_API_KEY`) and reports whether people come back, play again, quit mid-match or get stomped, and how
their fights and looting go, whether the game runs smoothly on their phones and on the server, split by deploy (`--since <version>`), and ends with suggestions: each number
that's out of its target range, with the tune setting that moves it. `node tools/logs.js --file <log>` reads a saved log instead, such as a play test's
`--log`. `NO_STATS=1` turns the lines off.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
