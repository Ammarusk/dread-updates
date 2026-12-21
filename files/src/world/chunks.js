// DREAD — Chapter 05: chunk streaming manager.
// Chunks load around the player and unload far away, one build per frame
// so crossing a chunk border never freezes the game. LOD by distance:
// 0 full detail near, 1 medium, 2 simplified far (inside the fog).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createChunkTerrain } from './terrain.js';
import { createChunkScatter } from './scatter.js';

export function createChunkManager(scene, savedChanges = new Map(), library = null, groundDetail = null) {
  const SIZE = CONFIG.chunkSize;
  const R = CONFIG.viewRadius;
  const loaded = new Map(); // "cx,cz" -> { group, lod, colliders }
  const key = (cx, cz) => cx + ',' + cz;
  let lastCX = null;
  let lastCZ = null;
  let queue = [];
  let builtTotal = 0;
  let unloadedTotal = 0;

  const lodFor = (cx, cz) => {
    const d = Math.max(Math.abs(cx - lastCX), Math.abs(cz - lastCZ));
    return d <= 1 ? 0 : (d <= 2 ? 1 : 2);
  };

  function build(cx, cz) {
    const lod = lodFor(cx, cz);
    const group = new THREE.Group();
    group.add(createChunkTerrain(cx, cz, SIZE, lod, groundDetail));
    const scatter = createChunkScatter(cx, cz, SIZE, lod, savedChanges.get(key(cx, cz)), library);
    group.add(scatter.group);
    group.position.set(cx * SIZE, 0, cz * SIZE);
    scene.add(group);
    loaded.set(key(cx, cz), { group, lod, colliders: scatter.colliders });
    builtTotal++;
  }

  function unload(k) {
    const chunk = loaded.get(k);
    if (!chunk) return;
    scene.remove(chunk.group);
    chunk.group.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material && !o.material.userData.shared) o.material.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    loaded.delete(k);
    unloadedTotal++;
  }

  function refreshQueue(cx, cz) {
    queue = [];
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        const x = cx + dx;
        const z = cz + dz;
        const existing = loaded.get(key(x, z));
        if (!existing || existing.lod !== lodFor(x, z)) queue.push([x, z]);
      }
    }
    queue.sort((a, b) =>
      (Math.abs(a[0] - cx) + Math.abs(a[1] - cz)) -
      (Math.abs(b[0] - cx) + Math.abs(b[1] - cz)));
    for (const k of [...loaded.keys()]) {
      const [x, z] = k.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > R + 1) unload(k);
    }
  }

  function update(pos) {
    const cx = Math.floor(pos.x / SIZE);
    const cz = Math.floor(pos.z / SIZE);
    if (cx !== lastCX || cz !== lastCZ) {
      const first = lastCX === null;
      lastCX = cx;
      lastCZ = cz;
      refreshQueue(cx, cz);
      if (first) {
        // Build the 3x3 around spawn immediately so the first frame is
        // complete; the rest streams in one chunk per frame.
        const near = queue.filter(([x, z]) =>
          Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= 1);
        queue = queue.filter(([x, z]) =>
          Math.max(Math.abs(x - cx), Math.abs(z - cz)) > 1);
        for (const [x, z] of near) {
          if (!loaded.has(key(x, z))) build(x, z);
        }
      }
    }
    // At most one chunk build per frame: no freeze at borders.
    if (queue.length) {
      const [x, z] = queue.shift();
      const existing = loaded.get(key(x, z));
      if (existing && existing.lod !== lodFor(x, z)) unload(key(x, z));
      if (!loaded.has(key(x, z))) build(x, z);
    }
  }

  // Colliders from the player's chunk and its neighbours only.
  function nearbyColliders(pos) {
    const cx = Math.floor(pos.x / SIZE);
    const cz = Math.floor(pos.z / SIZE);
    const out = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = loaded.get(key(cx + dx, cz + dz));
        if (chunk) out.push(...chunk.colliders);
      }
    }
    return out;
  }

  function stats() {
    let meshes = 0;
    scene.traverse((o) => { if (o.isMesh) meshes++; });
    return {
      chunks: loaded.size,
      queued: queue.length,
      builtTotal,
      unloadedTotal,
      meshes,
    };
  }

  return { update, loaded, nearbyColliders, stats, savedChanges };
}
