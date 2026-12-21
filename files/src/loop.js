// DREAD — Chapter 02: game loop.
// Fixed-step logic (60 Hz) with a render every animation frame. This same
// loop drives the player and world in every later chapter.
export function startLoop(update, render) {
  const STEP_MS = 1000 / 60;
  let last = performance.now();
  let accumulator = 0;
  let running = true;
  let frames = 0;
  let fpsWindowStart = last;
  let fps = 0;

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);

    let dtMs = Math.min(now - last, 100);
    last = now;
    accumulator += dtMs;
    while (accumulator >= STEP_MS) {
      update(STEP_MS / 1000);
      accumulator -= STEP_MS;
    }

    render(dtMs / 1000);

    frames += 1;
    if (now - fpsWindowStart >= 1000) {
      fps = Math.round((frames * 1000) / (now - fpsWindowStart));
      frames = 0;
      fpsWindowStart = now;
    }
  }

  requestAnimationFrame(frame);

  return {
    stop() { running = false; },
    get fps() { return fps; },
  };
}
