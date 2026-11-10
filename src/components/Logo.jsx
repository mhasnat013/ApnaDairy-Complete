// ApnaDairy brand lockup (cow + barn + milk splash, theme colors).
// Dark lockup on dark backgrounds (sidebar), light lockup on light
// backgrounds (landing header, auth pages).
export default function Logo({ light = false }) {
  return (
    <img
      src={light ? '/logo-dark.png' : '/logo-light.png'}
      alt="ApnaDairy"
      className="h-auto w-40"
    />
  )
}
