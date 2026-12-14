// Reusable profile-photo picker, shared by the customer and farmer headers.
// Project-agnostic: it only picks + compresses and returns the compressed
// local URI via onPicked. The CALLER does the upload + save (different
// bucket / profile table per role). Compression reuses the existing
// src/utils/imageCompression.ts (max 500 KB) — never re-implemented here.
// Permission denial and picker cancel resolve to nothing: no crash, no popup.
import React, { useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { pickImage } from '@shared/utils/imagePicker';
import { compressImage } from '@shared/utils/imageCompression';

interface Props {
  photoUri: string | null;
  onPicked: (compressedLocalUri: string) => void;
  size?: number;
}

export function ProfilePhotoPicker({ photoUri, onPicked, size = 72 }: Props) {
  const { colors: c } = useTheme();
  const [busy, setBusy] = useState(false);
  const styles = makeStyles(c, size);

  const pick = async () => {
    if (busy) return;
    const file = await pickImage(); // null on denial / cancel / unavailable
    if (!file) return;
    setBusy(true);
    try {
      onPicked(await compressImage(file.uri));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable style={styles.circle} onPress={pick} accessibilityLabel="Change profile photo">
      {photoUri ? (
        <AppImage source={{ uri: photoUri }} style={styles.image} />
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.plus}>+</Text>
        </View>
      )}
      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator size="small" color={c.white} />
        </View>
      ) : (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>✎</Text>
        </View>
      )}
    </Pressable>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors'], size: number) {
  return StyleSheet.create({
    circle: { width: size, height: size, borderRadius: size / 2, overflow: 'visible' },
    image: { width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceAlt },
    placeholder: {
      width: size, height: size, borderRadius: size / 2, backgroundColor: c.primary,
      alignItems: 'center', justifyContent: 'center',
    },
    // Text on filled brand colour follows the AppButton convention:
    // surface on primary, primaryDeep on accent.
    plus: { color: c.white, fontSize: size * 0.45, fontWeight: '700' },
    busy: {
      position: 'absolute', top: 0, left: 0, width: size, height: size, borderRadius: size / 2,
      backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center',
    },
    badge: {
      position: 'absolute', right: 0, bottom: 0, width: 24, height: 24, borderRadius: 12,
      backgroundColor: c.crimson, alignItems: 'center', justifyContent: 'center',
      borderWidth: 2, borderColor: c.surface,
    },
    // THEME 2026-12-04: badge fill is the crimson token, now amber — dark label.
    badgeText: { color: c.primaryDeep, fontSize: 12, fontWeight: '700' },
  });
}
