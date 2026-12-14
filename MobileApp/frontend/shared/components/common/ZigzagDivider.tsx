// ZigzagDivider — screenshot story standard (2026-12-14): a sharp
// zigzag/wave edge between the picture and the text panel below it.
// Two stacked tooth rows: an amber row peeking out behind/above the
// panel-colour row, so the edge reads as an amber zigzag outline on
// top of the deep-forest panel. Pure Views (border triangles) — no
// SVG dependency. Teeth point UP into the picture; place this at the
// top of the text panel with a negative marginTop of -height so the
// teeth bite into the picture's bottom edge.
import React from 'react';
import { View, useWindowDimensions } from 'react-native';

export function ZigzagDivider({
  color,
  accent,
  toothWidth = 22,
  toothHeight = 13,
}: {
  /** Text-panel colour (the main teeth). */
  color: string;
  /** Outline colour showing above the main teeth (amber). */
  accent: string;
  toothWidth?: number;
  toothHeight?: number;
}) {
  const { width } = useWindowDimensions();
  const count = Math.ceil(width / toothWidth) + 2;
  const teeth = (fill: string, keyPrefix: string) => (
    <View
      pointerEvents="none"
      style={{ flexDirection: 'row', marginLeft: -toothWidth / 2 }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={`${keyPrefix}-${i}`}
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: toothWidth / 2,
            borderRightWidth: toothWidth / 2,
            borderBottomWidth: toothHeight,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: fill,
          }}
        />
      ))}
    </View>
  );
  return (
    <View pointerEvents="none" style={{ height: toothHeight + 5, overflow: 'hidden' }}>
      {/* Amber outline row, shifted up so only its tips show. */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        {teeth(accent, 'accent')}
      </View>
      {/* Panel-colour row on top of it, 5px lower. */}
      <View style={{ position: 'absolute', top: 5, left: 0, right: 0 }}>
        {teeth(color, 'panel')}
      </View>
    </View>
  );
}
