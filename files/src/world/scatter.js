// DREAD — Chapter 06: per-chunk environment scatter from the asset library.
// Deterministic placement from chunk coordinates; model variants, scale,
// rotation and tint vary per instance so the forest does not repeat.
import * as THREE from 'three';
import { heightAt, noise, slopeAt } from './terrain.js';

export function createChunkScatter(cx, cz, size, lod, changes, library) {
  const group = new THREE.Group();
  const colliders = [];
  const removed = changes?.removedIds;
  let seed = (Math.imul(cx, 374761393) + Math.imul(cz, 668265263)) >>> 0 || 1;
  const rnd = () => {
    seed = (Math.imul(seed, 16807) >>> 0) % 2147483647 || 1;
    return seed / 2147483647;
  };
  const placements = new Map(); // model name -> placement list
  const place = (name, wx, wz, scale, scaleY, sink = 0.4) => {
    if (!placements.has(name)) placements.set(name, []);
    placements.get(name).push({
      x: wx - cx * size,
      y: heightAt(wx, wz) - sink, // embedded base, no floating edges
      z: wz - cz * size,
      scale,
      scaleY: scaleY ?? scale,
      rotY: rnd() * Math.PI * 2,
      // subtle natural tint variation
      tint: [0.26 + rnd() * 0.06, 0.06 + rnd() * 0.10, 0.95 + rnd() * 0.05],
    });
  };

  // --- Trees: pine variants, broadleaf, occasional dead tree ---
  const treeTarget = [8, 5, 3][lod] ?? 3; // 4k-tri imported pine
  let trees = 0;
  for (let n = 0; n < treeTarget * 6 && trees < treeTarget; n++) {
    const x = cx * size + rnd() * size;
    const z = cz * size + rnd() * size;
    const h = heightAt(x, z);
    if (h < 1.6 || h > 42 || slopeAt(x, z) > 0.62) continue; // normal.y>=0.85
    if (noise(x * 0.015 + 9, z * 0.015) < 0.32 && rnd() < 0.7) continue;
    if (removed?.has(`tree-${n}`)) continue;
    const roll = rnd();
    // Far LOD uses fewer variants: fewer instanced meshes per chunk.
    const name = 'pine_owner'; // only the imported pine, no small trees
    const s = 0.85 + rnd() * 0.5; // 0.85x-1.35x old-growth variation
    place(name, x, z, s, s * (0.9 + rnd() * 0.35));
    colliders.push({ x, z, r: 0.45 * s, id: `tree-${n}` });
    trees++;
  }

  // --- Rocks: four variants, all LODs ---
  const rockTarget = [5, 3, 2][lod] ?? 2;
  for (let n = 0; n < rockTarget; n++) {
    const x = cx * size + rnd() * size;
    const z = cz * size + rnd() * size;
    if (removed?.has(`rock-${n}`)) continue;
    const rh = heightAt(x, z);
    if (rh < 0.4 || rh > 52 || slopeAt(x, z) > 0.62) continue; // normal.y>=0.85
    const s = 0.4 + rnd() * 1.8;
    place('rock_owner', x, z, s * 0.8, s * 0.8 * (0.7 + rnd() * 0.5), 1.1); // deep sink, cut base
    if (s > 1) colliders.push({ x, z, r: s * 0.85, id: `rock-${n}` });
  }

  // --- Undergrowth near the player ---
  if (lod === 0) {
    let ferns = 0;
    for (let n = 0; n < 60 && ferns < 10; n++) {
      const x = cx * size + rnd() * size;
      const z = cz * size + rnd() * size;
      const fh = heightAt(x, z);
      if (fh < 1.4 || fh > 34 || slopeAt(x, z) > 0.62) continue; // normal.y>=0.85
      place('fern_owner', x, z, 0.8 + rnd() * 0.9);
      ferns++;
    }
    // Occasional fallen log in the forest
    if (rnd() < 0.45) {
      const x = cx * size + rnd() * size;
      const z = cz * size + rnd() * size;
      if (heightAt(x, z) > 1.2) {
        place('fallen_log', x, z, 0.9 + rnd() * 0.5);
        colliders.push({ x, z, r: 1.1, id: 'log-0' });
      }
    }
  }

  for (const [name, list] of placements) {
    const noShadow = ['grass_tuft', 'fern', 'bush', 'fern_owner', 'pine_owner', 'grass_chunk'].includes(name);
    group.add(library.instanced(name, list, { shadow: !noShadow }));
  }
  return { group, colliders };
}

// Push the player out of trunk/rock circles; no crossing, no jitter.
export function resolveCollisions(pos, colliders, radius = 0.42) {
  for (const c of colliders) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const min = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      pos.x = c.x + (dx / d) * min;
      pos.z = c.z + (dz / d) * min;
    }
  }
}
