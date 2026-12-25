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

// Keep one shortest explanation per root, even through diamonds and cycles.
// Source addresses, never plugin identities, determine reachability.
export const installationReasons = (
  roots: readonly string[],
  edges: ReadonlyMap<string, readonly string[]>
) => {
  const paths = new Map<string, string[][]>();
  for (const root of new Set(roots)) {
    const queue = [[root]];
    const seen = new Set([root]);
    for (const path of queue) {
      const source = path.at(-1) ?? root;
      const reasons = paths.get(source) ?? [];
      reasons.push(path);
      paths.set(source, reasons);
      for (const child of edges.get(source) ?? []) {
        if (!seen.has(child)) {
          seen.add(child);
          queue.push([...path, child]);
        }
      }
    }
  }
  return paths;
};
