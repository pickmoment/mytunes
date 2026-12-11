// The timeout settles the caller even if a browser API never settles. Callers
// that own a worker/decoder must also stop it and guard late continuations.
export async function withTimeout<T>(operation: () => Promise<T>, milliseconds: number, error: Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(error), milliseconds); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
