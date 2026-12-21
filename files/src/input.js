// DREAD — Chapter 03: mobile touch input.
// Left virtual joystick to move, drag on the right side to look,
// JUMP / CROUCH / RUN buttons. Keyboard fallback for testing.
export function createInput() {
  const state = {
    moveX: 0, moveY: 0, lookDX: 0, lookDY: 0,
    jump: false, crouch: false, run: false,
  };

  const make = (id, css, text) => {
    const d = document.createElement('div');
    d.id = id;
    d.style.cssText = css;
    if (text) d.textContent = text;
    document.body.append(d);
    return d;
  };

  const base = make('joy',
    'position:fixed;left:calc(26px + env(safe-area-inset-left));bottom:26px;' +
    'width:124px;height:124px;border-radius:50%;background:rgba(34,37,43,.53);' +
    'border:2px solid rgba(237,230,214,.33);touch-action:none;z-index:10');
  const knob = make('knob',
    'position:fixed;left:calc(62px + env(safe-area-inset-left));bottom:62px;' +
    'width:52px;height:52px;border-radius:50%;background:rgba(237,230,214,.8);' +
    'touch-action:none;pointer-events:none;z-index:11');

  const button = (label, right, bottom) => make('btn-' + label.toLowerCase(),
    `position:fixed;right:calc(${right}px + env(safe-area-inset-right));bottom:${bottom}px;` +
    'width:62px;height:62px;border-radius:50%;background:rgba(34,37,43,.6);' +
    'color:#ede6d6;display:grid;place-content:center;' +
    'font:700 11px system-ui;letter-spacing:.06em;touch-action:none;z-index:10;' +
    '-webkit-user-select:none;user-select:none', label);
  const bJump = button('JUMP', 26, 100);
  const bCrouch = button('CROUCH', 104, 30);
  const bRun = button('RUN', 26, 26);

  // --- Joystick ---
  let joyId = null;
  function moveJoystick(e) {
    const r = base.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / 46;
    let dy = (e.clientY - (r.top + r.height / 2)) / 46;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    state.moveX = dx;
    state.moveY = -dy;
    // NOTE: pushing the stick to its edge does NOT run. Full stick is
    // normal walking; only the RUN button (or Shift) increases speed,
    // so holding RUN is always a noticeable increase.
    knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
  }
  function endJoystick(e) {
    if (e.pointerId !== joyId) return;
    joyId = null;
    state.moveX = 0;
    state.moveY = 0;
    state.run = !!state.runButton;
    knob.style.transform = '';
  }
  base.addEventListener('pointerdown', (e) => {
    joyId = e.pointerId;
    try { base.setPointerCapture(joyId); } catch (_) { /* older WebView */ }
    moveJoystick(e);
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId === joyId) moveJoystick(e);
  });
  base.addEventListener('pointerup', endJoystick);
  base.addEventListener('pointercancel', endJoystick);

  // --- Look drag (right side of the screen, on the canvas) ---
  let lookId = null;
  let lastX = 0;
  let lastY = 0;
  window.addEventListener('pointerdown', (e) => {
    if (e.clientX > window.innerWidth * 0.42 &&
        e.target === document.getElementById('game')) {
      lookId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    state.lookDX += e.clientX - lastX;
    state.lookDY += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  window.addEventListener('pointerup', endLook);
  window.addEventListener('pointercancel', endLook);

  // --- Hold buttons + camera drag with the same finger ---
  // Pressing a button activates it; dragging that same finger then rotates
  // the camera while the button stays active. Each button tracks its own
  // pointerId, so other fingers (joystick, look, other buttons) keep
  // working independently and releasing one never interrupts the others.
  const hold = (el, key) => {
    let activeId = null;
    let lastX = 0;
    let lastY = 0;
    const press = () => {
      if (key === 'run') { state.runButton = true; state.run = true; }
      else state[key] = true;
      el.style.background = 'rgba(232,118,44,.65)';
    };
    const release = () => {
      if (key === 'run') {
        state.runButton = false;
        state.run = false;
      } else state[key] = false;
      el.style.background = 'rgba(34,37,43,.6)';
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activeId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      press();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      state.lookDX += e.clientX - lastX;
      state.lookDY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    const end = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      release();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
  };
  hold(bJump, 'jump');
  hold(bCrouch, 'crouch');
  hold(bRun, 'run');

  // --- Keyboard fallback (desktop testing) ---
  const keys = new Set();
  const applyKeys = () => {
    if (joyId === null) {
      state.moveX = (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
                    (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      state.moveY = (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
                    (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    }
    state.jump = keys.has(' ') || state.jumpButton;
    state.crouch = keys.has('c') || keys.has('control');
    state.run = keys.has('shift') || !!state.runButton;
  };
  window.addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); applyKeys(); });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); applyKeys(); });

  // Never leave movement stuck on when the app loses focus.
  window.addEventListener('blur', () => {
    joyId = null;
    lookId = null;
    keys.clear();
    state.moveX = 0;
    state.moveY = 0;
    state.jump = false;
    state.crouch = false;
    state.run = false;
    state.runButton = false;
    knob.style.transform = '';
  });

  return state;
}
