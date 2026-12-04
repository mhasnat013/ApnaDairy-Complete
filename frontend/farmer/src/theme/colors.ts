// ApnaDairy theme — single source of truth. Hex values synced to the official
// landing page (https://apnadairy-psi.vercel.app/, CSS vars --color-*).
// Token names are stable — do not rename. Never hardcode hex in screens.
//
// Two palettes share one key set (`Palette`): `lightPalette` is the boosted
// -contrast light theme, `darkPalette` is true-black dark mode. `colors`
// keeps the legacy token names and always equals the light theme, so
// existing importers keep working unchanged.
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryDeep: string;
  accent: string;
  accentText: string;
  // v3 — video red/green (sampled from ~/workspace/splash-frames/).
  // crimson = CTA/discount accent (Get started, discount banner, Add more).
  // crimsonDeep = darker crimson (gradient end / pressed state, fill only).
  // crimsonTint = pale/dark red tint for discount badges (see pairing note
  // on each palette). splashGreen = deep green splash background.
  crimson: string;
  crimsonDeep: string;
  crimsonTint: string;
  splashGreen: string;
  success: string;
  danger: string;
  dangerTint: string;
  successTint: string;
  accentTint: string;
  amberTint: string;
  amberDark: string;
  chatTint: string;
  line: string;
  verifiedBlue: string;
  gradientStart: string;
  gradientEnd: string;
  card: string;
  input: string;
}

/** Light theme — boosted contrast (the old look was dull/washed-out). */
export const lightPalette: Palette = {
  background: '#fffdf6', // warm near-white page background
  surface: '#ffffff', // pure-white cards / surfaces
  surfaceAlt: '#f7f1e3', // cream alt surface (old page background)
  text: '#14231a', // near-black primary text (16.1:1 on background)
  textMuted: '#4d5a50', // secondary text (7.1:1 on background)
  border: '#d8cdb2', // visible borders / dividers
  primary: '#1f4d36', // brand forest, buttons
  primaryDeep: '#173a28', // dark brand green: logo mark, overlays
  accent: '#e2a93b', // amber accent, badges, warnings
  accentText: '#6b4a00', // dark amber, readable on light (7.9:1)
  // v3 — sampled from the Dribbble reference frames (splash circle, red
  // button, discount banner: dominant red #c62a36; splash bg #055634).
  crimson: '#c62a36', // red CTA/discount accent; white text on fill 5.6:1, text on cream 5.5:1
  crimsonDeep: '#8f1d27', // darker crimson, gradient end / pressed fill; white text on fill 8.9:1
  crimsonTint: '#fbe3e1', // pale red tint for discount badges; crimson text on it 4.5:1
  splashGreen: '#055634', // deep green splash background; white text on it 8.8:1
  success: '#2e7d4f',
  danger: '#a8402b',
  dangerTint: '#f7dcd4', // light tint for danger chips / banners
  successTint: '#dcefe3', // light tint for success chips / badges
  accentTint: '#f8e7bf', // light tint for amber chips
  amberTint: '#f8e7bf',
  amberDark: '#9a6511', // dark amber for text on light tints
  chatTint: '#cfe3d4', // pale green for timestamps on forest chat bubbles
  line: '#d8cdb2',
  verifiedBlue: '#1D9BF0', // verified blue tick (ShopBadge)
  gradientStart: '#2e7d4f', // gradient start: green gradient cards
  gradientEnd: '#173a28', // gradient end: green gradient cards
  card: '#ffffff',
  input: '#ffffff',
};

/** Dark theme — TRUE BLACK whole-app. Body text is pure white / #c9c9c9
 *  on #000000 (21:1 / 12.7:1), well above the 4.5:1 minimum. */
export const darkPalette: Palette = {
  background: '#000000',
  surface: '#121212',
  surfaceAlt: '#1e1e1e',
  text: '#ffffff',
  textMuted: '#c9c9c9',
  border: '#2e2e2e',
  primary: '#2e7d4f',
  primaryDeep: '#173a28',
  accent: '#e2a93b',
  accentText: '#f5c95c',
  // v3 — dark crimson is brightened one step from the sampled #c62a36
  // (3.8:1 on black) to #d93842 so it reads on true black: crimson text
  // on #000000 is 4.6:1, white text on a crimson fill is 4.6:1.
  // RULE: in dark mode put crimson TEXT only on the true-black page
  // background (on surface #121212 it is 4.1:1); on cards use white text
  // on a crimson fill, or white text on crimsonTint (15.9:1). Do NOT put
  // crimson text on crimsonTint (3.5:1).
  crimson: '#d93842',
  crimsonDeep: '#8f1d27', // fill/gradient end only, same as light; white text on fill 8.9:1
  crimsonTint: '#3d1518', // dark red tint for discount badges; pair with WHITE text only
  splashGreen: '#055634', // splash screens stay deep green in dark mode (brand moment, not page bg); white text 8.8:1
  success: '#4caf7d',
  danger: '#e57373',
  dangerTint: '#3d1a15',
  successTint: '#123524',
  accentTint: '#3a2f10',
  amberTint: '#3a2f10',
  amberDark: '#f5c95c',
  chatTint: '#cfe3d4',
  line: '#2e2e2e',
  verifiedBlue: '#1D9BF0',
  gradientStart: '#2e7d4f',
  gradientEnd: '#173a28',
  card: '#121212',
  input: '#1e1e1e',
};

/** Legacy token names — always the LIGHT palette. Values boosted for
 *  contrast where the light palette differs from the old tokens
 *  (cream, ivory, ink, sage, line); everything else unchanged. */
export const colors = {
  cream: '#fffdf6', // page background (boosted from #f7f1e3)
  ivory: '#ffffff', // cards / surfaces
  forest: '#1f4d36', // brand primary, buttons
  forestDeep: '#173a28', // dark brand green: logo mark, overlays
  amber: '#e2a93b', // accent, badges, warnings
  crimson: '#c62a36', // v3 red CTA/discount accent (light value)
  crimsonDeep: '#8f1d27', // v3 darker crimson, fill / gradient end
  crimsonTint: '#fbe3e1', // v3 pale red tint for discount badges
  splashGreen: '#055634', // v3 deep green splash background
  ink: '#14231a', // primary text
  sage: '#4d5a50', // secondary text
  success: '#2e7d4f',
  danger: '#a8402b',
  dangerTint: '#f7dcd4',
  successTint: '#dcefe3',
  amberTint: '#f8e7bf',
  amberDark: '#9a6511',
  chatTint: '#cfe3d4',
  line: '#d8cdb2', // dividers
  verifiedBlue: '#1D9BF0',
  gradientStart: '#2e7d4f',
  gradientEnd: '#173a28',
};
