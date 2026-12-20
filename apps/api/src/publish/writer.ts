/** A backup must capture the same edition in SQLite and on disk. Always acquire this
 * queue before the chart and theme holds, since publishing reads both stores.
 */
export function publicationWriter() {
  let tail = Promise.resolve();
  return {
    hold<T>(work: () => Promise<T>): Promise<T> {
      const task = tail.then(work);
      // Keep the queue usable after a refusal. The caller receives the original rejection.
      tail = task.then(
        () => {},
        () => {},
      );
      return task;
    },
  };
}
