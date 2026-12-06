"use client";

import { useEffect, useRef, useState } from "react";
import { isUiBase } from "../../../../packages/registry/ui-bases";
import { usePreviewDesignSystem } from "./design-system-context";
import { defaultFactoryPlugins, factoryPluginIds } from "../create-interfaces";
import type { FactoryOptions } from "../create-interfaces";
import type {
  FactoryPreviewOptions,
  FactoryPreviewRuntime,
  FactoryPreviewSession,
} from "./factory-preview-contract";

const assetRoot = "/create/factory/preview";

let loading: Promise<FactoryPreviewRuntime> | undefined;

const loadScript = async () => {
  const script = document.createElement("script");
  script.type = "module";
  script.src = `${assetRoot}/app.js`;
  const loaded = Promise.withResolvers<true>();
  script.addEventListener(
    "load",
    () => {
      loaded.resolve(true);
    },
    { once: true }
  );
  script.addEventListener(
    "error",
    () => {
      loaded.reject(new Error("The Factory preview could not load."));
    },
    { once: true }
  );
  document.head.append(script);
  await loaded.promise;
  const { chatjsFactoryPreview } = window;
  if (!chatjsFactoryPreview) {
    throw new Error("The Factory preview could not start.");
  }
  return chatjsFactoryPreview;
};
const loadInspector = async () => {
  loading ??= loadScript();
  const runtime = await loading;
  return runtime;
};

const notifyReady = () => {
  window.parent.postMessage(
    { type: "chatjs:create-preview-ready" },
    window.location.origin
  );
};

const previewOptions = (input: unknown): FactoryOptions => {
  if (input === null || typeof input !== "object") {
    return defaultFactoryPlugins;
  }
  return {
    ...defaultFactoryPlugins,
    ...Object.fromEntries(
      Object.entries(input).filter(
        ([key, value]) =>
          factoryPluginIds.some((id) => id === key) &&
          typeof value === "boolean"
      )
    ),
  };
};

export const FactoryPreview = () => {
  const [{ item, base, rtl, style, iconLibrary, menuColor }] =
    usePreviewDesignSystem();
  const [plugins, setPlugins] = useState<FactoryOptions>(defaultFactoryPlugins);
  const [failed, setFailed] = useState(false);
  const node = useRef<HTMLDivElement>(null);
  const session = useRef<FactoryPreviewSession | null>(null);
  const appearance = useRef<FactoryPreviewOptions | null>(null);

  useEffect(() => {
    const options: FactoryPreviewOptions = {
      scene: item,
      base: isUiBase(base) ? base : "base",
      direction: rtl ? "rtl" : "ltr",
      iconLibrary,
      plugins,
    };
    appearance.current = options;
    session.current?.update(options);
  }, [item, base, rtl, iconLibrary, plugins]);

  useEffect(() => {
    const receive = (
      event: MessageEvent<{ type?: string; factoryOptions?: unknown }>
    ) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== window.parent
      ) {
        return;
      }
      if (
        event.data?.type === "chatjs:create-request-preview-ready" &&
        session.current
      ) {
        notifyReady();
      }
      if (event.data?.type === "chatjs:create-installation") {
        setPlugins(previewOptions(event.data.factoryOptions));
      }
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.menuColor = menuColor;
    return () => {
      delete document.documentElement.dataset.menuColor;
    };
  }, [menuColor]);

  useEffect(() => {
    let canceled = false;
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${assetRoot}/layout.css`;
    const styled = Promise.withResolvers<true>();
    css.addEventListener(
      "load",
      () => {
        styled.resolve(true);
      },
      { once: true }
    );
    css.addEventListener(
      "error",
      () => {
        styled.reject(
          new Error("The Factory preview stylesheet could not load.")
        );
      },
      { once: true }
    );
    document.head.append(css);
    const mount = async () => {
      try {
        const [runtime] = await Promise.all([loadInspector(), styled.promise]);
        if (canceled || !node.current || !appearance.current) {
          return;
        }
        const mounted = await runtime.mount(node.current, appearance.current);
        if (canceled) {
          mounted.unmount();
          return;
        }
        session.current = mounted;
        mounted.update(appearance.current);
        notifyReady();
      } catch {
        if (!canceled) {
          setFailed(true);
          notifyReady();
        }
      }
    };
    void mount();
    return () => {
      canceled = true;
      const mounted = session.current;
      session.current = null;
      // This is a separate React root. Wait for the host commit to finish.
      queueMicrotask(() => {
        mounted?.unmount();
      });
      css.remove();
    };
  }, []);

  return (
    <div
      className="create-chat-preview"
      data-testid="factory-preview"
      data-base={base}
      data-style={style}
    >
      <div ref={node} />
      {failed && (
        <p role="alert">
          The Factory preview could not load. Reload to try again.
        </p>
      )}
    </div>
  );
};
