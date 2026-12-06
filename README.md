# Lamplighters

Tiny multiplayer night-time co-op game, built for phones. Light every lamp in town at the same time to bring the dawn.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alexkroman/zombie-link)

## Play

- Drag anywhere on the screen to walk. Your lantern flicks sparks at shadows on its own.
- Stand at a lamp to light it (faster together). A lit lamp keeps shadows out, but it burns oil: its light shrinks as the oil runs low and it goes out when empty. Stand at a lit lamp to top it up.
- Wraiths (the big shadows) shrug off sparks and lanterns. They hunt lit lamps and smother any that nobody is tending. Stand at a lamp and it **flares**: its glow scorches wraiths away.
- Dawn breaks only when every lamp is lit at once. Each night after that brings more shadows.
- Walk close to friends and your lanterns merge into one light pool: brighter, it warms you back up, and it burns and slows shadows.
- Oil cans refill your flame and are shared across your light pool, most hurt first.
- Stand on a fallen friend for 1.5s to relight them. If everyone goes out, the night starts over.
- Gold markers at the screen edge point to unlit lamps; coloured arrows point to teammates.
- Playing alone? Three AI lamplighters (🤖 Ava, Max and Zed) keep you company until a second real player joins. Each plays on its own: they dodge shadows, light new lamps or guard ones that wraiths are after, top up oil, and relight fallen players.

## Run locally

    npm install
    npm start

Open http://<your-computer-ip>:3000 on phones on the same Wi-Fi.

## Deploy

Click the button above (or create a Render Blueprint from this repo). `render.yaml` sets up a free Node web service.
