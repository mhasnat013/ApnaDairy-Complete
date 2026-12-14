// ApnaDairy theme — single source of truth. Hex values synced to the official
// landing page (https://apnadairy-psi.vercel.app/, CSS vars --color-*).
// Token names are stable — do not rename. Never hardcode hex in screens.
//
// Two palettes share one key set (`Palette`): `lightPalette` is the boosted
// -contrast light theme, `darkPalette` is the fun layered-forest dark mode (v1.0.8). `colors`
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
  // v4 — the red accent is GONE (2026-12-04 UI feedback: red -> yellow).
  // crimson = amber CTA/discount accent (Get started, discount banner,
  // Add more). The token NAME is stable so every existing c.crimson
  // usage flips to amber in one change — but the VALUE is now amber,
  // so white text on a crimson fill FAILS (2.1:1): any label on a
  // crimson fill must be DARK (c.primaryDeep #173a28, 6.0:1 on amber;
  // c.accentText #6b4a00 is only 3.8:1 on amber — NOT enough for text).
  // crimsonDeep = darker amber (gradient end / pressed state, fill only).
  // crimsonTint = pale amber tint for discount badges (see pairing note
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
  /** Tinted section band — alternating sand (light) / lighter deep-green
   *  (dark) strip behind headers, totals and section bands. Text #14231a
   *  on light band is 12.8:1; white text on dark band is 8.6:1; accentText
   *  on light band is 6.3:1 (all computed WCAG ratios). */
  band: string;
  /** Light translucent gold border around Home section cards (theme
   *  consistency 2026-12-09): amber at 45% opacity in light mode,
   *  light amber at 45% in dark mode — visible on cream and on deep
   *  green without shouting. */
  sectionBorder: string;
  /** Pure white, SAME in both palettes — the ONLY safe white for text on
   *  coloured fills (gradient heroes, forest chat bubbles, amber chips,
   *  amber crimson-token fills). TRAP: c.surface is white in light mode but deep
   *  green #0f4d36 in dark mode, so text written with c.surface /
   *  c.background / c.primary on a coloured fill fails at ~2:1 in dark
   *  mode — always use c.white there. Module-level StyleSheet.create
   *  blocks cannot call the theme hook; they keep a local
   *  const WHITE = '#ffffff' which equals this token by definition. */
  white: string;
  // Google-retheme token names (2026-12-13) kept for compatibility after
  // the colour revert to the original forest/amber palette — values are
  // original-palette equivalents: gBlue=forest, gRed=danger, gYellow=
  // amber, gGreen=success; tints/text/fills map the same way.
  gBlue: string;
  gRed: string;
  gYellow: string;
  gGreen: string;
  blueTint: string;
  greenTint: string;
  yellowTint: string;
  redTint: string;
  blueText: string;
  greenText: string;
  redText: string;
  yellowText: string;
  fillBlue: string;
  fillGreen: string;
  fillRed: string;
  fillYellow: string;
  // Redesign 2026-12-14 semantic roles: primary=forest, secondary=amber,
  // info=Google blue, success=Google green, warning=Google yellow,
  // error=Google red. Exact Google hexes live in gBlue/gRed/gYellow/
  // gGreen (dots/accents); *Text/*Tint/fill* are contrast-safe shades
  // for small text and filled controls.
  secondary: string;
  onPrimary: string;
  onSecondary: string;
  info: string;
  infoTint: string;
  infoText: string;
  warning: string;
  warningTint: string;
  warningText: string;
  error: string;
  errorTint: string;
  errorText: string;
  gloss: string;
  /** Modal/photo backdrop scrim (forest-tinted, never flat black). */
  overlay: string;
  /** Translucent white fill on forest headers (Skip/back pills). */
  onDarkSoft: string;
  /** Translucent white border on forest headers. */
  onDarkBorder: string;
  /** Card/button shadow colour (deep forest light, near-black green dark). */
  shadow: string;
}

/** Light theme — boosted contrast (the old look was dull/washed-out). */
export const lightPalette: Palette = {
  background: '#f7f1e3', // warm sand-tinted page background (v4: visibly tinted, not near-white)
  surface: '#fffcf4', // ivory cards / surfaces
  surfaceAlt: '#f7f1e3', // cream alt surface (old page background)
  text: '#14231a', // near-black primary text (15.1:1 on background)
  textMuted: '#4d5a50', // secondary text (6.7:1 on background)
  border: '#d8cdb2', // visible borders / dividers
  primary: '#1f4d36', // brand forest, buttons
  primaryDeep: '#173a28', // dark brand green: logo mark, overlays
  accent: '#e2a93b', // amber accent, badges, warnings — v4 SECONDARY in both palettes (as text use accentText; raw amber on cream is 2.1:1)
  accentText: '#6b4a00', // dark amber, readable on light (7.9:1)
  // v4 (2026-12-04 UI feedback) — red is GONE, the accent is amber.
  // crimson/crimsonDeep/crimsonTint keep their STABLE token names but
  // now hold amber values, so every c.crimson usage flips in one change.
  // White text on a crimson (amber) fill is 2.1:1 — NEVER use it; labels
  // on amber fills are c.primaryDeep #173a28 (6.0:1). Text ON a white
  // pill over amber uses c.primaryDeep too (12.6:1); c.accentText is
  // 3.8:1 on amber and must not label an amber fill.
  crimson: '#e2a93b', // amber CTA/discount accent; DARK text on fill only (primaryDeep 6.0:1, white 2.1:1)
  crimsonDeep: '#9a6511', // darker amber, gradient end / pressed fill; white text on fill 5.0:1
  crimsonTint: '#f8e7bf', // pale amber tint for discount badges; primaryDeep text on it 10.3:1
  splashGreen: '#1f4d36', // deep green splash background; white text on it 8.8:1
  success: '#2e7d4f',
  danger: '#a8402b',
  dangerTint: '#f9dedc', // light tint for danger chips / banners
  successTint: '#ceead6', // light tint for success chips / badges
  accentTint: '#f8e7bf', // light tint for amber chips
  amberTint: '#f8e7bf',
  amberDark: '#9a6511', // dark amber for text on light tints
  chatTint: '#cfe3d4', // pale green for timestamps on forest chat bubbles
  line: '#d8cdb2',
  verifiedBlue: '#1D9BF0', // verified blue tick (ShopBadge)
  gradientStart: '#2e7d4f', // gradient start: green gradient cards
  gradientEnd: '#173a28', // gradient end: green gradient cards
  card: '#fffcf4',
  input: '#fffcf4',
  band: '#f1e3b8', // amber-sand section band (light)
  sectionBorder: 'rgba(226, 169, 59, 0.45)', // light translucent gold border (Home section cards)
  white: '#ffffff', // text on coloured fills (see Palette.white)
  gBlue: '#4285F4', gRed: '#EA4335', gYellow: '#FBBC05', gGreen: '#34A853',
  blueTint: '#d3e3fd', greenTint: '#ceead6', yellowTint: '#feefc3', redTint: '#f9dedc',
  blueText: '#185abc', greenText: '#137333', redText: '#b3261e', yellowText: '#7a5c00',
  fillBlue: '#1a73e8', fillGreen: '#137333', fillRed: '#c5221f', fillYellow: '#e2a93b',
  secondary: '#e2a93b', onPrimary: '#fffcf4', onSecondary: '#173a28',
  info: '#4285F4', infoTint: '#d3e3fd', infoText: '#185abc',
  warning: '#FBBC05', warningTint: '#feefc3', warningText: '#7a5c00',
  error: '#EA4335', errorTint: '#f9dedc', errorText: '#b3261e',
  gloss: 'rgba(255,255,255,0.14)',
  overlay: 'rgba(23,58,40,0.55)',
  onDarkSoft: 'rgba(255,255,255,0.16)',
  onDarkBorder: 'rgba(255,255,255,0.38)',
  shadow: '#173a28',
};

/** Dark theme — DEEP GREEN whole-app (v4). The v2/v3 true-black dark mode
 *  is wrong per the user: dark mode must be deep green from the video-green
 *  family (#055634 splash green), NEVER pure black. Body text is pure white
 *  / #c9d8cf on #0a3d2b (12.2:1 / 8.3:1), well above the 4.5:1 minimum.
 *  Contrast (all computed, WCAG): white text on background 12.2:1, on
 *  surface 9.8:1, on surfaceAlt 8.0:1; textMuted on background 8.3:1, on
 *  surface 6.7:1, on surfaceAlt 5.4:1; amber accent as TEXT on background
 *  5.8:1, on surface 4.7:1; amber accentText on background 7.8:1, on
 *  surface 6.3:1, on surfaceAlt 5.1:1; success #7ddba8 on background 7.3:1,
 *  on surface 5.9:1, on surfaceAlt 4.8:1, on successTint 8.1:1; danger
 *  #ffb4a2 on background 7.2:1, on surface 5.8:1, on surfaceAlt 4.7:1, on
 *  dangerTint 9.1:1; white text on a primary fill 5.1:1; dark (#173a28)
 *  text on an amber (crimson-token) fill 6.0:1 — white on amber is
 *  2.1:1 and must never be used.
 *  RULE: crimson TEXT does NOT read on deep green — in dark mode the
 *  crimson token is AMBER (v4 red->yellow), and amber text on deep green
 *  reads fine (accent #e2a93b on background is 5.8:1), but WHITE text on
 *  a crimson (amber) fill is 2.1:1 and must never be used — labels on
 *  amber fills are DARK (#173a28, 6.0:1) in both palettes.
 *  Success/danger were brightened one step from v3
 *  (#4caf7d -> #7ddba8, #e57373 -> #ffb4a2): the v3 values were 4.5:1 /
 *  3.6:1 (success) and 4.1:1 / 3.3:1 (danger) on background / surface and
 *  failed on cards; the v4 values pass on background, surface and
 *  surfaceAlt. AppButton danger in dark mode pairs the light danger fill
 *  with DARK label text (#3d1a15 on #ffb4a2, 9.1:1) — white on that fill
 *  would be 1.7:1 (see AppButton.tsx). */
export const darkPalette: Palette = {
  // v1.0.8 fun dark redesign (2026-12-14): layered forest greens (deep
  // page -> richer card -> bright alt) + amber + Google blue/red/yellow/
  // green gloss shades, never one flat dark colour. Contrast (WCAG,
  // computed): text 16.2:1 bg / 11.5:1 card; textMuted 10.7 / 7.5;
  // accentText 11.5 / 8.1; blueText 9.1 / 6.4; greenText 10.6 / 7.5;
  // redText 9.1 / 6.4; yellowText 11.8 / 8.3; success 10.8 / 7.6;
  // danger 9.8 / 6.9; tint pairs 7.9-9.3:1; white on primary 4.6:1,
  // on fillBlue 4.5, fillGreen 6.0, fillRed 4.8; primaryDeep on amber
  // 7.5:1 (white on amber still banned). primary is a FILL colour: as
  // small text/icon on card it is only ~3:1, so shared components use
  // greenText/accentText for icons/spinners on dark surfaces.
  background: '#06231a', // deepest forest page background
  surface: '#0d3b2a', // rich forest cards / surfaces
  surfaceAlt: '#17573a', // bright forest alt surface / discs (text 8.3:1)
  text: '#f4fff7', // warm near-white (16.2:1 on background)
  textMuted: '#b9d6c2', // pale mint secondary text (10.7:1 on background)
  border: '#2f7d5a', // bright forest borders, visible on every layer
  primary: '#27855a', // gloss forest fill; white text on fill 4.6:1
  primaryDeep: '#0a3524', // header green + dark label text on amber (7.5:1)
  accent: '#f2b63d', // bright amber secondary; as text 9.1:1 on bg
  accentText: '#ffd166', // light amber text (11.5:1 on background)
  crimson: '#f2b63d', // amber CTA (stable token name); DARK text on fill only
  crimsonDeep: '#b97a14', // darker amber, gradient end / pressed fill only
  crimsonTint: '#3d2c0d', // dark amber tint; accentText on it 9.3:1
  splashGreen: '#08402b', // splash green (brand moment); white text 11.8:1
  success: '#6ee7a8', // bright mint success (10.8:1 on background)
  danger: '#ffb59d', // warm peach danger (9.8:1 on background)
  dangerTint: '#3d1a12',
  successTint: '#0d3320',
  accentTint: '#3d2c0d',
  amberTint: '#3d2c0d',
  amberDark: '#ffd166',
  chatTint: '#d7f2df', // pale mint timestamps on forest chat bubbles
  line: '#2f7d5a',
  verifiedBlue: '#4db2ff', // brighter tick, readable on dark (7.2:1 on bg)
  gradientStart: '#27855a', // white hero text 4.6:1 at the bright end
  gradientEnd: '#0b3d2a',
  card: '#0e402c',
  input: '#123f2c', // inputs sit one shade above the page, below cards' edge
  band: '#33270e', // dark amber section band — fun contrast vs forest; white 14.3:1
  sectionBorder: 'rgba(242, 182, 61, 0.55)', // gold card edge, pops on forest
  white: '#ffffff',
  gBlue: '#4285F4', gRed: '#EA4335', gYellow: '#FBBC05', gGreen: '#34A853',
  blueTint: '#16294d', greenTint: '#0d3320', yellowTint: '#3a2f0d', redTint: '#3d1a12',
  blueText: '#9ec1ff', greenText: '#7ee2a8', redText: '#ffab91', yellowText: '#ffd54d',
  fillBlue: '#1a73e8', fillGreen: '#137333', fillRed: '#d93025', fillYellow: '#f2b63d',
  secondary: '#f2b63d', onPrimary: '#ffffff', onSecondary: '#0a3524',
  info: '#6ea8fe', infoTint: '#16294d', infoText: '#9ec1ff',
  warning: '#FBBC05', warningTint: '#3a2f0d', warningText: '#ffd54d',
  error: '#ff8a75', errorTint: '#3d1a12', errorText: '#ffab91',
  gloss: 'rgba(255,255,255,0.20)',
  overlay: 'rgba(2,18,12,0.68)',
  onDarkSoft: 'rgba(255,255,255,0.16)',
  onDarkBorder: 'rgba(255,255,255,0.38)',
  shadow: '#02120c',
};

/** Legacy token names — always the LIGHT palette. Values boosted for
 *  contrast where the light palette differs from the old tokens
 *  (cream, ivory, ink, sage, line); everything else unchanged. */
export const colors = {
  cream: '#fdf6e3', // page background (sand-tinted, v4)
  ivory: '#ffffff', // cards / surfaces
  forest: '#1f4d36', // brand primary, buttons
  forestDeep: '#173a28', // dark brand green: logo mark, overlays
  amber: '#e2a93b', // accent, badges, warnings
  crimson: '#e2a93b', // amber CTA/discount accent (light value; v4 red->yellow)
  crimsonDeep: '#9a6511', // darker amber, fill / gradient end (light value)
  crimsonTint: '#f8e7bf', // pale amber tint for discount badges (light value)
  splashGreen: '#1f4d36', // v3 deep green splash background
  ink: '#14231a', // primary text
  sage: '#4d5a50', // secondary text
  success: '#2e7d4f',
  danger: '#a8402b',
  dangerTint: '#f9dedc',
  successTint: '#ceead6',
  amberTint: '#f8e7bf',
  amberDark: '#9a6511',
  chatTint: '#cfe3d4',
  line: '#d8cdb2', // dividers
  verifiedBlue: '#1D9BF0',
  gradientStart: '#2e7d4f',
  gradientEnd: '#173a28',
  band: '#f1e3b8', // amber-sand section band (light value)
  sectionBorder: 'rgba(226, 169, 59, 0.45)', // light translucent gold border (light value)
  white: '#ffffff', // text on coloured fills (light value; same in dark)
  gBlue: '#4285F4', gRed: '#EA4335', gYellow: '#FBBC05', gGreen: '#34A853',
  blueTint: '#d3e3fd', greenTint: '#ceead6', yellowTint: '#feefc3', redTint: '#f9dedc',
  blueText: '#185abc', greenText: '#137333', redText: '#b3261e', yellowText: '#7a5c00',
  fillBlue: '#1a73e8', fillGreen: '#137333', fillRed: '#c5221f', fillYellow: '#e2a93b',
  secondary: '#e2a93b', onPrimary: '#fffcf4', onSecondary: '#173a28',
  info: '#4285F4', infoTint: '#d3e3fd', infoText: '#185abc',
  warning: '#FBBC05', warningTint: '#feefc3', warningText: '#7a5c00',
  error: '#EA4335', errorTint: '#f9dedc', errorText: '#b3261e',
  gloss: 'rgba(255,255,255,0.14)',
  overlay: 'rgba(23,58,40,0.55)',
  onDarkSoft: 'rgba(255,255,255,0.16)',
  onDarkBorder: 'rgba(255,255,255,0.38)',
  shadow: '#173a28',
};

/** Card colouring system (2026-12-14 remake, Hasnat): cards rotate
 *  through SIX glossy colours — forest, amber + Google blue/red/yellow/green —
 *  never one dull colour everywhere, never too dark. Each entry:
 *  fill = saturated card/header fill, tint = pale card background,
 *  ink = readable text on the tint, onFill = readable text on the fill.
 *  Bottle logo + forest/amber brand stay; this only colours cards. */
export const CARD_COLOURS = [
  { name: 'forest', fill: '#1f4d36', accent: '#34A853', tint: '#dcefe3', ink: '#173a28', onFill: '#ffffff' },
  { name: 'amber', fill: '#e2a93b', accent: '#FBBC05', tint: '#f8e7bf', ink: '#6b4a00', onFill: '#173a28' },
  { name: 'blue', fill: '#1a73e8', accent: '#4285F4', tint: '#e8f0fe', ink: '#185abc', onFill: '#ffffff' },
  { name: 'red', fill: '#c5221f', accent: '#EA4335', tint: '#fce8e6', ink: '#b3261e', onFill: '#ffffff' },
  { name: 'yellow', fill: '#FBBC05', accent: '#FBBC05', tint: '#fef7e0', ink: '#7a5c00', onFill: '#173a28' },
  { name: 'green', fill: '#137333', accent: '#34A853', tint: '#e6f4ea', ink: '#137333', onFill: '#ffffff' },
] as const;

/** Dark-mode twin of CARD_COLOURS (v1.0.8): same six fun fills, deep
 *  gloss tints with bright readable ink (7.9-9.3:1 on the tint). */
export const CARD_COLOURS_DARK = [
  { name: 'forest', fill: '#27855a', accent: '#34A853', tint: '#0d3320', ink: '#7ee2a8', onFill: '#ffffff' },
  { name: 'amber', fill: '#f2b63d', accent: '#FBBC05', tint: '#3d2c0d', ink: '#ffd166', onFill: '#0a3524' },
  { name: 'blue', fill: '#1a73e8', accent: '#4285F4', tint: '#16294d', ink: '#9ec1ff', onFill: '#ffffff' },
  { name: 'red', fill: '#d93025', accent: '#EA4335', tint: '#3d1a12', ink: '#ffab91', onFill: '#ffffff' },
  { name: 'yellow', fill: '#FBBC05', accent: '#FBBC05', tint: '#3a2f0d', ink: '#ffd54d', onFill: '#0a3524' },
  { name: 'green', fill: '#137333', accent: '#34A853', tint: '#0d3320', ink: '#7ee2a8', onFill: '#ffffff' },
] as const;

export function cardColour(index: number, dark = false) {
  const list = dark ? CARD_COLOURS_DARK : CARD_COLOURS;
  const n = list.length;
  return list[((index % n) + n) % n];
}
