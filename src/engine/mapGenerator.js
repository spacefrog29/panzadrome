// ============================================================
// PANZADROME — MAP GENERATOR
// Procedural random map generation with seeded RNG.
// The same seed always gives the same map.
// ============================================================

import {
  TILE, COLS, ROWS, SCREEN_W, SCREEN_H, MAP_SIZE,
  ENEMY_SPEED, T,
} from './constants.js';
import { isImpassableTile } from './physics.js';

// Seeded RNG (Mulberry32)
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Pick a pixel position on an empty tile, away from the screen edges.
// Falls back to the last random position if no empty tile is found.
export function randomOpenPosition(grid, rng = Math.random) {
  let x = SCREEN_W / 2, y = SCREEN_H / 2;
  for (let attempt = 0; attempt < 30; attempt++) {
    x = 60 + rng() * (SCREEN_W - 120);
    y = 60 + rng() * (SCREEN_H - 120);
    const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
    if (grid[r][c] === T.EMPTY) break;
  }
  return { x, y };
}

export function createEnemy(grid, isGuard, rng = Math.random) {
  const { x, y } = randomOpenPosition(grid, rng);
  return {
    x, y,
    angle: rng() * Math.PI * 2,
    hp: isGuard ? 3 : 2, maxHp: isGuard ? 3 : 2, isGuard,
    state: "patrol",
    patrolAngle: rng() * Math.PI * 2,
    patrolTimer: 60 + Math.floor(rng() * 120),
    shootCooldown: 40 + Math.floor(rng() * 40),
    alive: true,
    speed: isGuard ? ENEMY_SPEED * 0.8 : ENEMY_SPEED,
    flashTimer: 0,
  };
}

export function createMine(grid, rng = Math.random) {
  const { x, y } = randomOpenPosition(grid, rng);
  return { x, y, active: true, revealed: false };
}

export function countVents(screens) {
  let total = 0;
  for (const screenRow of screens)
    for (const scr of screenRow)
      for (const row of scr.grid)
        for (const tile of row)
          if (tile === T.VENT) total++;
  return total;
}

// --- TERRAIN ---

// Number of separate areas a tank can drive in. Used to make sure
// water never cuts a screen into parts that cannot be reached.
function countWalkableRegions(grid) {
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  let regions = 0;
  for (let startR = 0; startR < ROWS; startR++) for (let startC = 0; startC < COLS; startC++) {
    if (seen[startR][startC] || isImpassableTile(grid[startR][startC])) continue;
    regions++;
    const stack = [[startR, startC]];
    seen[startR][startC] = true;
    while (stack.length > 0) {
      const [r, c] = stack.pop();
      for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        if (seen[nr][nc] || isImpassableTile(grid[nr][nc])) continue;
        seen[nr][nc] = true;
        stack.push([nr, nc]);
      }
    }
  }
  return regions;
}

// Apply a terrain change. Undo it if it cuts the screen into more parts.
function tryTerrainFeature(grid, paint) {
  const regionsBefore = countWalkableRegions(grid);
  const backup = grid.map(row => [...row]);
  paint();
  if (countWalkableRegions(grid) > regionsBefore) {
    for (let r = 0; r < ROWS; r++) grid[r] = backup[r];
    return false;
  }
  return true;
}

// Deep water pond with a shallow rim.
function paintPond(grid, rng) {
  const height = randomInt(rng, 2, 3), width = randomInt(rng, 3, 5);
  const top = randomInt(rng, 3, ROWS - 3 - height), left = randomInt(rng, 3, COLS - 3 - width);
  const bottom = top + height - 1, right = left + width - 1;
  for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) {
    const isCorner = (r === top || r === bottom) && (c === left || c === right);
    if (isCorner && rng() < 0.5) continue;
    if (grid[r][c] === T.EMPTY) grid[r][c] = T.WATER;
  }
  const rim = [];
  for (let r = top - 1; r <= bottom + 1; r++) for (let c = left - 1; c <= right + 1; c++) {
    if (grid[r][c] !== T.EMPTY) continue;
    const touchesWater = grid[r - 1][c] === T.WATER || grid[r + 1][c] === T.WATER || grid[r][c - 1] === T.WATER || grid[r][c + 1] === T.WATER;
    if (touchesWater && rng() < 0.6) rim.push([r, c]);
  }
  for (const [r, c] of rim) grid[r][c] = T.WATER_SHALLOW;
}

// River across the screen with a two-tile bridge.
// Rivers stay away from the exit gaps (columns 7–12, rows 5–8).
function paintRiver(grid, rng) {
  if (rng() < 0.5) {
    const col = rng() < 0.5 ? randomInt(rng, 3, 5) : randomInt(rng, 14, 16);
    const bridgeRow = randomInt(rng, 3, ROWS - 5);
    for (let r = 1; r <= ROWS - 2; r++)
      grid[r][col] = (r === bridgeRow || r === bridgeRow + 1) ? T.BRIDGE : T.WATER;
  } else {
    const row = rng() < 0.5 ? randomInt(rng, 3, 4) : randomInt(rng, 9, 10);
    const bridgeCol = randomInt(rng, 3, COLS - 5);
    for (let c = 1; c <= COLS - 2; c++)
      grid[row][c] = (c === bridgeCol || c === bridgeCol + 1) ? T.BRIDGE : T.WATER;
  }
}

// Patch of slow, broken ground.
function paintRubble(grid, rng) {
  const centreR = randomInt(rng, 3, ROWS - 4), centreC = randomInt(rng, 3, COLS - 4);
  for (let r = centreR - 1; r <= centreR + 1; r++) for (let c = centreC - 1; c <= centreC + 1; c++)
    if (grid[r][c] === T.EMPTY && rng() < 0.6) grid[r][c] = T.RUBBLE;
}

function addTerrain(grid, rng) {
  const featureRoll = rng();
  if (featureRoll < 0.30) tryTerrainFeature(grid, () => paintPond(grid, rng));
  else if (featureRoll < 0.45) tryTerrainFeature(grid, () => paintRiver(grid, rng));

  const rubblePatches = randomInt(rng, 0, 2);
  for (let i = 0; i < rubblePatches; i++) paintRubble(grid, rng);
}

// --- MAP ---

export function generateMap(seed = 42) {
  const screens = [];
  for (let sy = 0; sy < MAP_SIZE; sy++) {
    screens[sy] = [];
    for (let sx = 0; sx < MAP_SIZE; sx++) {
      const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(T.EMPTY));

      // Border walls — gaps only where adjacent screens exist
      for (let c = 0; c < COLS; c++) {
        const isGap = c >= 7 && c <= 12;
        if (!isGap || sy === 0) grid[0][c] = T.WALL;
        if (!isGap || sy === MAP_SIZE - 1) grid[ROWS - 1][c] = T.WALL;
      }
      for (let r = 0; r < ROWS; r++) {
        const isGap = r >= 5 && r <= 8;
        if (!isGap || sx === 0) grid[r][0] = T.WALL;
        if (!isGap || sx === MAP_SIZE - 1) grid[r][COLS - 1] = T.WALL;
      }

      // Internal walls from seeded RNG
      const rng = mulberry32((seed * 1000 + sy * MAP_SIZE + sx) * 1337 + 42);
      const wallSegments = [];
      for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) {
        const wr = 2 + Math.floor(rng() * (ROWS - 4));
        const wc = 2 + Math.floor(rng() * (COLS - 8));
        const segment = [];
        for (let j = 0; j < 2 + Math.floor(rng() * 4) && wc + j < COLS - 2; j++) { grid[wr][wc + j] = T.WALL; segment.push([wr, wc + j]); }
        wallSegments.push(segment);
      }
      for (let i = 0; i < 1 + Math.floor(rng() * 3); i++) {
        const wr = 2 + Math.floor(rng() * (ROWS - 6));
        const wc = 2 + Math.floor(rng() * (COLS - 4));
        const segment = [];
        for (let j = 0; j < 2 + Math.floor(rng() * 3) && wr + j < ROWS - 2; j++) { grid[wr + j][wc] = T.WALL; segment.push([wr + j, wc]); }
        wallSegments.push(segment);
      }

      // Some wall segments are heavy: mortar cannot crater them
      for (const segment of wallSegments)
        if (rng() < 0.25) for (const [r, c] of segment) grid[r][c] = T.WALL_HEAVY;

      // Water, bridges and rubble
      addTerrain(grid, rng);

      screens[sy][sx] = { grid, enemies: [], craters: [], mines: [] };

      // Clear exit corridors
      for (let c = 7; c <= 12; c++) { if (grid[1][c] === T.WALL) grid[1][c] = T.EMPTY; if (grid[ROWS - 2][c] === T.WALL) grid[ROWS - 2][c] = T.EMPTY; }
      for (let r = 5; r <= 8; r++) { if (grid[r][1] === T.WALL) grid[r][1] = T.EMPTY; if (grid[r][COLS - 2] === T.WALL) grid[r][COLS - 2] = T.EMPTY; }
    }
  }

  // The player starts in the centre of screen [0][0]. Keep that spot open.
  const startGrid = screens[0][0].grid;
  for (let r = 6; r <= 7; r++) for (let c = 9; c <= 10; c++)
    if (isImpassableTile(startGrid[r][c])) startGrid[r][c] = T.EMPTY;

  // One RNG for everything that is placed across the whole map
  const placementRng = mulberry32(seed * 7919 + 17);

  // Place plasma vents
  [[1, 1], [1, 6], [3, 3], [3, 5], [5, 2], [5, 6], [6, 0], [6, 4]].forEach(([vy, vx]) => {
    const scr = screens[vy][vx];
    const pr = 4 + Math.floor(placementRng() * 4), pc = 6 + Math.floor(placementRng() * 6);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
      if (pr + dr >= 0 && pr + dr < ROWS && pc + dc >= 0 && pc + dc < COLS) scr.grid[pr + dr][pc + dc] = T.EMPTY;
    scr.grid[pr][pc] = T.VENT;
    // Gun emplacement on a diagonal from the vent. It must not block a path.
    const rowOffset = placementRng() < 0.5 ? -2 : 2, colOffset = placementRng() < 0.5 ? -2 : 2;
    const gunSpots = [[rowOffset, colOffset], [-rowOffset, colOffset], [rowOffset, -colOffset], [-rowOffset, -colOffset]];
    for (const [dr, dc] of gunSpots) {
      const gr = Math.max(1, Math.min(ROWS - 2, pr + dr)), gc = Math.max(1, Math.min(COLS - 2, pc + dc));
      if (scr.grid[gr][gc] !== T.EMPTY) continue;
      if (tryTerrainFeature(scr.grid, () => { scr.grid[gr][gc] = T.GUN_EMPLACEMENT; })) break;
    }
    // Guards go in after the gun, so no guard starts inside it
    for (let i = 0; i < 4; i++) scr.enemies.push(createEnemy(scr.grid, true, placementRng));
  });

  // Place factories, each on a patterned floor pad
  const fTypes = [T.FACTORY_MORTAR, T.FACTORY_MINE, T.FACTORY_POLYCRETE, T.FACTORY_SHIELD, T.FACTORY_SPEED, T.FACTORY_RICOCHET, T.FACTORY_POLYCRETE, T.FACTORY_MORTAR, T.FACTORY_MINE, T.FACTORY_RICOCHET];
  [[0, 3], [2, 1], [2, 5], [4, 0], [4, 7], [6, 2], [7, 5], [1, 4], [3, 7], [5, 1]].forEach(([fy, fx], i) => {
    const scr = screens[fy][fx];
    for (let a = 0; a < 30; a++) {
      const fr = 3 + Math.floor(placementRng() * (ROWS - 6)), fc = 3 + Math.floor(placementRng() * (COLS - 6));
      if (scr.grid[fr][fc] !== T.EMPTY) continue;
      scr.grid[fr][fc] = fTypes[i % fTypes.length];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
        if (scr.grid[fr + dr][fc + dc] === T.EMPTY) scr.grid[fr + dr][fc + dc] = T.FLOOR_ALT;
      break;
    }
  });

  // Place enemies & mines
  for (let sy = 0; sy < MAP_SIZE; sy++) for (let sx = 0; sx < MAP_SIZE; sx++) {
    const scr = screens[sy][sx];
    const count = 1 + Math.floor(placementRng() * 2) + Math.floor((sy + sx) / 3);
    while (scr.enemies.length < count) scr.enemies.push(createEnemy(scr.grid, false, placementRng));
    const mineCount = Math.floor(placementRng() * 3);
    for (let i = 0; i < mineCount; i++) scr.mines.push(createMine(scr.grid, placementRng));
  }

  return screens;
}
