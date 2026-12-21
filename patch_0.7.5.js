// DREAD — Chapter 07 (corrective): articulated first-person rig.
// Each arm is an independent joint chain: shoulder -> elbow -> wrist
// -> finger joints. Animations rotate joints (never move the whole
// viewmodel as one rigid object) and sync to the player controller.
// Separate scene/camera, depth cleared: never clips into the world.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function canvasTex(size, painter) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  painter(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function noiseTex(base, vary, seed) {
  let s = seed;
  const rnd = () => { s = (Math.imul(s, 16807) % 2147483647) || 1; return s / 2147483647; };
  return canvasTex(256, (ctx, size) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 5200; i++) {
      const v = (rnd() - 0.5) * vary;
      ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 245 : 0},${v > 0 ? 230 : 0},${Math.abs(v)})`;
      ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  });
}

// One articulated arm. side: +1 right, -1 left.
// Shoulder sits low/outside frame; elbow bends forearm up into view;
// wrist orients the hand; finger joints curl independently.
function buildArm(side, mats) {
  const shoulder = new THREE.Group();
  shoulder.name = side > 0 ? 'shoulder_R' : 'shoulder_L';
  shoulder.position.set(side * 0.3, -0.28, -0.48);

  // Upper arm (sleeve), pointing down-forward from shoulder.
  const upper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.048, 0.3, 14, 4), mats.cloth);
  upper.position.y = -0.15;
  shoulder.add(upper);

  const elbow = new THREE.Group();
  elbow.name = side > 0 ? 'elbow_R' : 'elbow_L';
  elbow.position.y = -0.3;
  shoulder.add(elbow);

  // Forearm (sleeve tapering to wrist), extends along +Y of elbow space.
  const forearm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.047, 0.28, 14, 4), mats.cloth);
  forearm.position.y = 0.14;
  elbow.add(forearm);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.011, 8, 18), mats.rope);
  cuff.position.y = 0.265;
  cuff.rotation.x = Math.PI / 2;
  elbow.add(cuff);

  const wrist = new THREE.Group();
  wrist.name = side > 0 ? 'wrist_R' : 'wrist_L';
  wrist.position.y = 0.29;
  elbow.add(wrist);

  // Hand: palm + knuckle row; fingers hang from knuckle joints.
  const hand = new THREE.Group();
  hand.name = side > 0 ? 'hand_R' : 'hand_L';
  wrist.add(hand);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 12), mats.skin);
  palm.scale.set(0.85, 1.2, 0.55);
  palm.position.y = 0.045;
  hand.add(palm);
  const fingers = [];
  const fingerX = [-0.03, -0.01, 0.01, 0.03];
  const fingerLen = [0.038, 0.046, 0.044, 0.034];
  for (let f = 0; f < 4; f++) {
    const knuckle = new THREE.Group();
    knuckle.position.set(side * fingerX[f], 0.095, 0.004);
    hand.add(knuckle);
    let parent = knuckle;
    const joints = [knuckle];
    for (let seg = 0; seg < 3; seg++) {
      const segLen = fingerLen[f] * (1 - seg * 0.24);
      const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0095 - seg * 0.0016, segLen, 4, 10), mats.skin);
      mesh.position.y = segLen / 2;
      parent.add(mesh);
      if (seg < 2) {
        const joint = new THREE.Group();
        joint.position.y = segLen + 0.008;
        parent.add(joint);
        joints.push(joint);
        parent = joint;
      }
    }
    fingers.push(joints);
  }
  // Thumb on inner side, two joints.
  const thumbBase = new THREE.Group();
  thumbBase.position.set(side * -0.038, 0.035, 0.012);
  thumbBase.rotation.z = side * 0.85;
  hand.add(thumbBase);
  const thumbMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.011, 0.034, 4, 10), mats.skin);
  thumbMesh.position.y = 0.02;
  thumbBase.add(thumbMesh);
  const thumbJoint = new THREE.Group();
  thumbJoint.position.y = 0.045;
  thumbBase.add(thumbJoint);
  const thumbTip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0095, 0.026, 4, 10), mats.skin);
  thumbTip.position.y = 0.016;
  thumbJoint.add(thumbTip);

  shoulder.traverse((o) => {
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; }
  });
  return { side, shoulder, elbow, wrist, hand, fingers, thumbBase, thumbJoint };
}

// Resting pose per arm (joint angles, radians).
function poseArm(arm, p) {
  arm.shoulder.rotation.set(p.shX, p.shY, arm.side * p.shZ);
  arm.elbow.rotation.set(p.elX, 0, arm.side * p.elZ);
  arm.wrist.rotation.set(p.wrX, arm.side * p.wrY, arm.side * p.wrZ);
  const curl = p.curl;
  arm.fingers.forEach((joints, f) => {
    const spread = (f - 1.5) * 0.045;
    joints[0].rotation.set(-curl * 0.75, 0, arm.side * spread);
    joints[1].rotation.set(-curl * 0.95, 0, 0);
    joints[2].rotation.set(-curl * 0.7, 0, 0);
  });
  arm.thumbBase.rotation.x = -curl * 0.45;
  arm.thumbJoint.rotation.x = -curl * 0.6;
}
const REST = {
  shX: 0.55, shY: 0, shZ: 0.38,
  elX: -1.85, elZ: 0.12,
  wrX: 0.55, wrY: 0.25, wrZ: 0.15,
  curl: 0.55,
};

export function createViewmodel(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    58, window.innerWidth / window.innerHeight, 0.01, 10);
  scene.add(new THREE.HemisphereLight(0xd6e6f0, 0x55684a, 1.9));
  const sun = new THREE.DirectionalLight(0xffe8c4, 2.6);
  sun.position.set(0.6, 1.2, 0.4);
  scene.add(sun);

  const mats = {
    skin: new THREE.MeshStandardMaterial({
      map: noiseTex('#9a6b4f', 0.16, 11), roughness: 0.9, metalness: 0 }),
    cloth: new THREE.MeshStandardMaterial({
      map: noiseTex('#454b54', 0.22, 23), roughness: 0.95, metalness: 0 }),
    rope: new THREE.MeshStandardMaterial({
      map: noiseTex('#8a7a5c', 0.26, 41), roughness: 1.0, metalness: 0 }),
  };

  const armR = buildArm(1, mats);
  const armL = buildArm(-1, mats);
  armR.shoulder.visible = false;
  armL.shoulder.visible = false;
  scene.add(armR.shoulder, armL.shoulder);
  // Owner-supplied rigged FPS hands (DavidFischer, CC-BY-4.0),
  // 8.1k tris, full bone rig: arms, hands, every finger joint.
  // Body and rigged hands are separate groups (independent framing)
  // driven by the same state values in update(), so they stay synced.
  const VM = { x: 0, y: -1.35, z: -0.55, scale: 0.85, rotY: Math.PI };
  const bones = {};
  const rigHands = new THREE.Group();
  rigHands.position.set(VM.x, VM.y, VM.z);
  rigHands.rotation.set(0, VM.rotY, 0);
  rigHands.scale.setScalar(VM.scale);
  scene.add(rigHands);
  // Load the owner's rigged hands model (empty hands only: no tools).
  // Awaited by main.js before boot completes, so the hands are present
  // from the first frame and a load failure is never silent.
  const ready = new GLTFLoader().loadAsync('assets/models/bamen_arms.glb')
    .then((gltf) => {
      if (gltf.animations && gltf.animations.length) {
        const mixer = new THREE.AnimationMixer(gltf.scene);
        mixer.clipAction(gltf.animations[0]).play();
        mixer.update(0.01);
        mixer.stopAllAction();
      }
      gltf.scene.traverse((o) => {
        if (o.isBone) {
          bones[o.name] = o;
          o.userData.rest = o.rotation.clone();
        }
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
          // Weathered sleeves on the arms, skin only on hands/fingers:
          // colour each vertex by its dominant bone.
          const geo = o.geometry;
          const idx = geo.attributes.skinIndex;
          const wgt = geo.attributes.skinWeight;
          if (idx && wgt && o.skeleton) {
            const sleeve = new THREE.Color('#454b54');
            const skin = new THREE.Color('#a9744f');
            const colors = new Float32Array(idx.count * 3);
            for (let i = 0; i < idx.count; i++) {
              let best = 0, bestW = -1;
              for (let k = 0; k < 4; k++) {
                if (wgt.getComponent(i, k) > bestW) {
                  bestW = wgt.getComponent(i, k);
                  best = idx.getComponent(i, k);
                }
              }
              const boneName = o.skeleton.bones[best]?.name || '';
              const c = /clavicle|deltoid|upper_arm|forearm[RL]_/.test(boneName)
                ? sleeve : skin;
              colors.set([c.r, c.g, c.b], i * 3);
            }
            geo.setAttribute('color',
              new THREE.BufferAttribute(colors, 3));
          }
          if (o.material) {
            o.material = o.material.clone();
            o.material.vertexColors = false;
            o.material.color.set('#ffffff');
            o.material.roughness = 0.92;
            o.material.metalness = 0;
          }
        }
      });
      rigHands.add(gltf.scene);
      // Full reorientation (0.7.20). Root cause of the floating arms:
      // the model rests in an A-pose (arms spread sideways from a
      // chest origin) and its arm chain (clavicle->forearm) and hand
      // chain (forearm001->hand) are SEPARATE root children, aligned
      // only at rest — rotating one chain leaves the other behind.
      // So rotate BOTH chains by the same quaternion about the
      // clavicle pivot: arms swing forward/down/inward, hands end in
      // the lower foreground, elbows out. The posed transform becomes
      // each bone's new rest, so state animation in update() layers
      // on top instead of resetting to the A-pose.
      const poseSides = [
        { mir: 1, clav: 'clavicleR_01', handRoot: 'forearmR001_09' },
        { mir: -1, clav: 'clavicleL_05', handRoot: 'forearmL001_030' },
      ];
      for (const s of poseSides) {
        const clav = bones[s.clav];
        const handRoot = bones[s.handRoot];
        if (!clav || !handRoot) continue;
        const q = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.6 * s.mir)
          .multiply(new THREE.Quaternion()
            .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.4 * s.mir));
        const pivot = clav.position.clone();
        for (const bone of [clav, handRoot]) {
          bone.quaternion.premultiply(q);
          bone.position.sub(pivot).applyQuaternion(q).add(pivot);
          bone.userData.rest = bone.rotation.clone();
        }
      }
      // sleeveExt kept hidden: tube/cap versions looked worse in preview
      return Object.keys(bones).length;
    });
  // Tool socket in the right hand for future tools/interactions.
  const toolSocket = new THREE.Group();
  toolSocket.name = 'tool_socket';
  toolSocket.position.set(0, 0.06, 0.02);
  armR.hand.add(toolSocket);
  let equipped = null;
  function equip(object3D) {
    if (equipped) toolSocket.remove(equipped);
    equipped = object3D || null;
    if (equipped) toolSocket.add(equipped);
  }

  let time = 0, phase = 0, landT = -1, wasGrounded = true, interactT = -1;
  let blend = { move: 0, run: 0, crouch: 0, air: 0 };
  function interact() { if (interactT < 0) interactT = 0; }

  // state: {speed, grounded, crouch, inWater, velY}
  function update(dt, state = {}) {
    time += dt;
    const speed = state.speed || 0;
    const grounded = state.grounded !== false;
    if (grounded && !wasGrounded) landT = 0;
    wasGrounded = grounded;
    const moving = speed > 0.4 && grounded;
    if (moving) phase += dt * (3.6 + speed * 0.95);
    const target = {
      move: moving ? Math.min(1, speed / 4.3) : 0,
      run: moving ? THREE.MathUtils.clamp((speed - 4.3) / 2.9, 0, 1) : 0,
      crouch: state.crouch ? 1 : 0,
      air: grounded ? 0 : 1,
    };
    for (const k in blend) {
      blend[k] += (target[k] - blend[k]) * Math.min(1, dt * 6);
    }
    let land = 0;
    if (landT >= 0) {
      landT += dt / 0.36;
      land = Math.sin(Math.min(1, landT) * Math.PI);
      if (landT >= 1) landT = -1;
    }
    let reach = 0;
    if (interactT >= 0) {
      interactT += dt / 0.55;
      reach = Math.sin(Math.min(1, interactT) * Math.PI);
      if (interactT >= 1) interactT = -1;
    }
    const breath = Math.sin(time * 1.55) * 0.02;
    const velY = state.velY || 0;
    const airPitch = blend.air * THREE.MathUtils.clamp(-velY * 0.045, -0.4, 0.5);
    const swingAmp = blend.move * (0.16 + blend.run * 0.17);

    for (const arm of [armR, armL]) {
      const dir = arm.side; // arms swing in opposition
      const swing = Math.sin(phase) * dir * swingAmp;
      const lift = Math.max(0, Math.cos(phase) * dir) * swingAmp * 0.5;
      const isR = arm.side > 0;
      poseArm(arm, {
        shX: REST.shX + breath + swing
             + airPitch * 0.7 - land * 0.22
             + blend.crouch * 0.18 - (isR ? reach * 0.55 : 0),
        shY: dir * (blend.run * 0.12),
        shZ: REST.shZ - blend.run * 0.1 + blend.air * 0.22
             + land * 0.14 + blend.crouch * 0.06,
        elX: REST.elX - lift - blend.run * 0.35
             - blend.air * 0.3 + land * 0.3
             - blend.crouch * 0.15 + (isR ? reach * 0.7 : 0),
        elZ: REST.elZ,
        wrX: REST.wrX + Math.sin(phase + dir) * swingAmp * 0.35
             + airPitch * 0.4 - land * 0.25,
        wrY: REST.wrY,
        wrZ: REST.wrZ + breath * 0.6,
        curl: REST.curl + blend.run * 0.22 + land * 0.25
              - (isR ? reach * 0.3 : 0)
              + Math.sin(time * 1.55 + dir) * 0.03,
      });
      arm.shoulder.position.y = -0.28 - blend.crouch * 0.05
        - land * 0.045 + breath * 0.25;
    }
    // Body + rigged hands share the same state animation (synced).
    // Body sits below frame looking straight; pitching the view down
    // rotates it up into frame. Hands stay screen-anchored (FPS style)
    // with a slight pitch lag.
    const swing = Math.sin(phase) * swingAmp;
    const bob = breath * 0.4
      - Math.abs(Math.cos(phase)) * swingAmp * 0.18
      - blend.crouch * 0.05 - land * 0.05 + airPitch * 0.06;
    const pitch = state.pitch || 0;
    rigHands.position.set(
      VM.x + swing * 0.35, VM.y + bob, VM.z - reach * 0.08);
    rigHands.rotation.set(
      -0.15 + pitch * 0.18 + airPitch * 0.5 - land * 0.18
        + blend.crouch * 0.12,
      VM.rotY + swing * 0.4,
      Math.sin(phase) * swingAmp * 0.25);
    // Drive the real skeleton: alternating arm swing, finger curl.
    const curl = 0.35 + blend.run * 0.3 + land * 0.3
      + Math.sin(time * 1.55) * 0.04;
    for (const name in bones) {
      const b = bones[name];
      const rest = b.userData.rest;
      // Three.js strips dots from bone names (upper_arm.R_03 loads as
      // upper_armR_03), so match the sanitized forms.
      const isR = name.includes('R_') || name.includes('R0');
      const dir = isR ? 1 : -1;
      b.rotation.copy(rest);
      if (name.startsWith('upper_arm')) {
        b.rotation.x += Math.sin(phase) * dir * swingAmp * 0.9
          + breath * airPitch * 0.5 - land * 0.2;
        b.rotation.z += dir * (blend.air * 0.18 + land * 0.1);
      } else if (name.startsWith('forearm')) {
        b.rotation.x += -Math.max(0, Math.cos(phase) * dir) * swingAmp * 0.7
          - blend.run * 0.25 - blend.crouch * 0.15;
      } else if (name.startsWith('hand')) {
        b.rotation.x += Math.sin(phase + dir) * swingAmp * 0.3 - land * 0.2;
      } else if (name.startsWith('f_') || name.startsWith('thumb')) {
        b.rotation.x += curl * (/01[RL]/.test(name) ? 0.7
          : /02[RL]/.test(name) ? 0.9 : 0.6);
      }
    }
    // Sleeve extensions follow the upper-arm bones to the frame corners.
    rigHands.updateMatrixWorld(true);
    const top = new THREE.Vector3();
    const dirV = new THREE.Vector3();
    for (const ext of sleeveExt) {
      const bone = bones[ext.side > 0 ? 'upper_armR_03' : 'upper_armL_07'];
      if (!bone) continue;
      bone.getWorldPosition(top);
      dirV.copy(ext.end).sub(top);
      const len = dirV.length();
      ext.tube.scale.set(1, len, 1);
      ext.tube.position.copy(top).add(ext.end).multiplyScalar(0.5);
      ext.tube.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0), dirV.normalize());
      ext.cap.position.copy(top);
    }
  }

  function render() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.autoClear = true;
  }

  poseArm(armR, REST);
  poseArm(armL, REST);
  return { scene, camera, armR, armL, toolSocket, equip, interact,
           update, render, ready, rigHands, bones };
}
