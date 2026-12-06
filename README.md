# Zombie Link

Tiny multiplayer zombie survival game, built for phones.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- Drag anywhere on the screen to move. You shoot automatically.
- Players close together are **linked**: they heal, shoot twice as fast, and the beam between them burns zombies.
- Arrows at the screen edge point toward teammates.
- Playing alone? Three AI teammates (🤖 Ava, Max and Zed) keep you company until a second real player joins. Each plays on its own: they dodge zombies, roam, link up when it suits them, revive fallen players and grab medkits when hurt.
- Walls (a new layout each round) block players, zombies, bullets and links. Zombies path around them to reach you.
- Walk over a ✚ medkit to heal 60. The heal is shared with everyone linked to you, most hurt first, so nothing is wasted on full health.
- Stand on a fallen teammate for 1.5s to revive them. If everyone is down, the round restarts.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
