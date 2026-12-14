// Leaflet ships no bundled types and @types/leaflet is not installed.
// LiveMap.tsx is the only importer (dynamic, web-only) and confines its
// `any` usage to that file, so an untyped module declaration is enough.
declare module 'leaflet';
