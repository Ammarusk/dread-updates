// DREAD — Chapter 04: terrain.
// heightAt() is the single source of truth for ground height: the mesh,
// the player, and every scattered object use this exact function.
import * as THREE from 'three';

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function noise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  return hash(xi, zi) * (1 - u) * (1 - v) + hash(xi + 1, zi) * u * (1 - v)
       + hash(xi, zi + 1) * (1 - u) * v + hash(xi + 1, zi + 1) * u * v;
}

// --- Survival Terrain system (owner order 2026-12-20) ---
// Seeded simplex fbm island: central ridged mountain, rolling hills,
// valleys, radial falloff to beaches and ocean at y = 0.
// World is a 1000x1000 island centred on origin; chunk streaming
// (Chapter 05) samples this same heightAt, so edges match exactly.
const _perm = new Uint8Array(512);
{
  let seed = 1337;
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) _perm[i] = p[i & 255];
}
const _GRAD = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
function simplex2(x, y) {
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
  const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
  const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
  let n = 0;
  for (const [di, dj] of [[0,0],[i1,j1],[1,1]]) {
    const dx = x0 - di + G2 * (di + dj), dy = y0 - dj + G2 * (di + dj);
    let tt = 0.5 - dx * dx - dy * dy;
    if (tt > 0) { tt *= tt;
      const g = _GRAD[_perm[(i + di + _perm[(j + dj) & 255]) & 255] & 7];
      n += tt * tt * (g[0] * dx + g[1] * dy); }
  }
  return 70 * n;
}
function fbm(x, y, octaves = 5) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * simplex2(x * freq, y * freq); norm += amp;
    amp *= 0.5; freq *= 2.02;
  }
  return sum / norm;
}
export const WORLD_SIZE = 4000; // vast continent, no ocean borders
export function heightAt(x, z) {
  // Continental landmass: wide plains, rolling hills, valleys and
  // mountain ranges from layered simplex noise. No radial falloff,
  // so land extends to the fog horizon in every direction.
  const plains = fbm(x * 0.00045 + 10, z * 0.00045 + 10, 4) * 9;
  const hills = fbm(x * 0.0016 - 4, z * 0.0016 + 7, 5);
  const ridgeRaw = 1 - Math.abs(fbm(x * 0.0007 + 30, z * 0.0007 - 12, 4));
  const mountains = Math.pow(Math.max(ridgeRaw, 0), 3.2) * 85;
  const detail = fbm(x * 0.02, z * 0.02, 3) * 0.8;
  let h = 7 + plains + Math.max(hills, -0.35) * 16 + mountains + detail;
  // Soft-clamp extremes: natural rounded peaks, no jagged spikes.
  h = 95 * Math.tanh(h / 95);
  // Occasional low inland basins dip to lake level (water y=0).
  const basin = fbm(x * 0.00035 - 50, z * 0.00035 + 60, 3);
  if (basin < -0.55) h -= (-0.55 - basin) * 26;
  return h;
}
export function slopeAt(x, z) {
  const e = 1.6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.sqrt(dx * dx + dz * dz) / (2 * e);
}
// Beach spawn on the south coast, facing inland (+z toward centre).
export function findSpawn() {
  for (let r = 0; r < 900; r += 24) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h > 4 && h < 16 && slopeAt(x, z) < 0.22) return { x, z, yaw: 0 };
    }
  }
  return { x: 0, z: 0, yaw: 0 };
}

export function createTerrain() {
  const geo = new THREE.PlaneGeometry(420, 420, 180, 180);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const colors = [];

  const wetSand = new THREE.Color(0xa68d63);
  const sand = new THREE.Color(0xc9b083);
  const grass = new THREE.Color(0x4a5d3a);
  const deepGrass = new THREE.Color(0x35482c);
  const rock = new THREE.Color(0x6e6a60);
  const c = new THREE.Color();

  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const h = heightAt(x, z);
    p.setY(i, h);

    if (h < 0.25) c.copy(wetSand).lerp(sand, THREE.MathUtils.clamp((h + 0.6) / 0.85, 0, 1));
    else if (h < 1.1) c.copy(sand).lerp(grass, (h - 0.25) / 0.85);
    else c.copy(grass).lerp(deepGrass, noise(x * 0.03 + 40, z * 0.03));
    if (h > 7.5) c.lerp(rock, Math.min(1, (h - 7.5) / 4));
    // Fine detail variation so large areas do not look flat-coloured.
    c.offsetHSL(0, 0, (noise(x * 0.35, z * 0.35) - 0.5) * 0.055);
    colors.push(c.r, c.g, c.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  }));
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// Chapter 05: build one chunk's terrain mesh in world coordinates.
// The group is positioned at (cx*size, 0, cz*size) by the chunk manager;
// heights/colours use global heightAt, so chunk edges match exactly.
export function createChunkTerrain(cx, cz, size, lod, groundDetail = null) {
  const seg = [24, 14, 8][lod] ?? 8;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const colors = [];
  const wetSand = new THREE.Color(0xa68d63);
  const sand = new THREE.Color(0xc9b083);
  const grass = new THREE.Color(0x4a5d3a);
  const deepGrass = new THREE.Color(0x35482c);
  const rock = new THREE.Color(0x6e6a60);
  const c = new THREE.Color();
  // Group sits at (cx*size, cz*size) and geometry spans -size/2..+size/2,
  // so world coordinate = local + cx*size. (A +size/2 offset here shifted
  // the terrain 32 m from its heights/scatter and flooded the beach.)
  const ox = cx * size;
  const oz = cz * size;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + ox;
    const z = p.getZ(i) + oz;
    const h = heightAt(x, z);
    p.setY(i, h);
    if (h < 0.25) c.copy(wetSand).lerp(sand, THREE.MathUtils.clamp((h + 0.6) / 0.85, 0, 1));
    else if (h < 1.1) c.copy(sand).lerp(grass, (h - 0.25) / 0.85);
    else {
      c.copy(grass).lerp(deepGrass, noise(x * 0.03 + 40, z * 0.03));
      // Natural patches: dry grass, moss, bare earth.
      const patch = noise(x * 0.045 + 90, z * 0.045);
      if (patch > 0.62) c.lerp(new THREE.Color(0x7a7a48), (patch - 0.62) * 1.6);
      const dirt = noise(x * 0.08 + 160, z * 0.08);
      if (dirt > 0.7) c.lerp(new THREE.Color(0x5d4c36), (dirt - 0.7) * 2.0);
    }
    const slope = slopeAt(x, z);
    c.lerp(rock, THREE.MathUtils.smoothstep(slope, 0.42, 0.85) * 0.9);
    c.lerp(new THREE.Color(0x57544e), THREE.MathUtils.smoothstep(slope, 0.85, 1.5) * 0.7);
    c.lerp(new THREE.Color(0xeef2f2),
      THREE.MathUtils.smoothstep(h, 46, 60) * (1 - THREE.MathUtils.smoothstep(slope, 0.42, 0.85) * 0.55));
    c.offsetHSL(0, 0, (noise(x * 0.35, z * 0.35) - 0.5) * 0.09);
    // Owner ground texture carries the colour; vertex colour is a tint.
    if (groundDetail && h >= 1.1) c.lerp(new THREE.Color(0xffffff), 0.62);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) + cx) * size / 2, (uv.getY(i) + cz) * size / 2);
  }
  geo.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0,
  });
  if (groundDetail) {
    // PBR detail maps multiply the vertex colours (Chapter 06).
    material.map = groundDetail.color;
    // Anti-tiling + slope rock (owner fix 2026-12-20): blend a large
    // macro UV scale with a rotated fine micro scale so no square grid
    // repeats, and blend rugged gray rock by world-normal slope.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRockMap = { value: groundDetail.rock };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldNormal;\nvarying vec2 vGroundUv;')
        .replace('#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGroundUv = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>',
          '#include <common>\nuniform sampler2D uRockMap;\nvarying vec3 vWorldNormal;\nvarying vec2 vGroundUv;')
        .replace('#include <map_fragment>', `
          vec2 macroUv = mat2(0.80, -0.60, 0.60, 0.80) * vGroundUv * 0.11;
          vec2 microUv = mat2(0.94, 0.34, -0.34, 0.94) * vGroundUv;
          vec4 macroTex = texture2D(map, macroUv);
          vec4 microTex = texture2D(map, microUv);
          vec4 sampledDiffuseColor = mix(macroTex, microTex, 0.55);
          float slopeF = 1.0 - clamp(normalize(vWorldNormal).y, 0.0, 1.0);
          float rockBlend = smoothstep(0.35, 0.55, slopeF);
          // True world-space tri-planar rock projection (no stretching).
          vec3 wn = abs(normalize(vWorldNormal));
          wn = pow(wn, vec3(4.0)); wn /= (wn.x + wn.y + wn.z);
          vec2 triScale = vGroundUv * 0.5;
          vec4 rockTex = texture2D(uRockMap, vec2(triScale.x, vGroundUv.y * 0.5)) * wn.z
                       + texture2D(uRockMap, vec2(triScale.y, vGroundUv.x * 0.5)) * wn.x
                       + texture2D(uRockMap, triScale) * wn.y;
          sampledDiffuseColor = mix(sampledDiffuseColor, rockTex, rockBlend);
          diffuseColor *= sampledDiffuseColor;`);
    };
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.material.userData.shared = false;
  mesh.receiveShadow = true;
  mesh.name = `terrain-${cx},${cz}`;
  return mesh;
}
