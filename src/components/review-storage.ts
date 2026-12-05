'use client';

import { useCallback, useSyncExternalStore } from 'react';

const reviewEvent = 'globalvibe-review-change';

export function useReviewStorage(key: string) {
  const read = useCallback(() => {
    try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
  }, [key]);
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener('storage', notify);
    window.addEventListener(reviewEvent, notify);
    return () => {
      window.removeEventListener('storage', notify);
      window.removeEventListener(reviewEvent, notify);
    };
  }, []);
  const value = useSyncExternalStore(subscribe, read, () => '');
  return [value, (next: string) => {
    try {
      window.localStorage.setItem(key, next);
      window.dispatchEvent(new Event(reviewEvent));
      return true;
    } catch { return false; }
  }] as const;
}
