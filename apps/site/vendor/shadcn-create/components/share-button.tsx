"use client"

import * as React from "react"
import type { createSections } from "../../../../../packages/registry/create-catalog"
import { Share03Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { defaultFactoryBoardBackend, defaultFactoryGateway, defaultFactoryHosting } from "@/components/create-interfaces"
import { encodeInstallationQuery, startingInstallation, agentOnlySelection } from "@/components/create-model"
import { useInstallation } from "@/components/create-preview/installation-provider"
import { boardItemsFor } from "@/components/create-board-agent"
import { copyToClipboardWithMeta } from "@/components/create-preview/copy-clipboard"
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button"
import { usePresetCode } from "@/vendor/shadcn-create/hooks/use-design-system"
import { useDesignSystemSearchParams } from "@/vendor/shadcn-create/lib/search-params"
import { defaultAuthProviders } from "../../../../../packages/registry/installation"

export function ShareButton({ tab }: { readonly tab: "app" | "channels" | (typeof createSections)[number]["value"] }) {
  const [params] = useDesignSystemSearchParams()
  const presetCode = usePresetCode()
  const { installation, ui, channels, boardAgent, factoryGateway, boardBackend, boardHosting, boardAuth, boardSearch, factoryStorage } = useInstallation()
  const [hasCopied, setHasCopied] = React.useState(false)

  const getShareUrl = () => {
    const url = new URL(window.location.href)
    // Only share setup fields for the selected interface.
    const appearance = ["preset", "base", "item", "rtl", "pointer", "size"]
    const allowed = ui === "board" ? appearance : [...appearance, "storage-config", "app", "installation"]
    for (const key of [...url.searchParams.keys()]) if (!allowed.includes(key)) url.searchParams.delete(key)
    if (channels.length) url.searchParams.set("channels", channels.join(","))
    if (ui === "none") {
      const agentUrl = new URL(url.pathname, url.origin)
      agentUrl.searchParams.set("ui", "none")
      if (tab !== "app") agentUrl.searchParams.set("tab", tab)
      if (channels.length) agentUrl.searchParams.set("channels", channels.join(","))
      if (installation?.agent || installation?.eve?.length || installation?.registrySources?.length || installation?.eveRegistries) agentUrl.searchParams.set("app", encodeInstallationQuery(agentOnlySelection(installation, [...channels])).app)
      return agentUrl.toString()
    }
    url.searchParams.set("tab", tab)
    url.searchParams.set("preset", presetCode)
    url.searchParams.set("base", params.base)
    if (ui === "board") {
      const boardItems = boardItemsFor(boardAgent.capabilities)
      if (boardItems.length) url.searchParams.set("boardItems", boardItems.join(","))
      url.searchParams.set("ui", ui)
      if (factoryGateway.id !== defaultFactoryGateway) url.searchParams.set("boardGateway", factoryGateway.id)
      if (boardHosting !== defaultFactoryHosting) url.searchParams.set("boardHosting", boardHosting)
      if (boardBackend !== defaultFactoryBoardBackend) url.searchParams.set("boardBackend", boardBackend)
      if (boardBackend === "postgres" || installation?.agent || installation?.eve?.length) {
        const { app } = encodeInstallationQuery({
          ...startingInstallation,
          agent: installation?.agent,
          eve: installation?.eve,
          eveRegistries: installation?.eveRegistries,
          registrySources: installation?.registrySources,
          storage: boardBackend === "postgres" ? factoryStorage.selection : undefined,
        })
        url.searchParams.set("app", app)
      }
      if (!boardSearch) url.searchParams.set("boardSearch", "false")
      if (boardAuth.join(",") !== defaultAuthProviders.join(",")) url.searchParams.set("boardAuth", boardAuth.join(","))
      return url.toString()
    }
    if (installation) {
      for (const [key, value] of Object.entries(encodeInstallationQuery({ ...installation, channels: channels.length ? [...channels] : undefined }))) {
        if (value === null) url.searchParams.delete(key)
        else url.searchParams.set(key, value)
      }
    }
    if (!installation) url.searchParams.delete("app")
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
  }, [params, presetCode, installation, ui, channels, boardAgent, factoryGateway.id, boardBackend, boardHosting, boardAuth, boardSearch, factoryStorage.selection, tab])

  return (
    <Button variant="outline" className="hidden sm:flex" disabled={!installation && ui !== "board"} onClick={handleCopy}>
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
