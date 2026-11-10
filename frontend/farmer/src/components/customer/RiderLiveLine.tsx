// Live rider location line: "Rider is here · updated HH:MM" + "Open in Maps".
// Shared by the Rider tab and the track screen. The time part is omitted
// until the backend stamps live_updated_at (migration 09). No map view —
// the link opens the device's maps app with the rider's coordinates.
import React, { useCallback } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../../theme/colors';

function timeLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function RiderLiveLine({ latitude, longitude, updatedAt }: {
  latitude: number | null;
  longitude: number | null;
  updatedAt?: string | null;
}): React.JSX.Element | null {
  const openMaps = useCallback(() => {
    if (latitude == null || longitude == null) return;
    void Linking.openURL(`https://maps.google.com/?q=${latitude},${longitude}`);
  }, [latitude, longitude]);

  if (latitude == null || longitude == null) return null;
  const time = timeLabel(updatedAt);
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontSize: 14, color: colors.ink }}>
        Rider is here{time ? ` · updated ${time}` : ''}
      </Text>
      <TouchableOpacity
        onPress={openMaps}
        style={{ marginTop: 6, minHeight: 44, justifyContent: 'center' }}
      >
        <Text style={{ fontSize: 15, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' }}>
          Open in Maps →
        </Text>
      </TouchableOpacity>
    </View>
  );
}
