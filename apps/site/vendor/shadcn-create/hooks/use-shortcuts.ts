import { useMounted } from "./use-mounted"

const apple = { navigate: "⌘P", undo: "⌘Z", redo: "⇧⌘Z" }
const other = { navigate: "Ctrl+P", undo: "Ctrl+Z", redo: "Ctrl+Shift+Z" }

export function useShortcuts() {
  const mounted = useMounted()
  return mounted &&
    /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
    ? apple
    : other
}
