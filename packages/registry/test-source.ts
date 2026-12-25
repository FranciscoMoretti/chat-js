// Only for source distribution. Never filter an existing project or publisher payload.
const testDirectory =
  /^(?:tests?|__tests__|__mocks__|__fixtures__|fixtures|e2e|visual-fixtures)$/u;
const testFile =
  /\.(?:test|spec|e2e|fixture|visual|stories)\.(?:[cm]?[jt]sx?|json|css)$/u;
const runner = /^(?:playwright|vitest)(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/u;

export const isTestSource = (name: string): boolean =>
  testDirectory.test(name) ||
  testFile.test(name) ||
  runner.test(name) ||
  name.endsWith("-visual-fixture.tsx");
