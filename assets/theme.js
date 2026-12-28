// Apply the saved preference before loading CSS. With no choice, follow the OS.
(() => {
  'use strict';
  const key = 'academic-theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try { choice = localStorage.getItem(key); } catch { /* Storage is optional. */ }
  const explicit = () => choice==='dark' || choice==='light';
  function apply() {
    const scheme = explicit() ? choice : system.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = scheme;
    document.querySelector('meta[name="theme-color"]').content = scheme==='dark' ? '#0f1929' : '#edf4fc';
    window.dispatchEvent(new Event('academic-theme'));
  }
  window.toggleAcademicTheme = () => {
    choice = document.documentElement.dataset.theme==='dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, choice); } catch { /* Keep it for this tab. */ }
    apply();
  };
  system.addEventListener?.('change', () => { if (!explicit()) apply(); });
  window.addEventListener('storage', event => {
    if (event.key!==key && event.key!==null) return;
    choice = event.newValue;
    apply();
  });
  apply();
})();

