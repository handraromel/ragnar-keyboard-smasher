/**
 * Memoizes an async function: concurrent callers share one in-flight promise, and a success is
 * cached. A rejection is NOT cached, so the next call retries (§6.8, §13.1).
 */
export function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (pending === null) {
      const attempt = fn().catch((err: unknown) => {
        pending = null;
        throw err;
      });
      pending = attempt;
    }
    return pending;
  };
}
