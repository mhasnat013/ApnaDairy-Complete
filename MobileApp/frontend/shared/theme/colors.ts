// ApnaDairy theme — single source of truth. Hex values synced to the official
// landing page (https://apnadairy-psi.vercel.app/, CSS vars --color-*).
// Token names are stable — do not rename. Never hardcode hex in screens.
//
// Two palettes share one key set (`Palette`): `lightPalette` is the boosted
// -contrast light theme, `darkPalette` is deep-green dark mode (v4). `colors`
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
  background: '#0a3d2b', // deep green page background (darker sibling of splashGreen #055634)
  surface: '#0f4d36', // deep-green cards / surfaces (white text 9.8:1)
  surfaceAlt: '#145c40', // lighter deep-green alt surface / inputs (white text 8.0:1)
  text: '#ffffff', // 12.2:1 on background
  textMuted: '#c9d8cf', // pale green-grey secondary text (8.3:1 on background)
  border: '#357a5c', // muted green borders / dividers, visible on deep green
  primary: '#2e7d4f', // UNCHANGED (forest family); white text on fill 5.1:1 — never as text on green
  primaryDeep: '#173a28', // UNCHANGED; dark label text on amber fills (6.0:1)
  accent: '#e2a93b', // amber secondary — UNCHANGED; as text 5.8:1 on bg / 4.7:1 on surface
  accentText: '#f5c95c', // light amber text (7.8:1 on background)
  // v4 (2026-12-04 UI feedback) — red is GONE, the accent is amber in
  // dark mode too. crimson keeps its STABLE token name with an amber
  // value; white text on a crimson (amber) fill is 2.1:1 — labels on
  // amber fills are DARK (#173a28, 6.0:1) in both palettes.
  crimson: '#e2a93b', // amber CTA/discount accent (was #d93842 red); DARK text on fill only
  crimsonDeep: '#9a6511', // darker amber, fill/gradient end only; white text on fill 5.0:1
  crimsonTint: '#3a2f10', // dark amber tint for discount badges; pair with accentText (8.4:1) or WHITE text (13.2:1)
  splashGreen: '#1f4d36', // splash screens stay deep green in dark mode (brand moment, not page bg); white text 8.8:1
  success: '#7ddba8', // v4 brightened (see header); 7.3:1 on background
  danger: '#ffb4a2', // v4 brightened (see header); 7.2:1 on background
  dangerTint: '#3d1a15', // also the dark label colour on light danger fills (AppButton danger)
  successTint: '#123524',
  accentTint: '#3a2f10', // amber chips; accentText on it 8.4:1, white text 13.2:1
  amberTint: '#3a2f10',
  amberDark: '#f5c95c',
  chatTint: '#eef7f0', // v4 brightened from #cfe3d4 (was 3.8:1 on dark forest bubbles); 4.6:1 on #2e7d4f
  line: '#357a5c', // same as border
  verifiedBlue: '#1D9BF0',
  gradientStart: '#2e7d4f',
  gradientEnd: '#173a28',
  card: '#0f4d36',
  input: '#145c40',
  band: '#11573d', // lighter deep-green section band (dark)
  sectionBorder: 'rgba(245, 201, 92, 0.45)', // light translucent gold border (Home section cards)
  white: '#ffffff', // text on coloured fills — same value as light (see Palette.white)
  gBlue: '#4285F4', gRed: '#EA4335', gYellow: '#FBBC05', gGreen: '#34A853',
  blueTint: '#172a4a', greenTint: '#123524', yellowTint: '#3a2f10', redTint: '#3d1a15',
  blueText: '#8ab4f8', greenText: '#81c995', redText: '#f28b82', yellowText: '#fdd663',
  fillBlue: '#1a73e8', fillGreen: '#137333', fillRed: '#c5221f', fillYellow: '#e2a93b',
  secondary: '#e2a93b', onPrimary: '#ffffff', onSecondary: '#173a28',
  info: '#4285F4', infoTint: '#172a4a', infoText: '#8ab4f8',
  warning: '#FBBC05', warningTint: '#3a2f10', warningText: '#fdd663',
  error: '#EA4335', errorTint: '#3d1a15', errorText: '#f28b82',
  gloss: 'rgba(255,255,255,0.16)',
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

export function cardColour(index: number) {
  const n = CARD_COLOURS.length;
  return CARD_COLOURS[((index % n) + n) % n];
}
