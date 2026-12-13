// The player's browser and system, from the User-Agent header. The device type (phone,
// tablet, desktop) comes from the page instead: iPads present themselves as Macs.

// Checked in order: most browsers also claim to be Chrome and Safari.
const BROWSERS = [
  ['Edge', /Edg(?:e|A|iOS)?\//],
  ['Opera', /OPR\/|Opera/],
  ['Samsung Internet', /SamsungBrowser\//],
  ['Firefox', /Firefox\/|FxiOS\//],
  ['Chrome', /Chrome\/|CriOS\//],
  ['Safari', /Version\/[\d.]+.*Safari\//],
];

const SYSTEMS = [
  ['iOS', /iPhone|iPad|iPod/],
  ['Android', /Android/],
  ['ChromeOS', /CrOS/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X|Macintosh/],
  ['Linux', /Linux/],
];

const DEVICE_TYPES = ['web-phone', 'web-tablet', 'web-desktop'];

const firstMatch = (list, ua) => list.find(([, re]) => re.test(ua))?.[0] ?? 'other';

export function browserAndOs(req) {
  const ua = String(req.headers['user-agent'] ?? '');
  return { browser: firstMatch(BROWSERS, ua), os: firstMatch(SYSTEMS, ua) };
}

export const cleanDeviceType = (type) => (DEVICE_TYPES.includes(type) ? type : null);
