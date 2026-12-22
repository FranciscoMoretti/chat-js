// Only registryDependencies add files. requiresPlugins checks the resulting
// selection, including already installed plugins, without choosing a source.
// Yield one level at a time so the CLI can fetch siblings concurrently while
// Create and inventory use their local catalogs synchronously.
export const dependencyBatches = function* dependencyBatches<Item>(
  roots: readonly Item[],
  dependencies: (item: Item) => readonly Item[]
) {
  const seen = new Set(roots);
  let batch = [...seen];
  while (batch.length) {
    yield batch;
    const next: Item[] = [];
    for (const item of batch) {
      for (const dependency of dependencies(item)) {
        if (!seen.has(dependency)) {
          seen.add(dependency);
          next.push(dependency);
        }
      }
    }
    batch = next;
  }
};
