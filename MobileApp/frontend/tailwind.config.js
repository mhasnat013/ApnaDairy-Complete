// Tailwind CSS v3 config for NativeWind v4.
// The nativewind/preset is REQUIRED — the Metro plugin throws without it.
// Content covers the Expo root (app/ route re-exports + shared/) AND the
// three role folders outside it, where the real screens/components live.
 /** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './shared/**/*.{js,jsx,ts,tsx}',
    '../Customer/frontend/**/*.{js,jsx,ts,tsx}',
    '../Farmer/frontend/**/*.{js,jsx,ts,tsx}',
    '../Rider/frontend/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {},
  },
  plugins: [],
};
