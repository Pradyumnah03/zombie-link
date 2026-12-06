// in the phone's bundle, `import ... from 'phaser'` (Rex's plugins do this) gets the Phaser that
// index.html's own script tag loaded, instead of bundling a second copy (server.js aliases it here)
module.exports = globalThis.Phaser;
