# Rustfall

Tiny multiplayer 8-bit battle royale for phones. Deep underground, people remotely operate raider drones in the ruined city above. Launch with an arm pistol, salvage better parts, stay ahead of the rust storm, and be the last drone standing to claim the salvage.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- **Controls.** Left thumb: drag anywhere on the left half to walk. Right thumb: drag on the right half to aim, and you fire while you hold it; a quick tap fires once the way you're facing. A dotted line shows your aim out to your gun's range. On a computer: WASD to walk, the mouse to aim, click (or space) to shoot.
- **Everyone launches together** with an arm pistol, spread out across the city. Up to 8 drones per match. Drones with no operator (Rook, Vex, Kade and friends, with red visors) fill the empty places.
- **Loot.** Stand at a crate for a second to search it. Crates drop drone parts and repair kits. Stand on gear to see how it compares with what you have, then tap EQUIP to swap; what you had drops on the ground. Every piece is a trade-off:
  - Weapon: arm pistol (starter), pulse rifle (rapid, mid range), scatter cannon (close burst), rail lance (long range, hits hard, but heavy)
  - Armor: scrap plating (+50), bulwark plating (+60 but slower), light frame (+25 and much faster)
  - Gadget: repair nanites (repair out of combat), overclock (speed burst when hit), sensor suite (shows drones nearby at the screen edge)
- **The storm.** A rust storm that scrambles drone signals closes in, in stages. A dotted line shows where it will close to next, and a SAFE marker points there when it's off screen. Outside it your feed fills with static and your drone loses health every second, more with each stage, and armor doesn't help.
- **Salvage and extraction.** Crates give salvage as well as gear, and a downed drone drops the salvage it carried. From about 1:50, extraction pads open one after another inside the safe circle, each announced 15 seconds ahead. Stand on an open pad for 8 seconds without being hit and your drone leaves with its salvage, which goes to your stash. Everyone sees you extracting. Bots head for a pad once they carry enough.
- **One drone.** When yours goes down, its parts and salvage spill on the ground, the feed cuts to static (SIGNAL LOST) and you watch the rest of the match through other drones' feeds. The last drone standing wins and extracts with a 100-salvage bonus; the results rank everyone by place. If every human is out or extracted, the match ends a few seconds later.
- **Matchmaking.** Before each match there's a short countdown, and everyone drops in together when it ends. While you wait, pick a starter build: Assault (pulse rifle), Brawler (scatter cannon), Scout (arm pistol and light frame) or Mechanic (arm pistol and repair nanites). Join during a match and you watch until the next countdown, unless only bots are left in it: then the countdown starts right away. Your stash, wins and build are kept on your phone.
- **Bots** fill each match to 8 drones. For their first few minutes they mostly loot, and against people they react a little slower and aim a little worse than against each other, so a person can hold their own.
- **Rooms.** Each room holds up to 8 people. When one fills up, the next player gets a new room, so several matches can run at once.

## How it's built

- **Server:** [Colyseus](https://colyseus.io) (`server.js`). Each room runs one match from `game.js` (the rules, storm and bots) at 30 ticks a second. Colyseus handles matchmaking and sends each phone only what changed in the room's state. Shots, hits and deaths go out as events, and each phone draws its own tracers and sparks. Messages from phones are checked with [zod](https://zod.dev).
- **Collision:** [Rapier](https://rapier.rs) (`shared/sim.js`). Walls are boxes and drones are circles; drones slide along walls, and shots and line of sight are Rapier ray and shape casts.
- **Your drone moves instantly:** Colyseus input prediction. Your phone runs the same movement step as the server (`shared/sim.js`) the moment you push the stick, then checks it against the server's answer. Everyone else's drone is smoothed between updates.
- **Bots:** each new city gets a [Recast](https://recast-navigation-js.isaacmason.com) navigation mesh, so bots walk real paths around the ruins. What a bot does (run from the storm, back off, fight, search a crate, go loot) is a behavior tree from [rex plugins](https://rexrainbow.github.io/phaser3-rex-notes/docs/site/).
- **Client:** [Phaser](https://phaser.io) (`client.js`). All the 8-bit art is built in code from strings of palette letters, and the screen looks like a drone's camera feed: static and a feed readout, with a blast ring when a drone is wrecked nearby. The world camera zooms in so one art pixel is three screen pixels, and a second camera draws the HUD. The thumb sticks are [nipplejs](https://github.com/yoannmoinet/nipplejs) and the sound effects are [ZzFX](https://github.com/KilledByAPixel/ZzFX).
- The server bundles `client.js` with [esbuild](https://esbuild.github.io) when it starts, and serves it compressed; Phaser loads from its own script tag. Needs Node 22 or newer.
- **Tests:** `npm test` runs the match rules and a check that bots don't get stuck.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
