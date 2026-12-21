// DREAD — Chapter 04: water surface at y = 0 with gentle waves.
import * as THREE from 'three';

export function createWater() {
  const geo = new THREE.PlaneGeometry(900, 900, 48, 48);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0x2e4a52,
    transparent: true,
    opacity: 0.82,
    roughness: 0.18,
    metalness: 0.05,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.name = 'water';

  const base = geo.attributes.position.array.slice();
  mesh.userData.update = (t) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      p.setZ(i, Math.sin(x * 0.08 + t * 1.3) * 0.07
              + Math.cos(y * 0.06 + t) * 0.07);
    }
    p.needsUpdate = true;
  };
  return mesh;
}
