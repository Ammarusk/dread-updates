// DREAD — Chapter 02: First 3D Scene.
// Scene, perspective camera, renderer, sky/fog, sun + shadows.
// The world itself (terrain/water/scatter) is added by main.js (Ch. 04).
import * as THREE from 'three';
import { CONFIG } from './config.js';

export function createScene(canvas) {
  if (!canvas) throw new Error('Game canvas is missing.');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatioCap));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const horizonColor = new THREE.Color(0xd8d9c8); // warm pale horizon
  scene.background = horizonColor.clone();
  scene.fog = new THREE.FogExp2(horizonColor, 0.0026);
  // Gradient sky dome for atmospheric depth (one draw call, no texture).
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2400, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x87a9c4) },
        horizon: { value: horizonColor.clone() },
        ground: { value: new THREE.Color(0x9aa58c) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 top; uniform vec3 horizon; uniform vec3 ground;
        void main(){ float h=normalize(vP).y;
          vec3 c=h>0.0?mix(horizon,top,pow(h,0.55)):mix(horizon,ground,min(1.0,-h*3.0));
          gl_FragColor=vec4(c,1.0); }`,
    }));
  sky.frustumCulled = false;
  scene.add(sky);

  const camera = new THREE.PerspectiveCamera(
    CONFIG.fov,
    window.innerWidth / window.innerHeight,
    CONFIG.near,
    CONFIG.far,
  );
  camera.position.set(0, 2.2, 7);
  camera.lookAt(0, 0.9, 0);

  const sun = new THREE.DirectionalLight(0xffe8c4, 3.0);
  sun.position.set(30, 45, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xd6e6f0, 0x66785a, 1.65));

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatioCap));
    renderer.setSize(width, height);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  return { renderer, scene, camera, sun, resize };
}
