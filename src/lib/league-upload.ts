const waits = [1000, 2000, 4000];

/** XHR exposes 0 for a network failure; fetch rejects with TypeError. An HTTP refusal wins over either. */
export function transientUploadError(error: unknown) {
  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    return error.status === 0 || (error.status >= 500 && error.status < 600);
  }
  return error instanceof TypeError && !("data" in error);
}

function pause(ms: number, signal: AbortSignal) {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const cancel = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, ms);
  signal.addEventListener("abort", cancel, { once: true });
  return promise;
}

/** Retry only the interrupted step, never Kumpulkan or a PUT that already succeeded. */
export async function uploadStep<T>(send: () => Promise<T>, signal: AbortSignal, waiting: (attempt: number) => void) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try { return await send(); }
    catch (error) {
      signal.throwIfAborted();
      if (!transientUploadError(error) || attempt >= waits.length) throw error;
      waiting(attempt + 1);
      // Spread retries across teams when storage comes back online.
      await pause(Math.round(waits[attempt] * (0.75 + Math.random() * 0.5)), signal);
      waiting(0);
    }
  }
}
