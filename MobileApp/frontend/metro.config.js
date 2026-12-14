// Metro config for the ApnaDairy unified Expo app (Customer + Farmer + Rider).
// withNativeWind wires the Tailwind pipeline (input: ./global.css).
//
// Restructure (2026-12-14): the real role code lives OUTSIDE this Expo root,
// in ../Customer/frontend, ../Farmer/frontend and ../Rider/frontend, reached
// through the @customer/@farmer/@rider/@shared/@ aliases (see tsconfig.json
// "paths" — Expo's Metro config honours them). Two extra settings make that
// work:
//   watchFolders     — Metro must watch/crawl the role folders.
//   nodeModulesPaths — files in the role folders resolve packages from this
//                      project's node_modules (they have none of their own).
//
// tsconfig.json also has a "*" paths fallback (node_modules/@types first,
// then node_modules) so `tsc` can find package types from role-folder files,
// whose node_modules walk-up never reaches this project. Metro honours
// tsconfig paths too, which would resolve the runtime `react` import to
// @types/react — so the resolveRequest below pins `react`/`react/*` (the
// only runtime package shadowed by an @types package) to the real package
// and delegates everything else to the default resolver unchanged.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

config.watchFolders = [
  path.resolve(__dirname, '../Customer/frontend'),
  path.resolve(__dirname, '../Farmer/frontend'),
  path.resolve(__dirname, '../Rider/frontend'),
];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

const wrapped = withNativeWind(config, { input: './global.css' });

wrapped.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'react' || moduleName.startsWith('react/')) {
    return context.resolveRequest(
      context,
      path.join(__dirname, 'node_modules', moduleName),
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = wrapped;
