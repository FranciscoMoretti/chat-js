export const feedbackScope = (paths: readonly string[], forceFull: boolean) => {
  const changed = (dir: string) =>
    paths.some((file) => file.startsWith(`${dir}/`));
  // Only narrow changes that the module graphs can trace. Non-source files
  // include SQL, schema snapshots and runtime assets. A removed import edge
  // or a Git-quoted name can also be invisible to a changed-test query.
  const broad =
    paths.length === 0 ||
    forceFull ||
    paths.some(
      (file) =>
        !/^apps\/(?:board|chat|site)\/.*\.[cm]?[jt]sx?$/u.test(file) ||
        /(?:^|\/)(?:migrations|generated|__generated__|fixtures)\/|(?:config|generated|schema|\.d|validate-env)\./u.test(
          file
        ) ||
        JSON.stringify(file) !== `"${file}"` ||
        Buffer.byteLength(file) !== file.length ||
        file.includes("\u007F")
    );

  // The Site preview consumes source from both Board and Chat.
  return {
    broad,
    chat: broad || changed("apps/chat"),
    projects: ["apps/board", "apps/chat", "apps/site"].filter(
      (dir) => broad || dir === "apps/site" || changed(dir)
    ),
  };
};
