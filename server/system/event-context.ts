/** The current H3 event context, or undefined outside a request (e.g. migration
 *  scripts, tests). */
export const eventContextOrUndefined = <T = Record<string, unknown>>(): T | undefined => {
  try {
    return useEvent().context as T
  } catch {
    return undefined
  }
}
