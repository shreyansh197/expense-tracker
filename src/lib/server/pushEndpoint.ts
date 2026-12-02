/**
 * Allow-list for Web Push subscription endpoints.
 *
 * The server POSTs to whatever endpoint a subscriber registers, so accepting an
 * arbitrary URL is a server-side request forgery vector (internal hosts/ports,
 * with delivery errors persisted and readable). Browsers only ever hand out
 * endpoints on their vendor's push service, so restrict to those hosts.
 */
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge, Brave, Opera, Samsung Internet
  "push.services.mozilla.com", // Firefox (updates.push.services.mozilla.com)
  "push.apple.com", // Safari / iOS (web.push.apple.com)
  "notify.windows.com", // Windows Notification Service
];

const MAX_ENDPOINT_LENGTH = 2048;

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}
