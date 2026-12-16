import test from 'node:test';
import assert from 'node:assert/strict';
import { createHitRegionController, normalizeHitRegions } from '../hit-region.mjs';

function createFakeClock() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimer(fn) {
      const id = nextId++;
      timers.set(id, fn);
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    runNext() {
      const first = timers.entries().next();
      if (first.done) return false;
      const [id, fn] = first.value;
      timers.delete(id);
      fn();
      return true;
    },
    pendingCount: () => timers.size,
  };
}

test('hit-region: hide -> show retries with nonce until renderer replies with non-empty region', () => {
  const clock = createFakeClock();
  const events = [];
  const controller = createHitRegionController({
    onSendSync: (nonce) => events.push(['sync', nonce]),
    onSendDeselect: () => events.push(['deselect']),
    onSetIgnore: (val) => events.push(['ignore', val]),
    onSetFocusable: (val) => events.push(['focusable', val]),
    onFocus: () => events.push(['focus']),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    maxRetryAttempts: 5,
  });

  // Show -> sends nonce 1 and schedules retry
  controller.setVisible(true);
  assert.deepEqual(events[0], ['sync', 1]);
  assert.equal(clock.pendingCount(), 1);

  // First reply has empty regions (React has not mounted .wp-hit yet) -> retry stays scheduled
  assert.equal(controller.onHitRegions({ nonce: 1, selected: false, regions: [] }, { windowVisible: true }), true);
  assert.equal(clock.pendingCount(), 1);

  // Retry fires with same nonce 1
  assert.equal(clock.runNext(), true);
  assert.deepEqual(events.at(-1), ['sync', 1]);

  // Renderer mounts .wp-hit and replies with non-empty rect -> retry cancelled, pointer hits pet
  assert.equal(
    controller.onHitRegions({ nonce: 1, selected: false, regions: [{ x: 100, y: 100, width: 120, height: 120 }] }, { windowVisible: true }),
    true
  );
  assert.equal(clock.pendingCount(), 0);
  assert.equal(controller.evaluatePointer({ x: 150, y: 150 }, { x: 0, y: 0 }), false);
  assert.equal(controller.evaluatePointer({ x: 10, y: 10 }, { x: 0, y: 0 }), true);

  // Hide -> clears regions, deselects, restores ignoreMouse = true
  controller.setVisible(false);
  assert.equal(controller.getState().hitRegions.length, 0);
  assert.equal(controller.getState().ignoreMouse, true);
  assert.ok(events.some(([e]) => e === 'deselect'));

  // Late IPC arriving after hide must be ignored and never re-enable focus/clicks
  assert.equal(
    controller.onHitRegions({ nonce: 1, selected: true, regions: [{ x: 100, y: 100, width: 120, height: 120 }] }, { windowVisible: false }),
    false
  );
  assert.equal(controller.getState().hitRegions.length, 0);
  assert.equal(controller.getState().selected, false);
  assert.equal(controller.getState().ignoreMouse, true);

  // Show again -> nonce increments to 2, stale nonce 1 reply is rejected, nonce 2 recovers clicks
  controller.setVisible(true);
  assert.equal(controller.getState().syncNonce, 2);
  assert.equal(
    controller.onHitRegions({ nonce: 1, selected: false, regions: [{ x: 100, y: 100, width: 120, height: 120 }] }, { windowVisible: true }),
    false
  );
  assert.equal(
    controller.onHitRegions({ nonce: 2, selected: false, regions: [{ x: 200, y: 200, width: 140, height: 140 }] }, { windowVisible: true }),
    true
  );
  assert.equal(clock.pendingCount(), 0);
  assert.equal(controller.evaluatePointer({ x: 250, y: 250 }, { x: 0, y: 0 }), false);
});

test('hit-region: resetInteraction clears drag, menu, selection and stops retries', () => {
  const clock = createFakeClock();
  const focusableCalls = [];
  const controller = createHitRegionController({
    onSetFocusable: (v) => focusableCalls.push(v),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });

  controller.setVisible(true);
  controller.onHitRegions({ nonce: 1, selected: true, regions: [{ x: 10, y: 10, width: 50, height: 50 }] }, { windowVisible: true });
  controller.setDrag({ offsetX: 5, offsetY: 5 });
  controller.setMenuOpen(true);

  controller.resetInteraction({ keepVisible: false });
  const state = controller.getState();
  assert.equal(state.visible, false);
  assert.equal(state.hitRegions.length, 0);
  assert.equal(state.selected, false);
  assert.equal(state.dragState, null);
  assert.equal(state.menuOpen, false);
  assert.equal(state.ignoreMouse, true);
  assert.equal(clock.pendingCount(), 0);
  assert.equal(focusableCalls.at(-1), false);
});

test('normalizeHitRegions: filters zero-sized and malformed rects', () => {
  assert.deepEqual(
    normalizeHitRegions([
      { x: 0, y: 0, width: 0, height: 100 },
      { x: 10, y: 20, width: 80, height: 90 },
      { x: NaN, y: 0, width: 50, height: 50 },
      null,
    ]),
    [{ x: 10, y: 20, width: 80, height: 90 }]
  );
});
