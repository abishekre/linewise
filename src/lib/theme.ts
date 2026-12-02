import { app, save } from './store.svelte';

/** Apply the saved theme to <html> and remember it for the next page load (read before paint). */
export function applyTheme() {
  const t = app.theme;
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem('lw:theme', t);
  } catch {}
}

export function setTheme(t: 'system' | 'dark' | 'light') {
  app.theme = t;
  applyTheme();
  save();
}
