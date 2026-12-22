// ============================================================
// ORIGINAL MAP LOADER
// Converts originalMap data into game screen format
// ============================================================

import { originalMap, getEnemyCount, playerStart } from "./maps/originalMap.js";
import { COLS, ROWS, MAP_SIZE, T } from "./engine/constants.js";
import { createEnemy, createMine, countVents } from "./engine/mapGenerator.js";

function isWall(tile) {
  return tile === T.WALL || tile === T.WALL_HEAVY;
}

export function loadOriginalMap() {
  const screens = [];
  for (let sy = 0; sy < MAP_SIZE; sy++) {
    screens[sy] = [];
    for (let sx = 0; sx < MAP_SIZE; sx++) {
      const srcGrid = originalMap[sy][sx];
      const grid = srcGrid.map(row => [...row]);

      // Ensure exit corridors are clear
      if (sy > 0) { for (let c = 7; c <= 12; c++) { if (isWall(grid[0][c])) grid[0][c] = T.EMPTY; if (isWall(grid[1][c])) grid[1][c] = T.EMPTY; } }
      if (sy < MAP_SIZE - 1) { for (let c = 7; c <= 12; c++) { if (isWall(grid[ROWS-1][c])) grid[ROWS-1][c] = T.EMPTY; if (isWall(grid[ROWS-2][c])) grid[ROWS-2][c] = T.EMPTY; } }
      if (sx > 0) { for (let r = 5; r <= 8; r++) { if (isWall(grid[r][0])) grid[r][0] = T.EMPTY; if (isWall(grid[r][1])) grid[r][1] = T.EMPTY; } }
      if (sx < MAP_SIZE - 1) { for (let r = 5; r <= 8; r++) { if (isWall(grid[r][COLS-1])) grid[r][COLS-1] = T.EMPTY; if (isWall(grid[r][COLS-2])) grid[r][COLS-2] = T.EMPTY; } }

      const enemies = [];
      const { regular, guards } = getEnemyCount(sy, sx);
      for (let i = 0; i < guards; i++) enemies.push(createEnemy(grid, true));
      for (let i = 0; i < regular; i++) enemies.push(createEnemy(grid, false));

      const mines = [];
      const mineCount = Math.floor(Math.random() * 3);
      for (let i = 0; i < mineCount; i++) mines.push(createMine(grid));

      screens[sy][sx] = { grid, enemies, craters: [], mines };
    }
  }

  return { screens, totalVents: countVents(screens), startX: playerStart.screenX, startY: playerStart.screenY };
}
