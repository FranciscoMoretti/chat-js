"use client"

import * as React from "react"

import { CMD_K_FORWARD_TYPE } from "@/vendor/shadcn-create/components/action-menu"
import type { Scene, PreviewDefinition } from "@/components/create-project"
import { usePreviewControls } from "@/components/create-preview/preview-controls"
import { PreviewSync } from "@/components/create-preview/preview-sync"
import { PreviewRecovery } from "@/components/create-preview/preview-recovery"
import {
  REDO_FORWARD_TYPE,
  UNDO_FORWARD_TYPE,
} from "@/vendor/shadcn-create/components/history-buttons"
import { DARK_MODE_FORWARD_TYPE } from "@/vendor/shadcn-create/components/mode-switcher"
import { usePreviewOverrideValue } from "@/vendor/shadcn-create/components/preview-override"
import { RANDOMIZE_FORWARD_TYPE } from "@/vendor/shadcn-create/components/random-button"
import { sendToIframe } from "@/vendor/shadcn-create/hooks/use-iframe-sync"
import { OPEN_PRESET_FORWARD_TYPE } from "@/vendor/shadcn-create/hooks/use-open-preset"
import { RESET_FORWARD_TYPE } from "@/vendor/shadcn-create/hooks/use-reset"
import {
  serializeDesignSystemSearchParams,
  useDesignSystemSearchParams,
} from "@/vendor/shadcn-create/lib/search-params"

// Hoisted — avoids recreating on every message event. (js-hoist-regexp)
const MAC_REGEX = /Mac|iPhone|iPad|iPod/

function isSameParams(
  a: ReturnType<typeof useDesignSystemSearchParams>[0] | null,
  b: ReturnType<typeof useDesignSystemSearchParams>[0]
) {
  if (!a) {
    return false
  }

  return Object.keys(b).every(
    (key) => a[key as keyof typeof b] === b[key as keyof typeof b]
  )
}

export function Preview({ scenes, enabled, item, guest }: {
  readonly scenes: PreviewDefinition["scenes"]
  readonly enabled: readonly Scene[]
  readonly item: string
  readonly guest: boolean
}) {
  const [params, setParams] = useDesignSystemSearchParams()
  const override = usePreviewOverrideValue()
  const { iframeRef } = usePreviewControls()
  const lastSentParamsRef = React.useRef<typeof params | null>(null)
  const lastScene = React.useRef(scenes[0].name)

  React.useEffect(() => {
    const selected = scenes.find((scene) => scene.name === params.item)
    if (!selected) return
    if (!selected.plugin) {
      lastScene.current = selected.name
    } else if (!enabled.includes(selected)) {
      const fallback = enabled.find((scene) => scene.name === lastScene.current)
      void setParams({ item: fallback?.name ?? scenes[0].name }, { history: "replace" })
    }
  }, [enabled, params.item, scenes, setParams])

  // Hover previews overlay the committed params without touching the URL —
  // clearing the override re-sends the committed params, reverting the preview.
  const mergedParams = React.useMemo(
    () => ({ ...params, ...override, item }),
    [params, override, item]
  )

  const mergedParamsRef = React.useRef(mergedParams)
  React.useEffect(() => {
    mergedParamsRef.current = mergedParams
  }, [mergedParams])

  React.useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) {
      return
    }

    const sendParams = () => {
      sendToIframe(iframe, "design-system-params", mergedParams)
      lastSentParamsRef.current = mergedParams
    }

    // Skip content-identical re-sends (e.g. an override matching the committed
    // params) — each message triggers a full param sync in the iframe.
    if (
      iframe.contentWindow &&
      !isSameParams(lastSentParamsRef.current, mergedParams)
    ) {
      sendParams()
    }

    iframe.addEventListener("load", sendParams)
    return () => {
      iframe.removeEventListener("load", sendParams)
    }
  }, [iframeRef, mergedParams])

  React.useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const iframeWindow = iframeRef.current?.contentWindow
      if (
        !iframeWindow ||
        event.origin !== window.location.origin ||
        event.source !== iframeWindow ||
        !event.data ||
        typeof event.data !== "object"
      ) {
        return
      }

      const type = event.data.type
      if (type === "chatjs:create-preview-ready") {
        // A document load can precede React hydration. Replay the latest host
        // state once the preview has installed its message listeners.
        sendToIframe(iframeRef.current, "design-system-params", mergedParamsRef.current)
        lastSentParamsRef.current = mergedParamsRef.current
      } else if (type === "chatjs:create-select-scene") {
        const item = event.data.item
        if (enabled.some((scene) => scene.name === item)) {
          void setParams({ item })
        }
      } else if (type === CMD_K_FORWARD_TYPE) {
        const isMac = MAC_REGEX.test(navigator.userAgent)
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: event.data.key || "k",
            metaKey: isMac,
            ctrlKey: !isMac,
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === RANDOMIZE_FORWARD_TYPE) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: event.data.key || "r",
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === OPEN_PRESET_FORWARD_TYPE) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: event.data.key || "o",
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === UNDO_FORWARD_TYPE) {
        const isMac = MAC_REGEX.test(navigator.userAgent)
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "z",
            metaKey: isMac,
            ctrlKey: !isMac,
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === REDO_FORWARD_TYPE) {
        const isMac = MAC_REGEX.test(navigator.userAgent)
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "z",
            shiftKey: true,
            metaKey: isMac,
            ctrlKey: !isMac,
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === RESET_FORWARD_TYPE) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "R",
            shiftKey: true,
            bubbles: true,
            cancelable: true,
          })
        )
      } else if (type === DARK_MODE_FORWARD_TYPE) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: event.data.key || "d",
            bubbles: true,
            cancelable: true,
          })
        )
      }
    }

    window.addEventListener("message", handleMessage)
    return () => {
      window.removeEventListener("message", handleMessage)
    }
  }, [enabled, iframeRef, setParams])

  const iframeSrc = React.useMemo(() => {
    // The iframe src needs to include the serialized design system params
    // for the initial load, but not be reactive to them as it would cause
    // full-iframe reloads on every param change (flashes & loss of state).
    // Further updates of the search params will be sent to the iframe
    // via a postMessage channel, for it to sync its own history onto the host's.
    return serializeDesignSystemSearchParams(
      `/create/preview`,
      { ...params, item }
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-center overflow-hidden rounded-2xl ring ring-foreground/10 md:ring-muted dark:ring-foreground/10">
      <div data-testid="preview-viewport" className="relative z-0 mx-auto min-h-0 w-full flex-1 overflow-auto overscroll-contain bg-muted dark:bg-muted/30">
        <iframe
          ref={iframeRef}
          src={iframeSrc}
          className={`relative z-10 mx-auto block h-full min-h-[40rem] bg-background transition-[width] md:min-h-0 ${params.size === 100 ? "min-w-[64rem] md:min-w-0" : "max-w-full"}`}
          style={{ width: params.size <= 100 ? "100%" : `${params.size}px` }}
          title="Preview"
        />
        <PreviewRecovery iframeRef={iframeRef} />
      </div>
      <PreviewSync iframeRef={iframeRef} guest={guest} />
    </div>
  )
}
