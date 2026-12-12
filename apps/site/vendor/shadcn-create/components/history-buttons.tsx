"use client"

import Script from "next/script"
import { Redo02Icon, Undo02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/create-preview/ui/base/tooltip"
import { useShortcuts } from "@/vendor/shadcn-create/hooks/use-shortcuts"
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button"
import { useHistory } from "@/vendor/shadcn-create/hooks/use-history"

export const UNDO_FORWARD_TYPE = "undo-forward"
export const REDO_FORWARD_TYPE = "redo-forward"

export function HistoryButtons() {
  const { canGoBack, canGoForward, goBack, goForward } = useHistory()

  const shortcuts = useShortcuts()
  const actions = [
    {
      label: "Undo",
      icon: Undo02Icon,
      enabled: canGoBack,
      run: goBack,
      shortcut: shortcuts.undo,
    },
    {
      label: "Redo",
      icon: Redo02Icon,
      enabled: canGoForward,
      run: goForward,
      shortcut: shortcuts.redo,
    },
  ]

  return (
    <TooltipProvider delay={350}>
      <div className="flex items-center gap-1">
        {actions.map(({ label, icon, enabled, run, shortcut }) => (
          <Tooltip key={label}>
            <TooltipTrigger render={<span className="inline-flex" />}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={label}
                disabled={!enabled}
                onClick={run}
              >
                <HugeiconsIcon icon={icon} />
              </Button>
            </TooltipTrigger>
            <TooltipContent
              role="tooltip"
              side="bottom"
              className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs shadow-sm"
            >
              {label}
              <kbd className="font-sans text-xs opacity-75">{shortcut}</kbd>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

export function HistoryScript() {
  return (
    <Script
      id="history-listener"
      strategy="beforeInteractive"
      dangerouslySetInnerHTML={{
        __html: `
            (function() {
              document.addEventListener('keydown', function(e) {
                if (!e.metaKey && !e.ctrlKey) return;
                if (
                  (e.target instanceof HTMLElement && e.target.isContentEditable) ||
                  e.target instanceof HTMLInputElement ||
                  e.target instanceof HTMLTextAreaElement ||
                  e.target instanceof HTMLSelectElement
                ) {
                  return;
                }
                var key = e.key.toLowerCase();
                if ((key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey)) {
                  e.preventDefault();
                  if (window.parent && window.parent !== window) {
                    window.parent.postMessage({ type: '${REDO_FORWARD_TYPE}' }, window.location.origin);
                  }
                } else if (key === 'z') {
                  e.preventDefault();
                  if (window.parent && window.parent !== window) {
                    window.parent.postMessage({ type: '${UNDO_FORWARD_TYPE}' }, window.location.origin);
                  }
                }
              });
            })();
          `,
      }}
    />
  )
}
