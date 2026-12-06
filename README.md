# Rustfall

Tiny multiplayer 8-bit extraction shooter for phones. Drop into a ruined city, loot scrap, fight machines and other raiders, and get out alive with what you carry.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

The only control is walking: drag anywhere on the screen. Your gun fires on its own at the nearest enemy in range and in sight.

- **Loot.** Stand at a crate for a second to search it for scrap. Crates also drop med kits, armor plates and better guns.
- **Guns.** You drop in with a pipe pistol. Find a scrap rifle, a scattergun or a rail carbine.
- **Machines.** Hornet drones fly over the rubble and zap you up close. Striders are slow walkers that fire bolts. Gunfire draws machines in. Destroyed machines drop scrap.
- **Other raiders.** Everyone else is fair game, human or bot. Kill a raider and their pack drops where they fell.
- **Extract.** Stand on a hazard-striped lift for 5 seconds without getting hit to bank your pack into your stash. Markers at the screen edge point to the lifts, and flash red when someone else is on one.
- **Die and you drop everything.** If the 4-minute raid ends while you're still inside, you lose your pack too.
- After dying or extracting you drop back in 5 seconds later, until the last 40 seconds of the raid.
- Your stash is kept on your phone. The raid-over screen ranks everyone by stash.
- Bots (Rook, Vex, Kade and friends) fill each raid up to six raiders.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
