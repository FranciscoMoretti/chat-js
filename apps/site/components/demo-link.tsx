"use client";

import { boardMark, chatMark } from "@chatjs/brand/identity";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { siteLinks } from "@/lib/site-config";

const demos = [
  {
    name: "Chat",
    path: chatMark.path,
    description: "Personal AI assistant",
    href: siteLinks.demo,
  },
  {
    name: "Board",
    path: boardMark.path,
    description: "Collaborative workspace",
    href: siteLinks.boardDemo,
  },
];

const DemoMenu = () => {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        root.current?.contains(event.target) === false
      ) {
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    if (open) {
      document.addEventListener("keydown", escape);
      document.addEventListener("pointerdown", dismiss);
      document.addEventListener("focusin", dismiss);
    }
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);
  return (
    <div className="demo-nav" ref={root}>
      <button
        ref={trigger}
        className="demo-link"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
        }}
      >
        Demos <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div hidden={!open} id={id} className="demo-options">
        {demos.map(({ name, path, description, href }) => (
          <a
            href={href}
            key={name}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              setOpen(false);
            }}
          >
            <BrandMark className="demo-app-icon" path={path} />
            <span>
              {name}
              <ArrowUpRight aria-hidden="true" size={14} />
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
            <small>{description}</small>
          </a>
        ))}
      </div>
    </div>
  );
};

// Keep the existing Chat link until the public Board deployment is ready.
const showBoardDemo =
  process.env.NEXT_PUBLIC_BOARD_DEMO_LIVE === "1" ||
  (process.env.NEXT_PUBLIC_BOARD_DEMO_LIVE !== "0" &&
    (process.env.NODE_ENV === "development" ||
      process.env.NEXT_PUBLIC_VERCEL_ENV === "preview"));

export const DemoLink = () =>
  showBoardDemo ? (
    <DemoMenu />
  ) : (
    <a
      aria-label="Live demo (opens in a new tab)"
      className="demo-link"
      href={siteLinks.demo}
      rel="noopener noreferrer"
      target="_blank"
    >
      Live demo <ArrowUpRight aria-hidden="true" size={12} />
    </a>
  );
