// DREAD — single entry point (Chapter 06: Asset Pipeline and
// Environment Library). Original GLB models + PBR textures stream in
// chunks; Chapters 01–05 systems preserved.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { checkForUpdate } from './update.js';
import { createScene } from './scene.js';
import { startLoop } from './loop.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { heightAt, findSpawn } from './world/terrain.js';
import { createWater } from './world/water.js';
import { resolveCollisions } from './world/scatter.js';
import { createChunkManager } from './world/chunks.js';
import { createAssetLibrary } from './assets.js';
let createViewmodel;
const _patch = localStorage.getItem('dread_patch');
if (_patch) {
  const _fixed = _patch
    .replaceAll("from 'three'", "from 'https://appassets.androidplatform.net/assets/vendor/three.module.js'")
    .replaceAll('from "three"', "from 'https://appassets.androidplatform.net/assets/vendor/three.module.js'")
    .replaceAll('three/addons/', 'https://appassets.androidplatform.net/assets/vendor/addons/');
  const _url = URL.createObjectURL(new Blob([_fixed], { type: 'text/javascript' }));
  ({ createViewmodel } = await import(_url));
} else {
  ({ createViewmodel } = await import('./viewmodel.js'));
}

const boot = document.getElementById('boot');
const status = document.getElementById('boot-status');

async function start() {
  const S = createScene(document.getElementById('game'));

  // Chapter 06: load the environment library before building the world.
  const library = createAssetLibrary(S.renderer);
  if (status) status.textContent = 'loading environment…';
  await library.loadAll((done, total) => {
    if (status) status.textContent = `loading environment ${done}/${total}`;
  });
  const groundDetail = {
    color: await library.loadTexture('ground_detail_color'),
    normal: await library.loadTexture('ground_detail_normal', { srgb: false }),
    rock: await library.loadTexture('rock_color'),
  };
  const water = createWater();
  S.scene.add(water);

  // Per-chunk player changes (removed items) survive chunk reloads;
  // permanent saving arrives in Chapter 13.
  const savedChanges = new Map();
  const chunks = createChunkManager(S.scene, savedChanges, library, groundDetail);

  const input = createInput();
  const viewmodel = createViewmodel(S.renderer);
  if (status) status.textContent = 'loading hands…';
  viewmodel.ready.catch(() => {});
  const spawn = findSpawn();
  const player = createPlayer(S.camera, input, heightAt, [], {
    x: spawn.x, z: spawn.z, yaw: Math.PI,
  });

  chunks.update(player.pos);
  S.renderer.render(S.scene, S.camera);
  if (boot) boot.remove();

  let elapsed = 0;
  const loop = startLoop(
    (dt) => {
      player.update(dt);
      resolveCollisions(player.pos, chunks.nearbyColliders(player.pos));
    },
    (dt) => {
      elapsed += dt;
      chunks.update(player.pos);
      water.userData.update(elapsed);
      // Water and shadows follow the player through the streamed world.
      water.position.x = Math.round(player.pos.x / 64) * 64;
      water.position.z = Math.round(player.pos.z / 64) * 64;
      S.sun.position.set(player.pos.x + 30, 45, player.pos.z + 18);
      S.sun.target.position.set(player.pos.x, 0, player.pos.z);
      S.sun.target.updateMatrixWorld();
      try { viewmodel.update(dt, {
        speed: Math.hypot(player.vel.x, player.vel.z),
        grounded: player.grounded,
        crouch: input.crouch,
        inWater: heightAt(player.pos.x, player.pos.z) < -0.3,
        velY: player.vel.y,
        pitch: player.pitch,
      }); } catch (e) { console.warn('vm', e); }
      S.renderer.render(S.scene, S.camera);
      try { viewmodel.render(); } catch (e) { console.warn('vmr', e); }
    },
  );

  console.log('DREAD', CONFIG.version, 'three r' + THREE.REVISION,
    'chapter 07 viewmodel ready', library.loaded().length + ' models', chunks.stats());
  window.__DREAD__ = Object.freeze({
    version: CONFIG.version,
    chapter: CONFIG.chapter,
    threeRevision: THREE.REVISION,
    ready: true,
    player,
    viewmodel,
    chunks,
    heightAt,
    get fps() { return loop.fps; },
  });
}
start().catch((error) => {
  console.error('DREAD boot failed:', error);
  if (boot && status) {
    boot.classList.add('error');
    status.textContent = 'Could not start DREAD on this device.';
  }
  window.__DREAD__ = Object.freeze({ ready: false, error: String(error) });
});

const updBtn = document.createElement('button');
updBtn.textContent = 'UPDATE';
updBtn.style.cssText = 'position:fixed;left:16px;top:16px;width:90px;height:56px;z-index:99;background:rgba(34,37,43,.8);color:#fff;border:1px solid #555;border-radius:8px;font-size:14px';
updBtn.onclick = () => checkForUpdate(t => { updBtn.textContent = t; });
document.body.appendChild(updBtn);

const buildTag = document.createElement('div');
buildTag.textContent = 'BUILD 0.8.3';
buildTag.style.cssText = 'position:fixed;right:16px;top:16px;z-index:99;color:#fff;background:rgba(0,0,0,.6);padding:6px 10px;border-radius:6px;font-size:14px';
document.body.appendChild(buildTag);
console.log('DREAD BUILD 0.8.3');
