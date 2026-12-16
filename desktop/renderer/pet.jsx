import { createRoot } from 'react-dom/client';
import { runtime, React, makeStore, intentLabels, sourceLabels } from './host.jsx';

let snapshot = await window.desktop.bootstrap();
const configStore = makeStore(runtime.mergeConfig({ ...snapshot.config.pet, scope: 'any', meter: false }));
const activityListeners = new Set();
let lastActivityKey;
const customStore = makeStore({ actions: snapshot.actions, display: '' });
runtime.setCustomAnims(snapshot.actions);
const api = {
  desktopMode: true,
  desktopSubscribeIntent(fn) {
    activityListeners.add(fn);
    fn(snapshot.activity.intent || 'IDLE');
    return () => activityListeners.delete(fn);
  },
  desktopStatusLabel() {
    const activity = snapshot.activity;
    return `${activity.sourceLabel || sourceLabels[activity.source] || ''} · ${intentLabels[activity.intent] || '处理中'}`;
  },
  desktopCommands: (fn) => window.desktop.onCommand(fn),
  desktopContextMenu: () => window.desktop.contextMenu(),
  settings: {
    update: ({ patch }) => window.desktop.saveConfig({ pet: patch }),
  },
};

const rootContainer = document.getElementById('root');
createRoot(rootContainer).render(
  <runtime.WhalePet config={{}} store={configStore} customStore={customStore} api={api} />
);

// Keep native hit regions in step with the original component's animation/drag.
let lastGeometry = '', lastAt = 0, dragging = false, rafId = 0;
let pendingSyncNonce = null, pendingSyncTimer = null, pendingSyncTries = 0;

function readHitSnapshot(nonce = null) {
  const hit = document.querySelector('.wp-hit');
  const rootEl = document.querySelector('.wp-root');
  const selected = !!rootEl?.classList.contains('wp-selected');
  const rect = hit?.getBoundingClientRect();
  const validRect = rect && rect.width > 0 && rect.height > 0
    ? [{ x: rect.x, y: rect.y, width: rect.width, height: rect.height }]
    : [];
  const data = { selected, regions: validRect };
  if (nonce !== null) data.nonce = nonce;
  return data;
}

function clearPendingSync() {
  if (pendingSyncTimer !== null) {
    clearTimeout(pendingSyncTimer);
    pendingSyncTimer = null;
  }
  pendingSyncNonce = null;
  pendingSyncTries = 0;
}

function syncHitRegions(force = false, nonce = null) {
  if (!snapshot?.config?.pet?.visible) return false;
  const data = readHitSnapshot(nonce);
  const key = JSON.stringify({ selected: data.selected, regions: data.regions });
  if (force || key !== lastGeometry) {
    lastGeometry = key;
    window.desktop.hitRegions(data);
  }
  return data.regions.length > 0;
}

function scheduleRecoverySync(nonce = null) {
  if (!snapshot?.config?.pet?.visible) return;
  if (nonce !== null) pendingSyncNonce = nonce;
  if (syncHitRegions(true, pendingSyncNonce)) {
    clearPendingSync();
    ensureRegionLoop();
    return;
  }
  if (pendingSyncTimer !== null) return;
  const step = () => {
    pendingSyncTimer = null;
    if (!snapshot?.config?.pet?.visible) { clearPendingSync(); return; }
    if (syncHitRegions(true, pendingSyncNonce)) {
      clearPendingSync();
      ensureRegionLoop();
      return;
    }
    pendingSyncTries += 1;
    if (pendingSyncTries < 25) {
      pendingSyncTimer = setTimeout(step, 80);
    } else {
      clearPendingSync();
    }
  };
  pendingSyncTimer = setTimeout(step, 50);
}

function regions(at) {
  rafId = 0;
  if (!snapshot?.config?.pet?.visible) return;
  if (at - lastAt >= 40) {
    lastAt = at;
    syncHitRegions(false, pendingSyncNonce);
  }
  rafId = requestAnimationFrame(regions);
}

function ensureRegionLoop() {
  if (!rafId && snapshot?.config?.pet?.visible) {
    rafId = requestAnimationFrame(regions);
  }
}

const domObserver = new MutationObserver(() => {
  if (pendingSyncNonce !== null || !lastGeometry || lastGeometry.includes('"regions":[]')) {
    if (syncHitRegions(true, pendingSyncNonce)) {
      clearPendingSync();
      ensureRegionLoop();
    }
  }
});
domObserver.observe(rootContainer, { childList: true, subtree: true });

window.desktop.onSnapshot((next) => {
  const wasVisible = !!snapshot?.config?.pet?.visible;
  snapshot = next;
  configStore.set(runtime.mergeConfig({ ...next.config.pet, scope: 'any', meter: false }));
  runtime.setCustomAnims(next.actions);
  customStore.set({ actions: next.actions, display: '' });
  if (!next.config.pet.visible) {
    clearPendingSync();
    lastGeometry = '';
  } else if (!wasVisible) {
    lastGeometry = '';
    scheduleRecoverySync(pendingSyncNonce);
    ensureRegionLoop();
  }
  const activityKey = JSON.stringify([next.activity.source, next.activity.intent, next.config.pet.intents]);
  if (activityKey !== lastActivityKey) {
    lastActivityKey = activityKey;
    activityListeners.forEach((fn) => fn(next.activity.intent || 'IDLE'));
  }
});

window.desktop.onCommand((command) => {
  if (command?.type === 'sync-hit-regions') {
    lastGeometry = '';
    scheduleRecoverySync(Number.isSafeInteger(command.nonce) ? command.nonce : null);
    ensureRegionLoop();
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && snapshot?.config?.pet?.visible) {
    scheduleRecoverySync(pendingSyncNonce);
    ensureRegionLoop();
  }
});

ensureRegionLoop();

document.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.target.closest('.wp-hit')) return;
  const rootEl = document.querySelector('.wp-root');
  if (!rootEl) return;
  const rect = rootEl.getBoundingClientRect();
  dragging = true;
  window.desktop.drag({
    active: true,
    offsetX: event.clientX - rect.x - rect.width / 2,
    offsetY: event.clientY - rect.y - rect.height / 2,
  });
}, true);

const endDrag = () => {
  if (dragging) {
    dragging = false;
    window.desktop.drag({ active: false });
  }
};
document.addEventListener('pointerup', endDrag, true);
document.addEventListener('pointercancel', endDrag, true);
document.addEventListener('lostpointercapture', endDrag, true);
window.addEventListener('blur', endDrag);
