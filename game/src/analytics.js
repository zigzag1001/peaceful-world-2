// Umami event tracking for Peaceful World.
//
// Pageviews are collected automatically by the Umami snippet in index.html.
// This module sends the in-game custom events. The snippet is deferred and may
// be blocked or slow, so tracking never throws into the game: events raised
// before the tracker arrives wait in a small queue, and are dropped if it
// never loads.

const MAX_QUEUED = 20;
const MAX_SOURCE_LENGTH = 80;
const queue = [];

// Where the visitor came from, when the shared link says so explicitly:
//   /?ref=newsletter   or   /?utm_source=newsletter
// Umami's automatic pageview already carries the full URL; this lets every
// custom event carry the source as its own filterable property too.
const linkSource = (() => {
  try {
    const params = new URLSearchParams(window.location?.search || '');
    const raw = (params.get('ref') || '').trim() || (params.get('utm_source') || '').trim();
    return raw.slice(0, MAX_SOURCE_LENGTH);
  } catch {
    return '';
  }
})();

function tracker() {
  const u = window.umami;
  return u && typeof u.track === 'function' ? u : null;
}

function withSource(data) {
  if (!linkSource) return data;
  return { ...(data || {}), ref: linkSource };
}

function deliver(name, data) {
  const u = tracker();
  if (!u) return Promise.resolve();
  let request;
  try {
    const props = withSource(data);
    request = props === undefined ? u.track(name) : u.track(name, props);
  } catch {
    return Promise.resolve();
  }
  // The tracker swallows its own network errors, but a rejected promise from
  // any implementation must not surface as an unhandled rejection.
  return Promise.resolve(request).catch(() => {});
}

function flush() {
  if (!tracker() || queue.length === 0) return;
  for (const [name, data] of queue.splice(0)) deliver(name, data);
}

/** Send a custom Umami event with optional properties. Never throws. */
export function track(name, data) {
  if (!tracker()) {
    if (queue.length < MAX_QUEUED) queue.push([name, data]);
    return Promise.resolve();
  }
  flush();   // keep events in the order they happened
  return deliver(name, data);
}

// If the tracker script finished after this module, send what was queued.
if (typeof window !== 'undefined') window.addEventListener('load', flush);

/**
 * Track an event that navigates away. The tracker's keep-alive request usually
 * completes within a round trip; wait briefly for it, then navigate regardless
 * so a blocked or slow analytics host can never trap the player.
 */
export function trackThenNavigate(name, data, navigate, waitMs = 350) {
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    navigate();
  };
  if (!tracker()) {
    // Queue it in case the tracker is just arriving; don't hold up the click.
    track(name, data);
    leave();
    return;
  }
  let timer;
  Promise.race([
    track(name, data),
    new Promise((resolve) => { timer = setTimeout(resolve, waitMs); }),
  ]).then(() => {
    clearTimeout(timer);
    leave();
  });
}
