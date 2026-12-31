(() => {
  'use strict';

  const nativeAndroid = navigator.userAgent.includes('JiaenAndroidPreview/');
  if (nativeAndroid) document.documentElement.setAttribute('data-jiaen-android', '');
  const displayMode = matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: window-controls-overlay)');
  const canInstall = !window.COFFEE_LINE_TEST && !nativeAndroid && window.isSecureContext && location.protocol !== 'file:' && !window.SINGLEFILE && window.top === window;
  let installEvent;
  let installed = false;
  let prompting = false;
  let installing = false;
  let installTimer;
  let statusTimer;

  function canShow() {
    return canInstall && navigator.standalone !== true && !displayMode.matches && !installed;
  }

  function updateButtons() {
    for (const control of document.querySelectorAll('[data-pwa-install]')) {
      control.hidden = !canShow();
      control.disabled = prompting || installing;
    }
  }

  function announce(message, timeout = 0) {
    const status = document.getElementById('pwa-install-status');
    if (!status) return;
    clearTimeout(statusTimer);
    status.textContent = message;
    if (timeout) statusTimer = setTimeout(() => { status.textContent = ''; }, timeout);
  }

  function showInstructions() {
    const help = document.getElementById('pwa-install-help');
    if (!help) return;
    const isiOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(navigator.userAgent);
    help.querySelector('[data-pwa-instructions]').textContent = isiOS
      ? '請用 Safari 開啟此網址，點「分享」或「⋯」後選「加入主畫面」，再點「加入」。'
      : android
        ? '請用 Chrome 開啟此網址，點右上角「⋮」→「安裝應用程式」。如果先出現「加入主畫面」，點進去後選「安裝」。安裝後，從主畫面的嘉恩咖啡圖示開啟輪播首頁。'
        : '請在 Chrome 或 Edge 的網址列或瀏覽器選單選「安裝嘉恩咖啡 · 智慧點餐系統」。';
    if (!help.open) help.showModal();
  }

  // Capture the native prompt before the page finishes rendering.
  window.addEventListener('beforeinstallprompt', event => {
    if (!canInstall) return;
    event.preventDefault();
    installEvent = event;
    updateButtons();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    installing = false;
    installEvent = undefined;
    clearTimeout(installTimer);
    document.getElementById('pwa-install-help')?.close();
    updateButtons();
    announce('已安裝嘉恩咖啡。可從主畫面開啟。', 6000);
  });
  displayMode.addEventListener('change', updateButtons);

  document.addEventListener('click', async event => {
    const control = event.target.closest('[data-pwa-install]');
    if (!control || control.hidden || prompting || installing || !canShow()) return;
    if (!installEvent) {
      showInstructions();
      return;
    }
    const pending = installEvent;
    installEvent = undefined;
    prompting = true;
    updateButtons();
    try {
      const choice = (await pending.prompt()) ?? (await pending.userChoice);
      if (choice?.outcome === 'accepted' && !installed) {
        installing = true;
        announce('瀏覽器正在安裝嘉恩咖啡…');
        installTimer = setTimeout(() => {
          installing = false;
          updateButtons();
          announce('已送出安裝，請到主畫面查看嘉恩咖啡。', 6000);
        }, 15000);
      }
    } catch {
      if (!installed) showInstructions();
    } finally {
      prompting = false;
      updateButtons();
    }
  });

  window.canShowPwaInstall = canShow;
  document.addEventListener('DOMContentLoaded', updateButtons, { once: true });

  if (canInstall && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(error => console.warn('PWA service worker:', error));
    }, { once: true });
  }
})();
