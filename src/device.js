// What the game is played on: web-phone, web-tablet or web-desktop, as Fotoloco reports it
// (same PostHog project). Inferred, as a page can't know for sure, from the user agent,
// Chrome's own mobile flag and the screen. The browser and system are read by the server.

// iPads present themselves as Macs (since iPadOS 13); Macs have no touch screen.
const isIpad = () =>
  /iPad/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' &&
    (navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(pointer: coarse)').matches));

export const deviceType = (() => {
  const ua = navigator.userAgent;
  if (/iPhone|iPod|Windows Phone/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua))) return 'web-phone';
  // Android tablets don't say Mobile.
  if (isIpad() || /Android|Tablet|Silk|Kindle|PlayBook/.test(ua)) return 'web-tablet';
  if (navigator.userAgentData?.mobile) return 'web-phone';
  // Unknown, but only a touch screen, and a narrow one: a phone.
  const touchOnly = window.matchMedia?.('(pointer: coarse) and (hover: none)').matches;
  if (touchOnly && Math.min(screen.width, screen.height) < 600) return 'web-phone';
  return 'web-desktop';
})();
