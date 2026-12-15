// GoogleG — correct multicolour Google "G" for the Continue with
// Google buttons (v1.0.8: redrawn — red/yellow/green ring segments +
// blue bar in official Google colours #EA4335/#FBBC05/#34A853/
// #4285F4; the old embedded mark had a flat blue slab). Embedded PNG,
// no binary asset push, no new dep. Rendered on a white disc so the
// mark reads correctly on the ivory light button AND the forest
// dark-mode button alike.
import React from 'react';
import { View, Image, I18nManager } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

const SRC = { uri: 'data:image/png;base64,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' };

export function GoogleG({ size = 22 }: { size?: number }) {
  const { colors: c } = useTheme();
  const disc = size + 8;
  return (
    <View
      style={{ 
        width: disc, height: disc, borderRadius: disc / 2,
        backgroundColor: c.white, borderWidth: 1, borderColor: c.sectionBorder,
        alignItems: 'center', justifyContent: 'center', direction: 'ltr',
        shadowColor: c.shadow, shadowOpacity: 0.15, shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 }, elevation: 2,
      }}
    >
      {/* Plain RN Image, not AppImage: AppImage swaps in the bottle
          picture on load failure, and the G must never flip in RTL —
          direction:'ltr' + no scaleX transform keeps the blue bar on
          the right, red on top, yellow left, green bottom. */}
      <Image
        source={SRC}
        style={{ width: size, height: size, direction: 'ltr', transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }}
        resizeMode="contain"
        accessibilityLabel="Google"
      />
    </View>
  );
}
