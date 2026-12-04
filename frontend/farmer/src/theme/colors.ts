// ApnaDairy theme — single source of truth. Hex values synced to the official
// landing page (https://apnadairy-psi.vercel.app/, CSS vars --color-*).
// Token names are stable — do not rename. Never hardcode hex in screens.
export const colors = {
  cream: '#f7f1e3', // page background (landing --color-cream)
  ivory: '#fffcf4', // cards / surfaces (landing --color-surface)
  forest: '#1f4d36', // brand primary, buttons (landing --color-forest)
  forestDeep: '#173a28', // dark brand green: logo mark, overlays (landing --color-forest-deep)
  amber: '#e2a93b', // accent, badges, warnings (landing --color-haldi)
  ink: '#1e2b22', // primary text (landing --color-ink)
  sage: '#6a6f5f', // secondary text (landing --color-muted)
  success: '#2e7d4f',
  danger: '#a8402b', // landing --color-danger
  dangerTint: '#f7dcd4', // light tint for danger chips / banners (no landing token; kept)
  successTint: '#dcefe3', // light tint for success chips / badges (no landing token; kept)
  amberTint: '#f8e7bf', // light tint for amber chips (landing --color-haldi-soft)
  amberDark: '#9a6511', // dark amber for text on light tints (landing --color-amber)
  chatTint: '#cfe3d4', // pale green for timestamps on forest chat bubbles (no landing token; kept)
  line: '#e6dbc2', // dividers (landing --color-line)
  verifiedBlue: '#1D9BF0', // verified blue tick (ShopBadge)
  gradientStart: '#2e7d4f', // gradient start: green gradient cards (matches success)
  gradientEnd: '#173a28', // gradient end: green gradient cards (matches forestDeep)
};
