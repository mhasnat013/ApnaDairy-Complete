// BubbleWordmark — bubble-style "ApnaDairy" writing (v1.0.8 splash
// redesign, no new font/dep): chunky Bricolage ExtraBold letters, each
// tilted/bounced a touch with a soft dark shadow, "Apna" in white and
// "Dairy" in amber on the forest header/splash. `discs` renders the
// big boot-splash version: every letter inside a glossy coloured
// bubble (forest/amber + Google blue/red/yellow/green rotation).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

const LETTERS = 'ApnaDairy'.split('');
// Alternating tilt/bounce per letter — the bubble feel.
const TILT = [-5, 3, -3, 4, -4, 3, -3, 4, -5];
const BOUNCE = [0, -2, 1, -2, 0, -2, 1, -2, 0];

export function BubbleWordmark({
  fontSize = 21,
  discs = false,
  discSize = 38,
}: {
  fontSize?: number;
  discs?: boolean;
  discSize?: number;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const discColours = [c.fillGreen, c.secondary, c.fillBlue, c.fillRed, c.warning, c.fillGreen, c.secondary, c.fillBlue, c.fillRed];
  const discInk = [c.white, c.primaryDeep, c.white, c.white, c.primaryDeep, c.white, c.primaryDeep, c.white, c.white];

  if (discs) {
    return (
      <View style={styles.row} accessibilityLabel="ApnaDairy">
        {LETTERS.map((ch, i) => (
          <View
            key={i}
            style={[
              styles.disc,
              {
                width: discSize,
                height: discSize,
                borderRadius: discSize / 2,
                backgroundColor: discColours[i],
                borderColor: c.onDarkBorder,
                shadowColor: c.shadow,
                transform: [{ rotate: `${TILT[i]}deg` }, { translateY: BOUNCE[i] * 2 }],
              },
            ]}
          >
            <View pointerEvents="none" style={[styles.discGloss, { backgroundColor: c.gloss }]} />
            <Text style={[styles.discText, { fontSize: discSize * 0.52, color: discInk[i] }]}>{ch}</Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.row} accessibilityLabel="ApnaDairy">
      {LETTERS.map((ch, i) => (
        <Text
          key={i}
          style={[
            styles.letter,
            {
              fontSize,
              color: i < 4 ? c.white : c.secondary,
              textShadowColor: c.shadow,
              transform: [{ rotate: `${TILT[i]}deg` }, { translateY: BOUNCE[i] }],
            },
          ]}
        >
          {ch}
        </Text>
      ))}
    </View>
  );
}

/** Gloss dots row — forest/amber + Google blue/red/yellow/green. */
export function GlossDots({ size = 9 }: { size?: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const dots = [c.gBlue, c.gRed, c.secondary, c.gGreen, c.gYellow];
  return (
    <View style={styles.dots} pointerEvents="none">
      {dots.map((col, i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: col,
            borderWidth: 1,
            borderColor: c.onDarkBorder,
          }}
        />
      ))}
    </View>
  );
}

/** Brand tagline, EN (Roman) + UR script, for splash/welcome headers. */
export const TAGLINE = {
  en: 'Technology jo dairy samjhaye',
  ur: 'ٹیکنالوجی جو ڈیری سمجھائے',
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  letter: {
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    letterSpacing: 0.2,
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    overflow: 'hidden',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  discGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '38%',
  },
  discText: { fontFamily: 'BricolageGrotesque_800ExtraBold' },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
