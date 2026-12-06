# Rustfall

Tiny multiplayer 8-bit battle royale for phones. Deep underground, people remotely operate raider drones in the ruined city above. Launch with an arm pistol, salvage better parts, stay ahead of the rust storm, and be the last drone standing to claim the salvage.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- **Controls.** Left thumb: drag anywhere on the left half to walk. Right thumb: drag on the right half to aim, and you fire while you hold it; a quick tap fires once the way you're facing. A dotted line shows your aim out to your gun's range. On a computer: WASD to walk, the mouse to aim, click (or space) to shoot.
- **Everyone launches together** with an arm pistol, spread out across the city. Up to 8 drones per match. Drones with no operator (Rook, Vex, Kade and friends, with red visors) fill the empty places.
- **Loot.** Stand at a crate for a second to search it. Crates drop drone parts and repair kits. Stand on gear to see how it compares with what you have, then tap EQUIP to swap; what you had drops on the ground. Every piece is a trade-off:
  - Weapon: arm pistol (starter), pulse rifle (rapid, mid range), scatter cannon (close burst), rail lance (long range, hits hard, but heavy)
  - Armor: scrap plating (+50), bulwark plating (+75 but slower), light frame (+25 and much faster)
  - Gadget: repair nanites (repair out of combat), overclock (speed burst when hit), sensor suite (shows drones nearby at the screen edge)
- **The storm.** A rust storm that scrambles drone signals closes in, in stages. A dotted line shows where it will close to next, and a SAFE marker points there when it's off screen. Outside it your feed fills with static and your drone loses health every second, more with each stage, and armor doesn't help.
- **One drone.** When yours goes down, its parts spill on the ground, the feed cuts to static (SIGNAL LOST) and you watch the rest of the match through other drones' feeds. The last drone standing wins; the results rank everyone by place. If every human is out, the next match starts a few seconds later.
- You can join a match in its first 12 seconds; after that you watch until the next one. Your wins are kept on your phone.
- **Rooms.** Each room holds up to 8 people. When one fills up, the next player gets a new room, so several matches can run at once.

## How it's built

- **Server:** [Colyseus](https://colyseus.io) (`server.js`). Each room runs one match from `game.js` (the rules, storm and bots) at 30 ticks a second. Colyseus handles matchmaking and sends each phone only what changed in the room's state. Shots, hits and deaths go out as events, and each phone draws its own tracers and sparks.
- **Client:** [Phaser](https://phaser.io) (`client.js`). All the 8-bit art is built in code from strings of palette letters, and the screen looks like a drone's camera feed (scanlines, static, a feed readout). The world camera zooms in so one art pixel is three screen pixels, and a second camera draws the HUD. Phaser also supplies the particles, tweens, screen shake and sound.
- There's no build step: the page loads Phaser and the Colyseus client straight from `node_modules`. Needs Node 22 or newer.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
