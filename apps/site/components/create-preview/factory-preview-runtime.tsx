import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";
import { IconLibraryContext } from "./icons";
import {
  createFactoryFixtureTransport,
  factoryFixtureScenes,
} from "./factory-fixture-transport";
import type { FactoryPreviewOptions } from "./factory-preview-contract";
import { PreviewUiLibraryContext } from "./preview-ui-library";

const fixtureOrigin = "https://factory-preview.invalid";

const boardPathParam = "board-path";
const fixtureHref = (path: string | null) => {
  const url = new URL(location.href);
  if (path === null) {
    url.searchParams.delete(boardPathParam);
  } else {
    url.searchParams.set(boardPathParam, path);
  }
  url.hash = "";
  return url.pathname + url.search;
};

const previewPath = () => {
  try {
    const location = new URL(window.location.href);
    const path =
      location.searchParams.get(boardPathParam) ??
      decodeURIComponent(location.hash.slice(1));
    const url = URL.parse(path, fixtureOrigin);
    if (path.startsWith("/") && url?.origin === fixtureOrigin) {
      return url;
    }
  } catch {
    // An invalid link opens the selected preview scene.
  }
  return null;
};

const createFixtureEnvironment = () => {
  const scenario = new URL(location.href).searchParams.get("board-fixture");
  const fixture = createFactoryFixtureTransport({
    readOnly: scenario === "read-only",
    rejectReplies: scenario === "reply-error",
  });
  const saved = new Map<string, string>();
  if (scenario === "oversize-panes") {
    saved.set("board.sidebar-width", "400");
    saved.set("board.pane-width", "1200");
  }
  let defaultPath = "/";
  let active = previewPath() ?? new URL(defaultPath, fixtureOrigin);
  const listeners = new Set<() => void>();
  const select = (url: URL) => {
    if (url.href === active.href) {
      return;
    }
    active = url;
    for (const notify of listeners) {
      notify();
    }
  };
  const onHistory = () => {
    select(previewPath() ?? new URL(defaultPath, fixtureOrigin));
  };
  return {
    account: fixture.account,
    fetch: fixture.request,
    now: fixture.now,
    storage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
      },
      removeItem: (key: string) => {
        saved.delete(key);
      },
    },
    location: () => active,
    navigate: (path: string, replace = false) => {
      const url = new URL(path, active.origin);
      if (url.href !== active.href) {
        if (replace) {
          history.replaceState(history.state, "", fixtureHref(path));
        } else {
          history.pushState(history.state, "", fixtureHref(path));
        }
        select(url);
      }
    },
    selectScene: (path: string, initial: boolean) => {
      defaultPath = path;
      if (initial) {
        onHistory();
      } else {
        history.replaceState(history.state, "", fixtureHref(null));
        select(new URL(path, fixtureOrigin));
      }
    },
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      window.addEventListener("popstate", onHistory);
      return () => {
        listeners.delete(notify);
        if (listeners.size === 0) {
          window.removeEventListener("popstate", onHistory);
        }
      };
    },
    href: fixtureHref,
  };
};

export const registerFactoryPreview = ({
  configureInspectorEnvironment,
  updateInspectorPlugins,
  load,
}: {
  readonly configureInspectorEnvironment: (
    environment: ReturnType<typeof createFixtureEnvironment>
  ) => void;
  readonly updateInspectorPlugins: (
    plugins: FactoryPreviewOptions["plugins"]
  ) => void;
  readonly load: () => Promise<{
    Inspector: ComponentType<{ appTitle: string; direction: "ltr" | "rtl" }>;
  }>;
}) => {
  const environment = createFixtureEnvironment();
  configureInspectorEnvironment(environment);
  // Load after the environment is supplied. The same module mounts the
  // standalone app against authenticated Board HTTP when there is no fixture.
  let loaded: ReturnType<typeof load> | undefined;
  window.chatjsFactoryPreview = {
    async mount(container, options) {
      const { Inspector } = await (loaded ??= load()).catch(
        (error: unknown) => {
          loaded = undefined;
          throw error;
        }
      );
      const root = createRoot(container);
      let scene: string | undefined;
      const update = (next: FactoryPreviewOptions) => {
        updateInspectorPlugins(next.plugins);
        if (scene !== next.scene) {
          const initial = scene === undefined;
          ({ scene } = next);
          environment.selectScene(factoryFixtureScenes[scene] ?? "/", initial);
        }
        root.render(
          <IconLibraryContext value={next.iconLibrary}>
            <PreviewUiLibraryContext value={next.base}>
              <Inspector appTitle="My Factory" direction={next.direction} />
            </PreviewUiLibraryContext>
          </IconLibraryContext>
        );
      };
      update(options);
      return {
        update,
        unmount: () => {
          root.unmount();
        },
      };
    },
  };
};
