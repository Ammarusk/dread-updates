// DREAD — Chapter 03: first-person player controller.
// Movement is relative to look direction (horizontal), speed is fixed by
// the fixed-step loop, gravity + ground collision prevent falling through.
import * as THREE from 'three';
import { CONFIG } from './config.js';

export function createPlayer(camera, input, groundHeight, obstacles = [], spawn = { x: 0, z: 6, yaw: 0 }) {
  const P = CONFIG.player;
  const pos = new THREE.Vector3(spawn.x, groundHeight(spawn.x, spawn.z), spawn.z);
  const vel = new THREE.Vector3();
  let yaw = spawn.yaw || 0;
  let pitch = 0;
  let grounded = true;
  let eye = P.eyeHeight;

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const wish = new THREE.Vector3();

  function update(dt) {
    // Look
    yaw -= input.lookDX * P.lookSensitivity;
    pitch -= input.lookDY * P.lookSensitivity;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
    input.lookDX = 0;
    input.lookDY = 0;

    // Wish direction, relative to where the player looks
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    wish.set(0, 0, 0)
      .addScaledVector(fwd, input.moveY)
      .addScaledVector(right, input.moveX);
    if (wish.lengthSq() > 1) wish.normalize();

    let speed = input.crouch ? P.crouchSpeed
      : (input.run ? P.runSpeed : P.walkSpeed);
    // Wading: knee-deep water slows movement (swimming is Chapter 17).
    if (groundHeight(pos.x, pos.z) < -0.3) speed *= 0.55;
    // Strong braking when the stick is released: stop, do not slide.
    const accel = grounded ? (wish.lengthSq() > 0 ? 14 : 32) : 3;
    const blend = Math.min(1, accel * dt);
    vel.x += (wish.x * speed - vel.x) * blend;
    vel.z += (wish.z * speed - vel.z) * blend;

    // Gravity and jump
    vel.y -= P.gravity * dt;
    if (input.jump && grounded) {
      vel.y = P.jumpVelocity;
      grounded = false;
    }

    pos.addScaledVector(vel, dt);

    // No world bounds: chunks stream endlessly around the player (Ch. 05).

    // Simple AABB obstacle collision (the test cube for now):
    // push the player out horizontally, never through.
    for (const o of obstacles) {
      const half = o.size / 2 + P.radius;
      const dx = pos.x - o.x;
      const dz = pos.z - o.z;
      if (Math.abs(dx) < half && Math.abs(dz) < half && pos.y < o.top) {
        if (Math.abs(dx) > Math.abs(dz)) pos.x = o.x + Math.sign(dx || 1) * half;
        else pos.z = o.z + Math.sign(dz || 1) * half;
      }
    }

    // Ground collision: land, never sink, never bounce
    const gy = groundHeight(pos.x, pos.z);
    if (pos.y <= gy) {
      pos.y = gy;
      vel.y = 0;
      grounded = true;
    } else if (pos.y > gy + 0.001 && vel.y <= 0) {
      grounded = false;
    }

    // Smooth crouch eye height
    const targetEye = input.crouch ? P.crouchEyeHeight : P.eyeHeight;
    eye += (targetEye - eye) * Math.min(1, 10 * dt);

    camera.position.set(pos.x, pos.y + eye, pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, yaw, 0);
  }

  // Place the camera correctly before the first frame
  camera.position.set(pos.x, pos.y + eye, pos.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(0, yaw, 0);

  return {
    update,
    pos,
    vel,
    get yaw() { return yaw; },
    get pitch() { return pitch; },
    get grounded() { return grounded; },
    get eyeHeight() { return eye; },
  };
}
