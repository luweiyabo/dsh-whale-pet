/**
 * 桌宠窗口生命周期恢复。
 *
 * 渲染进程短暂 unresponsive 后必须能重新接管鼠标；render-process-gone 后
 * 必须重载页面并恢复可见性/命中区域，否则宠物留在屏上却不再响应输入。
 */
export function attachPetWindowRecovery(win, deps) {
  const { stopPointerPoll, resetInteraction, applyVisibility, requestSync, shouldShow, isQuitting } =
    deps;
  const webContents = deps.webContents || win.webContents;
  const reload = deps.reload || (() => webContents.reload());

  const onUnresponsive = () => {
    stopPointerPoll();
    resetInteraction({ keepVisible: false });
  };
  const onResponsive = () => {
    if (isQuitting()) return;
    if (shouldShow()) {
      applyVisibility(true);
      requestSync();
    } else {
      applyVisibility(false);
    }
  };
  const onRenderProcessGone = () => {
    stopPointerPoll();
    resetInteraction({ keepVisible: false });
    if (isQuitting()) return;
    webContents.once('did-finish-load', () => {
      if (isQuitting()) return;
      if (shouldShow()) {
        applyVisibility(true);
        requestSync();
      } else {
        applyVisibility(false);
      }
    });
    reload();
  };

  win.on('unresponsive', onUnresponsive);
  win.on('responsive', onResponsive);
  webContents.on('render-process-gone', onRenderProcessGone);
  return () => {
    win.removeListener('unresponsive', onUnresponsive);
    win.removeListener('responsive', onResponsive);
    webContents.removeListener('render-process-gone', onRenderProcessGone);
  };
}
