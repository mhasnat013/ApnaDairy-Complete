import { useCallback, useEffect, useState } from 'react'

// runs an async loader, exposes { data, error, loading, reload }
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: '', loading: true })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps)

  // reload(true) refreshes quietly (no loading state), for timed refreshes
  const reload = useCallback(async (quiet) => {
    if (quiet !== true) setState((s) => ({ ...s, loading: true }))
    try {
      setState({ data: await run(), error: '', loading: false })
    } catch (e) {
      if (quiet === true) setState((s) => ({ ...s, error: e.message }))
      else setState({ data: null, error: e.message, loading: false })
    }
  }, [run])

  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}
