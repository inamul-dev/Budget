// Privacy-First First-Party Analytics System
// Zero third-party trackers, zero advertising cookies, zero selling of data

export interface AnalyticsEvent {
  id: string;
  eventName: string;
  properties?: Record<string, any>;
  timestamp: string;
}

const STORAGE_KEY = 'budgetpal_analytics_events';
const CONSENT_KEY = 'budgetpal_cookie_consent';

export function isAnalyticsAllowed(): boolean {
  try {
    const consent = localStorage.getItem(CONSENT_KEY);
    // If declined or not set, default to essential only (functional analytics allowed if accepted)
    return consent === 'accepted' || consent === 'all';
  } catch {
    return false;
  }
}

export function trackEvent(eventName: string, properties: Record<string, any> = {}) {
  const event: AnalyticsEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    eventName,
    properties: {
      ...properties,
      url: window.location.pathname,
      screen: `${window.innerWidth}x${window.innerHeight}`,
    },
    timestamp: new Date().toISOString(),
  };

  // 1. Keep local privacy audit trail in localStorage (max 50 events)
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const events: AnalyticsEvent[] = saved ? JSON.parse(saved) : [];
    events.unshift(event);
    if (events.length > 50) events.pop();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  } catch (err) {
    console.debug('Analytics storage issue', err);
  }

  // 2. Dispatch to server-side first-party analytics proxy
  if (isAnalyticsAllowed()) {
    try {
      fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
      }).catch(() => {
        // Silent fail for offline or proxy
      });
    } catch {
      // Ignore network errors
    }
  }
}

export function getLocalAnalyticsEvents(): AnalyticsEvent[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export function clearAnalyticsData() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
