# Rustfall

Tiny multiplayer 8-bit extraction shooter for phones. Drop into a ruined city, loot scrap, fight machines and other raiders, and get out alive with what you carry.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

The only control is walking: drag anywhere on the screen. Your gun fires on its own at the nearest enemy in range and in sight.

- **Gear up at the workbench.** Between raids you spend scrap from your stash on gear for your next drop. Buying replaces what's in that slot and trades the old piece in for half its price. Then tap DROP IN.
- **Loot.** Stand at a crate for a second to search it for scrap. Crates also drop med kits and gear.
- **Build your raider by scavenging.** Gear fills four slots, and every piece is a trade-off. Stand on gear to see how it compares with what you have, then tap EQUIP to swap; what you had drops on the ground.
  - Weapon: pipe pistol (starter), scrap rifle (rapid, mid range), scattergun (close burst), rail carbine (long range, hits hard, but heavy)
  - Armor: scrap vest (+50), riot plate (+75 but slower), runner rig (+25 and much faster)
  - Pack: satchel (carries 80, starter), hauler (carries 200 but slower), lockbox (carries 60, keeps 30 scrap if you die)
  - Gadget: med injector (heals out of combat), stim (speed burst when hit), scanner (shows raiders nearby at the screen edge)
- **Keep what you extract.** Extract and your gear stays with you for the next raid. Die and it spills on the ground for someone else, and you're back to a pistol and a satchel.
- **Machines.** Hornet drones fly over the rubble and zap you up close. Striders are slow walkers that fire bolts. Gunfire draws machines in. Destroyed machines drop scrap.
- **Other raiders.** Everyone else is fair game, human or bot. Kill a raider and their pack drops where they fell.
- **Extract.** Stand on a hazard-striped lift for 5 seconds without getting hit to bank your pack into your stash. Markers at the screen edge point to the lifts, and flash red when someone else is on one.
- **One life per raid.** Die and you drop your pack and your gear. Raids last 3 minutes; if one ends while you're still inside, you lose your pack and gear too. Once you've died or extracted you watch the rest of the raid, and it ends early once every player is out. You can't drop in during the last 40 seconds.
- Your stash and your extracted kit are kept on your phone. The raid-over screen ranks everyone by stash.
- Bots (Rook, Vex, Kade and friends) fill each raid up to six raiders. They drop in at different times, shop with what they extract, and head for the lifts as time runs out.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
