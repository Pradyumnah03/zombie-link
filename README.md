# Lamplighters

Tiny multiplayer night-time co-op game with 8-bit art, built for phones. Keep the town's lamps burning until dawn.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

The only control is walking: drag anywhere on the screen.

- **Walk through a lamp** to light it, or to refill it. Lamps burn down, and their light shrinks as they do.
- **Monsters go for the nearest light.** Spectres and wraiths smother lamps and attack lamplighters.
- **Light burns monsters.** Lamplight burns them, and so does your lantern. Friends' lanterns merged into one light pool burn hardest and slow monsters down.
- **Burned monsters drop sparks.** Walk over them to make your own light bigger.
- **The moon crosses the top of the screen.** When it sets, dawn comes. If at least half the lamps are still burning, the night is survived and the next one is harder.
- **The run is lost** if fewer than half the lamps are burning at dawn, or if everyone falls.
- Herbs heal you, shared across your light pool. Stand on a fallen friend for 1.5s to revive them.
- About three lamps per player: every lamplighter is needed.
- Playing alone? Three AI lamplighters (Ava, Max and Zed) keep you company until a second real player joins.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
