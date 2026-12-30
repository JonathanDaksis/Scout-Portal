import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { toastError } from '../components/toast'

/**
 * Update the screen first, tell the server in the background.
 * `update` edits the cached list at once; if the request fails the list is put back and the error is shown.
 * After success the list is refreshed quietly so the screen matches the server.
 * Returns true when the server accepted the change.
 */
export async function optimistic<T>(
  qc: QueryClient, key: QueryKey, update: (list: T[]) => T[], request: () => Promise<unknown>, onDone?: () => void,
): Promise<boolean> {
  await qc.cancelQueries({ queryKey: key })
  const before = qc.getQueryData<T[]>(key)
  qc.setQueryData<T[]>(key, (old) => update(old ?? []))
  try {
    await request()
    qc.invalidateQueries({ queryKey: key })
    onDone?.()
    return true
  } catch (err) {
    qc.setQueryData(key, before)
    toastError(err)
    return false
  }
}
