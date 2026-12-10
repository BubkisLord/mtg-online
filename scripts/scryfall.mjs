// Download Scryfall's Oracle Cards bulk file, build data/scryfall/index.json and cache the symbol SVGs.
//   npm run scryfall            (skips the download if the index already matches Scryfall's latest)
//   npm run scryfall -- --force
import { importScryfall } from '../server/scryfall/index.js';
import { DATA_DIR } from '../server/config.js';

await importScryfall({ dataDir: DATA_DIR, force: process.argv.includes('--force') });
