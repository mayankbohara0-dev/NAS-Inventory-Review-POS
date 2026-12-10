import * as Sentry from '@sentry/browser';

let umamiAdded = false;

export function initializeTelemetry() {
  const scriptUrl = import.meta.env.VITE_UMAMI_SCRIPT_URL?.trim();
  const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID?.trim();
  if (!umamiAdded && scriptUrl && websiteId) {
    const script = document.createElement('script');
    script.defer = true;
    script.src = scriptUrl;
    script.dataset.websiteId = websiteId;
    document.head.appendChild(script);
    umamiAdded = true;
  }

  const dsn = import.meta.env.VITE_GLITCHTIP_DSN?.trim();
  if (dsn && !Sentry.getClient()) {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      autoSessionTracking: false,
      sendDefaultPii: false,
      beforeSend(event) {
        delete event.user;
        delete event.request;
        delete event.extra;
        event.breadcrumbs = event.breadcrumbs?.filter(item => !['fetch', 'xhr', 'console', 'ui.click'].includes(item.category));
        return event;
      },
    });
  }
}
