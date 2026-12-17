(() => {
  const install = document.querySelector('[data-pwa-install]');
  const fullscreen = document.querySelector('[data-pwa-fullscreen]');
  const status = document.querySelector('[data-pwa-status]');
  if (!install && !fullscreen) return;

  const standalone = window.matchMedia('(display-mode: standalone)');
  let installPrompt;
  let installed = false;

  function report(message = '') {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  }

  function refreshInstall() {
    if (install) install.hidden = !installPrompt || installed || standalone.matches || navigator.standalone === true;
  }

  if (install) {
    window.addEventListener('beforeinstallprompt', event => {
      if (typeof event.prompt !== 'function' || installed || standalone.matches || navigator.standalone === true) return;
      event.preventDefault();
      installPrompt = event;
      refreshInstall();
    });
    window.addEventListener('appinstalled', () => {
      installed = true;
      installPrompt = undefined;
      refreshInstall();
    });
    standalone.addEventListener?.('change', refreshInstall);
    install.addEventListener('click', async () => {
      const prompt = installPrompt;
      if (!prompt || install.hidden) return;
      report();
      installPrompt = undefined;
      refreshInstall();
      try {
        await prompt.prompt();
      } catch {
        report('Use o menu do navegador para instalar o aplicativo.');
      }
    });
    refreshInstall();
  }

  if (fullscreen) {
    function refreshFullscreen() {
      fullscreen.hidden = !document.fullscreenEnabled ||
        typeof document.documentElement.requestFullscreen !== 'function' ||
        typeof document.exitFullscreen !== 'function';
      const label = fullscreen.querySelector('[data-pwa-fullscreen-label]') || fullscreen;
      label.textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Ativar tela cheia';
    }

    document.addEventListener('fullscreenchange', refreshFullscreen);
    fullscreen.addEventListener('click', async () => {
      if (fullscreen.hidden) return;
      report();
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        report('A tela cheia não pôde ser alterada neste navegador.');
      }
    });
    refreshFullscreen();
  }
})();
