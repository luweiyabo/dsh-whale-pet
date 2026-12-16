export function normalizeHitRegions(regions) {
  if (!Array.isArray(regions)) return [];
  return regions
    .slice(0, 8)
    .filter((r) => r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
}

export function createHitRegionController({
  onSendSync,
  onSendDeselect,
  onSetIgnore,
  onSetFocusable,
  onFocus,
  onPointerRefresh,
  retryIntervalMs = 80,
  maxRetryAttempts = 25,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let visible = false;
  let hitRegions = [];
  let selected = false;
  let dragState = null;
  let menuOpen = false;
  let ignoreMouse = true;
  let syncNonce = 0;
  let pendingNonce = 0;
  let retryAttempts = 0;
  let retryTimer = null;

  function stopRetry() {
    if (retryTimer !== null) {
      clearTimer(retryTimer);
      retryTimer = null;
    }
    pendingNonce = 0;
    retryAttempts = 0;
  }

  function setIgnore(value) {
    if (ignoreMouse === value) return;
    ignoreMouse = value;
    onSetIgnore?.(value);
  }

  function clearSelection() {
    if (!selected) return;
    selected = false;
    onSetFocusable?.(false);
  }

  function scheduleNextRetry(nonce) {
    if (!visible || pendingNonce !== nonce) return;
    if (retryAttempts >= maxRetryAttempts) {
      stopRetry();
      return;
    }
    retryTimer = setTimer(() => {
      retryTimer = null;
      if (!visible || pendingNonce !== nonce) return;
      retryAttempts += 1;
      onSendSync?.(nonce);
      scheduleNextRetry(nonce);
    }, retryIntervalMs);
  }

  function requestSync() {
    if (!visible) return 0;
    stopRetry();
    syncNonce += 1;
    pendingNonce = syncNonce;
    retryAttempts = 0;
    onSendSync?.(syncNonce);
    scheduleNextRetry(syncNonce);
    return syncNonce;
  }

  function setVisible(nextVisible) {
    visible = !!nextVisible;
    if (visible) {
      requestSync();
      onPointerRefresh?.(true);
    } else {
      stopRetry();
      hitRegions = [];
      clearSelection();
      dragState = null;
      menuOpen = false;
      setIgnore(true);
      onSendDeselect?.();
    }
  }

  function onHitRegions(data, { windowVisible = true } = {}) {
    if (!visible || !windowVisible) return false;
    if (!data || !Array.isArray(data.regions)) return false;
    const nonce = Number.isSafeInteger(data.nonce) ? data.nonce : null;
    if (nonce !== null && pendingNonce > 0 && nonce < pendingNonce) return false;
    const nextRegions = normalizeHitRegions(data.regions);
    hitRegions = nextRegions;
    if (nextRegions.length > 0 && (nonce === null || nonce >= pendingNonce)) {
      stopRetry();
    }
    const nextSelected = data.selected === true;
    if (nextSelected !== selected) {
      selected = nextSelected;
      onSetFocusable?.(selected);
      if (selected) onFocus?.();
    }
    onPointerRefresh?.(true);
    return true;
  }

  function setDrag(state) {
    dragState = state || null;
    if (visible) onPointerRefresh?.(true);
  }

  function setMenuOpen(open) {
    menuOpen = !!open;
    if (menuOpen && visible) setIgnore(false);
    else if (visible) onPointerRefresh?.(true);
  }

  function resetInteraction({ keepVisible = visible } = {}) {
    stopRetry();
    visible = !!keepVisible;
    hitRegions = [];
    clearSelection();
    dragState = null;
    menuOpen = false;
    setIgnore(true);
  }

  function evaluatePointer(cursor, bounds) {
    if (!visible) {
      setIgnore(true);
      return true;
    }
    const x = cursor.x - bounds.x;
    const y = cursor.y - bounds.y;
    const onPet = hitRegions.some((r) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height);
    const nextIgnore = !(onPet || selected || dragState || menuOpen);
    setIgnore(nextIgnore);
    return nextIgnore;
  }

  return {
    setVisible,
    requestSync,
    onHitRegions,
    setDrag,
    setMenuOpen,
    resetInteraction,
    evaluatePointer,
    stopRetry,
    getState: () => ({
      visible,
      hitRegions: [...hitRegions],
      selected,
      dragState,
      menuOpen,
      ignoreMouse,
      syncNonce,
      pendingNonce,
    }),
  };
}
