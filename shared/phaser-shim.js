// The one piece of Phaser that rex's gashapon (loot draws) uses, so it can run on the server, where
// Phaser itself can't load. game.js bundles gashapon against this with esbuild at start-up.
const GetValue = (o, key, dflt) => (o && o[key] !== undefined ? o[key] : dflt);
export const Utils = { Objects: { GetValue } };
