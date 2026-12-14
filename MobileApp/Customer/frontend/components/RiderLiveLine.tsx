// Live rider location line: "Rider is here · updated HH:MM" + "Open in Maps".
// Shared by the Rider tab and the track screen. The time part is omitted
// until the backend stamps live_updated_at (migration 09). No map view —
// the link opens the device's maps app with the rider's coordinates.
import React, { useCallback } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const STR = {
  riderHere: { en: 'Rider is here', ur: 'رائیڈر یہاں ہے' },
  updated: { en: 'updated', ur: 'اپ ڈیٹ' },
  openMaps: { en: 'Open in Maps →', ur: 'نقشے میں کھولیں ←' },
};

export function RiderLiveLine({ latitude, longitude, updatedAt }: {
  latitude: number | null;
  longitude: number | null;
  updatedAt?: string | null;
}): React.JSX.Element | null {
  const { colors: c } = useTheme();
  const { t } = useLanguage();

  const openMaps = useCallback(() => {
    if (latitude == null || longitude == null) return;
    void Linking.openURL(`https://maps.google.com/?q=${latitude},${longitude}`);
  }, [latitude, longitude]);

  if (latitude == null || longitude == null) return null;
  let time: string | null = null;
  if (updatedAt) {
    const d = new Date(updatedAt);
    if (!Number.isNaN(d.getTime())) {
      time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontSize: 14, color: c.text }}>
        {t(STR.riderHere)}{time ? ` · ${t(STR.updated)} ${time}` : ''}
      </Text>
      <TouchableOpacity
        onPress={openMaps}
        style={{ marginTop: 6, minHeight: 44, justifyContent: 'center' }}
      >
        {/* v4: secondary action link — amber, not red (red is CTA/discount/danger only). */}
        <Text style={{ fontSize: 15, color: c.amberDark, fontFamily: 'BricolageGrotesque_700Bold' }}>
          {t(STR.openMaps)}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
