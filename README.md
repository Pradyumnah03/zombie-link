# Lamplighters

Tiny multiplayer night-time co-op game with 8-bit art, built for phones. Light every lamp in town at the same time to bring the dawn.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

A dark-fantasy 8-bit town at night. No weapons: light is all you have.

- Drag anywhere on the screen to walk.
- Stand at a lamp to light it (faster together). A lit lamp burns oil: its light shrinks as the oil runs low and it goes out when empty. Stand at a lit lamp to top it up.
- Spectres and wraiths hunt oil. Both go for the nearest flame, a lamplighter's lantern or a lit lamp; wraiths would rather put out lamps but turn on anyone close. Light burns them: lamplight, a lone lantern, and most of all friends' lanterns merged into one light pool (which also slows them).
- A monster that reaches a lamp drinks its oil. One that reaches you drains your lantern.
- Dawn breaks only when every lamp is lit at once. Each night after that brings more monsters.
- Oil flasks refill your lantern and are shared across your light pool, most hurt first. Stand on a fallen friend for 1.5s to relight them. If everyone goes out, the night starts over.
- Gold markers at the screen edge point to unlit lamps; coloured squares point to teammates.
- Playing alone? Three AI lamplighters (Ava, Max and Zed) keep you company until a second real player joins. Each plays on its own: they light new lamps or guard ones wraiths are after, let spectres burn in their light, dodge wraiths, and relight fallen players.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
