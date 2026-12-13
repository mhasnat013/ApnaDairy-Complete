// ApnaDairy theme — single source of truth. Token names are stable — do
// not rename. Never hardcode hex in screens.
//
// GOOGLE-COLOUR RETEME (2026-12-13): the forest/amber system is retired.
// The palette is built from the four Google logo hues — blue #4285F4,
// red #EA4335, yellow #FBBC04, green #34A853 — over tinted surfaces
// (NO plain white cards: card/surface/input are blue/green tints in
// light mode, deep navy in dark mode). Pure Google hues FAIL white-text
// contrast (blue 3.6:1, red 3.9:1, yellow 1.9:1, green 3.1:1), so:
//   - gBlue/gRed/gYellow/gGreen are for icons, accents and large
//     elements ONLY — never white text on them;
//   - text-bearing fills use Google's darker shades: fillBlue #1a73e8
//     (white 4.51:1), fillGreen #188038 (white 5.02:1), fillRed
//     #d93025 (white 4.77:1), fillYellow #FBBC04 with an INK #202124
//     label (9.43:1; primaryDeep #174ea6 is 4.59:1 and also passes);
//   - text on tints uses the *Text tokens (blueText/greenText/redText/
//     yellowText), chips pair a *Tint background with its *Text colour.
// Legacy token names keep their roles with new values: crimson/accent
// are Google yellow (labels on them are DARK — ink or primaryDeep,
// never white), splashGreen is deep Google blue #174ea6 (white text
// 7.85:1), primary is fillBlue. In dark mode success/danger/accentText
// are LIGHT colours for text on dark surfaces — a fill made from them
// needs a DARK label; AppButton danger instead uses fillRed + white
// in both modes (4.77:1).
// chatTint is the timestamp colour on a blue chat bubble: it passes
// only on a deep bubble — #d3e3fd on primaryDeep #174ea6 is 6.04:1
// (light) and #aecbfa on #174ea6 is 4.75:1 (dark); on primary
// #1a73e8 it FAILS (3.47:1 / 2.73:1), so chat bubbles must use
// primaryDeep, not primary, as their fill.
// Two palettes share one key set (`Palette`); `colors` keeps the legacy
// token names and always equals the light theme, so existing importers
// keep working unchanged.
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
  // crimson = Google-yellow deal/CTA accent (stable name, yellow value).
  // White text on a crimson fill is 1.9:1 — labels must be DARK (ink
  // #202124 9.43:1, or primaryDeep #174ea6 4.59:1). crimsonDeep =
  // deeper yellow #f9ab00 (gradient end / pressed fill; primaryDeep on
  // it is only 4.05:1 — ink on it is 8.32:1). crimsonTint = pale
  // yellow tint for discount badges. splashGreen = deep-blue splash bg.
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
  /** Tinted section band behind headers/totals: blue tint (light) /
   *  raised navy (dark); body text passes well above 4.5:1 on both. */
  band: string;
  /** Translucent Google-blue border around Home section cards. */
  sectionBorder: string;
  /** Pure white, SAME in both palettes — the ONLY safe white for text
   *  on coloured fills (blue/green/red fills, deep-blue heroes/bubbles).
   *  TRAP: c.surface / c.card are tints (light) / navy (dark), so text
   *  written with them on a coloured fill fails — use c.white there.
   *  Never a card background: cards use the tinted c.card token. */
  white: string;
  // Google logo hues (same both modes): icons/accents/large elements
  // only, NEVER white text on them (3.6/3.9/1.9/3.1:1).
  gBlue: string;
  gRed: string;
  gYellow: string;
  gGreen: string;
  // Per-hue tints (chip/badge backgrounds) + text colours readable on
  // the matching tint and on card/background.
  blueTint: string;
  greenTint: string;
  yellowTint: string;
  redTint: string;
  blueText: string;
  greenText: string;
  redText: string;
  yellowText: string;
  // Text-bearing fills (same both modes): white labels on
  // blue/green/red (4.51/5.02/4.77:1), INK #202124 on yellow (9.43:1).
  fillBlue: string;
  fillGreen: string;
  fillRed: string;
  fillYellow: string;
}

/** Light theme — Google hues over blue/green tints, no white cards.
 *  Ink on background 14.48:1; textMuted >=5.78:1 on every light tint;
 *  white on primary 4.51:1, on primaryDeep 7.85:1; dark labels on
 *  yellow fills only. */
export const lightPalette: Palette = {
  background: '#eef3fe',
  surface: '#dbe7fd',
  surfaceAlt: '#e6f4ea',
  text: '#202124',
  textMuted: '#4d5156',
  border: '#b6cdf5',
  primary: '#1a73e8',
  primaryDeep: '#174ea6',
  accent: '#FBBC04',
  accentText: '#854d00',
  crimson: '#FBBC04',
  crimsonDeep: '#f9ab00',
  crimsonTint: '#feefc3',
  splashGreen: '#174ea6',
  success: '#137333',
  danger: '#a50e0e',
  dangerTint: '#fad2cf',
  successTint: '#ceead6',
  accentTint: '#feefc3',
  amberTint: '#feefc3',
  amberDark: '#854d00',
  chatTint: '#d3e3fd',
  line: '#b6cdf5',
  verifiedBlue: '#1a73e8',
  gradientStart: '#1a73e8',
  gradientEnd: '#174ea6',
  card: '#dbe7fd',
  input: '#e8f0fe',
  band: '#d3e3fd',
  sectionBorder: 'rgba(66,133,244,0.45)',
  white: '#ffffff',
  gBlue: '#4285F4',
  gRed: '#EA4335',
  gYellow: '#FBBC04',
  gGreen: '#34A853',
  blueTint: '#dbe7fd',
  greenTint: '#ceead6',
  yellowTint: '#feefc3',
  redTint: '#fad2cf',
  blueText: '#1558b0',
  greenText: '#137333',
  redText: '#a50e0e',
  yellowText: '#854d00',
  fillBlue: '#1a73e8',
  fillGreen: '#188038',
  fillRed: '#d93025',
  fillYellow: '#FBBC04',
};

/** Dark theme — deep navy surfaces, same Google hues. Text #e8eaed
 *  >=11.64:1 on dark surfaces, textMuted >=7.76:1, light accent/
 *  success/danger/blue text >=6.70:1 on the dark card. Fills unchanged
 *  from light, so buttons read identically in both modes; success/
 *  danger here are LIGHT text colours, not fills. Yellow fills still
 *  take DARK labels — never white. */
export const darkPalette: Palette = {
  background: '#0d1526',
  surface: '#16213a',
  surfaceAlt: '#1d2b4a',
  text: '#e8eaed',
  textMuted: '#bdc1c6',
  border: '#33507e',
  primary: '#1a73e8',
  primaryDeep: '#174ea6',
  accent: '#FBBC04',
  accentText: '#fdd663',
  crimson: '#FBBC04',
  crimsonDeep: '#f9ab00',
  crimsonTint: '#33290a',
  splashGreen: '#174ea6',
  success: '#81c995',
  danger: '#f28b82',
  dangerTint: '#3a1d1a',
  successTint: '#17301f',
  accentTint: '#33290a',
  amberTint: '#33290a',
  amberDark: '#fdd663',
  chatTint: '#aecbfa',
  line: '#33507e',
  verifiedBlue: '#8ab4f8',
  gradientStart: '#3367d6',
  gradientEnd: '#174ea6',
  card: '#16213a',
  input: '#1d2b4a',
  band: '#1d2b4a',
  sectionBorder: 'rgba(138,180,248,0.45)',
  white: '#ffffff',
  gBlue: '#4285F4',
  gRed: '#EA4335',
  gYellow: '#FBBC04',
  gGreen: '#34A853',
  blueTint: '#1a2b4d',
  greenTint: '#17301f',
  yellowTint: '#33290a',
  redTint: '#3a1d1a',
  blueText: '#8ab4f8',
  greenText: '#81c995',
  redText: '#f28b82',
  yellowText: '#fdd663',
  fillBlue: '#1a73e8',
  fillGreen: '#188038',
  fillRed: '#d93025',
  fillYellow: '#FBBC04',
};

/** Legacy token names — always the LIGHT palette values. Key names are
 *  historical (cream/forest/amber now hold Google values); prefer
 *  useTheme() tokens in new code. */
export const colors = {
  cream: '#eef3fe',
  ivory: '#dbe7fd',
  forest: '#1a73e8',
  forestDeep: '#174ea6',
  amber: '#FBBC04',
  crimson: '#FBBC04',
  crimsonDeep: '#f9ab00',
  crimsonTint: '#feefc3',
  splashGreen: '#174ea6',
  ink: '#202124',
  sage: '#4d5156',
  success: '#137333',
  danger: '#a50e0e',
  dangerTint: '#fad2cf',
  successTint: '#ceead6',
  amberTint: '#feefc3',
  amberDark: '#854d00',
  chatTint: '#d3e3fd',
  line: '#b6cdf5',
  verifiedBlue: '#1a73e8',
  gradientStart: '#1a73e8',
  gradientEnd: '#174ea6',
  band: '#d3e3fd',
  sectionBorder: 'rgba(66,133,244,0.45)',
  white: '#ffffff',
  gBlue: '#4285F4',
  gRed: '#EA4335',
  gYellow: '#FBBC04',
  gGreen: '#34A853',
  blueTint: '#dbe7fd',
  greenTint: '#ceead6',
  yellowTint: '#feefc3',
  redTint: '#fad2cf',
  blueText: '#1558b0',
  greenText: '#137333',
  redText: '#a50e0e',
  yellowText: '#854d00',
  fillBlue: '#1a73e8',
  fillGreen: '#188038',
  fillRed: '#d93025',
  fillYellow: '#FBBC04',
};
