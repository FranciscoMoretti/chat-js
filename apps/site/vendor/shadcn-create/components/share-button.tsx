"use client"

import * as React from "react"
import type { createSections } from "../../../../../packages/registry/create-catalog"
import { Share03Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { encodeInstallationQuery } from "@/components/create-model"
import { useInstallation } from "@/components/create-preview/installation-provider"
import { copyToClipboardWithMeta } from "@/components/create-preview/copy-clipboard"
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button"
import { usePresetCode } from "@/vendor/shadcn-create/hooks/use-design-system"
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params"

export function ShareButton({ tab }: { readonly tab: "app" | (typeof createSections)[number]["value"] }) {
  const [params] = useDesignSystemSearchParams()
  const presetCode = usePresetCode()
  const { shareSelection, ui } = useInstallation()
  const [hasCopied, setHasCopied] = React.useState(false)

  const getShareUrl = () => {
    const url = new URL(window.location.href)
    const appearance = ["preset", "base", "item", "rtl", "pointer", "size"]
    for (const key of [...url.searchParams.keys()]) if (!appearance.includes(key)) url.searchParams.delete(key)
    url.searchParams.set("tab", tab)
    url.searchParams.set("preset", presetCode)
    url.searchParams.set("base", params.base)
    if (ui === "board") url.searchParams.set("ui", ui)
    if (shareSelection) url.searchParams.set("app", encodeInstallationQuery(shareSelection).app)
    return url.toString()
  }

  React.useEffect(() => {
    if (hasCopied) {
      const timer = setTimeout(() => setHasCopied(false), 2000)
      return () => clearTimeout(timer)
    }
  }, [hasCopied])

  const handleCopy = React.useCallback(async () => {
    const shareUrl = getShareUrl()
    const copied = await copyToClipboardWithMeta(shareUrl, {
      name: "copy_create_share_url",
      properties: {
        url: shareUrl,
      },
    })
    setHasCopied(copied)
  }, [params, presetCode, shareSelection, ui, tab])

  return (
    <Button variant="outline" className="hidden sm:flex" disabled={!shareSelection} onClick={handleCopy}>
      {hasCopied ? (
        <HugeiconsIcon
          icon={Tick02Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
      ) : (
        <HugeiconsIcon
          icon={Share03Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
      )}
      Share
    </Button>
  )
}
