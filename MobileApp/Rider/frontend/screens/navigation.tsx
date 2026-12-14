// Rider Navigation — hidden route kept for deep links / the old tab path.
// The active-ride screen now lives on the Current tab (app/(rider)/
// current.tsx); this route renders the same screen so any existing link
// to /(rider)/navigation keeps working.
import React from 'react';
import RiderCurrentScreen from '@rider/screens/current';

export default function RiderNavigationScreen(): React.JSX.Element {
  return <RiderCurrentScreen />;
}
