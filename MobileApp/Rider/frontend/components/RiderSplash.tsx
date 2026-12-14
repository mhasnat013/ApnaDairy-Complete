// RiderSplash — v1.1.9 complete remake: delegates to the shared
// SplashScreen (clean cream reference design, same as welcome /
// customer / farmer). No silk, zigzag or gloss.
import React from 'react';
import { ImageSourcePropType } from 'react-native';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { SplashScreen, type SplashArtKey } from '@shared/components/SplashScreen';

const ART: SplashArtKey[] = ['rider-welcome', 'rider-verify', 'rider-earn', 'rider-chat'];

export interface RiderSplashProps {
  image: ImageSourcePropType;
  imageLabel: string;
  headline: string;
  body: string;
  buttonLabel: string;
  onButton: () => void;
  dotIndex?: number;
  dotTotal?: number;
  skipLabel?: string;
  onSkip?: () => void;
  pillLabel?: string;
  cardTitle?: string;
  cardRows?: string[];
  cardIcon?: string;
}

export function RiderSplash(p: RiderSplashProps): React.JSX.Element {
  const { t } = useLanguage();
  const rows = p.cardRows && p.cardRows.length > 0
    ? p.cardRows
    : p.pillLabel
      ? [p.pillLabel]
      : undefined;
  return (
    <SplashScreen
      art={ART[Math.abs(p.dotIndex ?? 0) % ART.length]}
      artLabel={p.imageLabel}
      eyebrow={t({ en: 'Rider', ur: 'رائیڈر' })}
      roleIcon="bicycle"
      infoTitle={p.cardTitle}
      infoRows={rows}
      headline={p.headline}
      body={p.body}
      buttonLabel={p.buttonLabel}
      onButton={p.onButton}
      dotIndex={p.dotIndex}
      dotTotal={p.dotTotal}
      skipLabel={p.skipLabel}
      onSkip={p.onSkip}
    />
  );
}
