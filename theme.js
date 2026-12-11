'use strict';

(() => {
  const key = 'sin-market-theme';
  const root = document.documentElement;
  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // Display still works if browser storage is unavailable.
  }
  root.dataset.theme = saved === 'light' ? 'light' : 'dark';

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#theme-toggle');
    function updateButton() {
      const light = root.dataset.theme === 'light';
      button.setAttribute('aria-pressed', String(light));
      button.textContent = light ? 'ライト' : 'ダーク';
    }
    updateButton();
    button.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(key, root.dataset.theme);
      } catch {
        // Keep the selection for the current page.
      }
      updateButton();
      document.dispatchEvent(new Event('sin-theme-change'));
    });
  });
})();
