// ============================================================
// Convert existing originalMap.js data to editor JSON format
// Run with: node editor/convert-map-to-json.mjs > map.json
// ============================================================

import { originalMap, getEnemyCount, playerStart } from '../src/maps/originalMap.js';

const MAP_SIZE = 8;
const ROWS = 14;
const COLS = 20;

const mapData = {
  name: 'Original Panzadrome Map',
  version: 1,
  playerStart: {
    screenX: playerStart.screenX,
    screenY: playerStart.screenY,
  },
  screens: [],
};

for (let sy = 0; sy < MAP_SIZE; sy++) {
  mapData.screens[sy] = [];
  for (let sx = 0; sx < MAP_SIZE; sx++) {
    const grid = originalMap[sy][sx];
    const ec = getEnemyCount(sy, sx);
    
    mapData.screens[sy][sx] = {
      grid: grid.map(row => [...row]),
      enemies: ec.regular,
      guards: ec.guards,
      mines: Math.floor(Math.random() * 3),
    };
  }
}

console.log(JSON.stringify(mapData, null, 2));
