import { isLanguage, type Language } from './languages';

export function languagePreference(key: string, fallback: Language) {
  const listeners = new Set<() => void>();
  let memory: Language | undefined;
  return {
    getSnapshot(): Language {
      if (memory) return memory;
      try { const value = window.localStorage.getItem(key); if (isLanguage(value)) return value; } catch { /* Private browsing: keep a session preference. */ }
      return fallback;
    },
    getServerSnapshot: () => fallback,
    subscribe(listener: () => void) {
      const update = (event: StorageEvent) => { if (event.key === key || event.key === null) { memory = undefined; listener(); } };
      listeners.add(listener); window.addEventListener('storage', update);
      return () => { listeners.delete(listener); window.removeEventListener('storage', update); };
    },
    set(value: Language) {
      if (!isLanguage(value)) return;
      try { window.localStorage.setItem(key, value); memory = undefined; } catch { memory = value; }
      listeners.forEach(listener => listener());
    },
  };
}
