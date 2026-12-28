/** Returns a function that runs one task after the other, in the order of the calls. */
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return function run<T>(task: () => Promise<T>): Promise<T> {
    const result = last.then(task);
    // A failed task must not stop those behind it.
    last = result.catch(() => undefined);
    return result;
  };
}
