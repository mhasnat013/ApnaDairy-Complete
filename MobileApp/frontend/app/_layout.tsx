// Thin route re-export — real screen lives in frontend/shared/screens/_layout.tsx.
// Side-effect import: defines the rider background-location task at app
// startup so the OS can deliver GPS fixes on a headless relaunch while a
// delivery is active (see Rider/frontend/services/riderLocationService).
import '@rider/services/riderLocationService';

export { default } from '@shared/screens/_layout';
