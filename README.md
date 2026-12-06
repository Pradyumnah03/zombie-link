# Rustfall

Tiny multiplayer 8-bit battle royale for phones. Drop into a ruined city with a pipe pistol, loot crates for better gear, stay ahead of the storm, and be the last one standing.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- **Controls.** Left thumb: drag anywhere on the left half to walk. Right thumb: drag on the right half to aim, and you fire while you hold it; a quick tap fires once the way you're facing. A dotted line shows your aim out to your gun's range. On a computer: WASD to walk, the mouse to aim, click (or space) to shoot.
- **Everyone drops in together** with a pipe pistol, spread out across the city. Up to 8 raiders per match; bots (Rook, Vex, Kade and friends) fill the empty places.
- **Loot.** Stand at a crate for a second to search it. Crates drop gear and med kits. Stand on gear to see how it compares with what you have, then tap EQUIP to swap; what you had drops on the ground. Every piece is a trade-off:
  - Weapon: pipe pistol (starter), scrap rifle (rapid, mid range), scattergun (close burst), rail carbine (long range, hits hard, but heavy)
  - Armor: scrap vest (+50), riot plate (+75 but slower), runner rig (+25 and much faster)
  - Gadget: med injector (heals out of combat), stim (speed burst when hit), scanner (shows raiders nearby at the screen edge)
- **The storm.** A rust storm closes in, in stages. A dotted line shows where it will close to next, and a SAFE marker points there when it's off screen. Outside the storm you lose health every second, more with each stage, and armor doesn't help.
- **One life.** When you die, your gear spills on the ground and you watch the rest of the match. The last one standing wins; the results rank everyone by place. If every human is out, the next match starts a few seconds later.
- You can join a match in its first 12 seconds; after that you watch until the next one. Your wins are kept on your phone.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
