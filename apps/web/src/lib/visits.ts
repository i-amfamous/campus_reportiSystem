import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Anonymous page-view tracking.
 *
 * A random id in localStorage identifies the browser so two people behind the
 * same campus NAT are counted separately. Nothing about the person is kept:
 * the API stores a one-way hash of the id, the address and the user agent.
 */

const VISITOR_ID_KEY = 'campus_visitor_id';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function readVisitorId(): string | undefined {
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing) return existing;
    const created = globalThis.crypto?.randomUUID?.();
    if (!created) return undefined;
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    // Storage can be unavailable (private mode, embedded browser). The API
    // then falls back to hashing the address and user agent.
    return undefined;
  }
}

let lastSent = { path: '', at: 0 };

function sendVisit(path: string): void {
  const now = Date.now();
  // StrictMode runs effects twice in development; one page view stays one.
  if (path === lastSent.path && now - lastSent.at < 3_000) return;
  lastSent = { path, at: now };

  const body = JSON.stringify({
    visitorId: readVisitorId(),
    path,
    referrer: document.referrer || undefined,
  });

  void fetch(`${API_BASE}/api/v1/visits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {
    // Analytics must never disturb the page.
  });
}

/** Records one page view per navigation. Mount once, inside the router. */
export function useVisitTracking(): void {
  const location = useLocation();
  useEffect(() => {
    sendVisit(location.pathname);
  }, [location.pathname]);
}
