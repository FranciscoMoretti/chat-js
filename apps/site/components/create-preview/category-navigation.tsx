import { applications } from "../../../../packages/registry/applications";
import { supportsCreateSection } from "../../../../packages/registry/create-catalog";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, Network } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { useInstallation } from "./installation-provider";
import { Channels } from "./channels";
import {
  useWorkspaceNavigation,
  WorkspaceFooter,
} from "./workspace-navigation";

interface Category {
  id: string;
  title: string;
  icon: ReactNode;
  count?: number;
  detail?: string;
}
export const CategoryNavigation = ({
  label,
  prefix,
  sections,
  headerAction,
  action,
  search,
  children,
  channelCount,
}: {
  readonly label: string;
  readonly prefix: "agent" | "setup";
  readonly sections: readonly Category[];
  readonly headerAction: ReactNode;
  readonly action: ReactNode;
  readonly search?: ReactNode;
  readonly children: ReactNode;
  readonly channelCount?: number;
}) => {
  const { ui, resolution } = useInstallation();
  const channelOnly = resolution?.infrastructure.channelOnly === true;
  const { view, open, destination, remember } = useWorkspaceNavigation();
  const agent = prefix === "agent";
  const channel = view === "channels" && !channelOnly;
  const items: readonly Category[] =
    agent && !channelOnly
      ? [
          ...sections,
          {
            id: "channels",
            title: "Channels",
            icon: <Network />,
            count: channelCount,
          },
        ]
      : sections;
  const ref = useRef<HTMLElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(destination ?? sections[0]?.id);
  const ids = sections.map((s) => s.id).join(" ");
  const index = channel
    ? items.length - 1
    : Math.max(
        0,
        items.findIndex((s) => s.id === active)
      );
  const current = items[index]?.id;
  // Keep long lists in sync with scrolling and the Previous / Next buttons.
  useEffect(() => {
    links.current?.children.item(index)?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const jump = (id: string) => {
    if (id === "channels") {
      open("channels");
      return;
    }
    if (channel) {
      open("agent", id);
      return;
    }
    const section = ref.current?.querySelector(
      `#${CSS.escape(`${prefix}-${id}`)}`
    );
    setActive(id);
    remember(prefix, id);
    section?.scrollIntoView({ block: "start" });
    const heading = section?.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };
  // Filtering rebuilds the section list without requesting a new scroll.
  useEffect(() => {
    if (!channel && destination !== undefined) {
      ref.current
        ?.querySelector(`#${CSS.escape(`${prefix}-${destination}`)}`)
        ?.scrollIntoView({ block: "start" });
    }
  }, [channel, destination, prefix, ref]);
  useEffect(() => {
    const container = ref.current;
    const targets = ids.split(" ").flatMap((id) => {
      const el = container?.querySelector(`#${CSS.escape(`${prefix}-${id}`)}`);
      return el ? [{ id, el }] : [];
    });
    const first = targets.at(0);
    // Use the heading's scroll margin as the activation threshold, including
    // after responsive layout changes or an asynchronously loaded catalog.
    let inset = 0;
    const update = () => {
      if (!container || !first) {
        return;
      }
      const top = container.getBoundingClientRect().top + inset;
      const nearest =
        targets.findLast(({ el }) => el.getBoundingClientRect().top <= top) ??
        first;
      setActive(nearest.id);
      remember(prefix, nearest.id);
    };
    const measure = () => {
      if (first) {
        const margin = getComputedStyle(first.el).scrollMarginTop;
        inset = Number(margin.replace("px", "")) + 1;
        update();
      }
    };
    const resize = new ResizeObserver(measure);
    if (container && !channel) {
      resize.observe(container);
      for (const { el } of targets) {
        resize.observe(el);
      }
      measure();
      container.addEventListener("scroll", update, { passive: true });
    }
    return () => {
      container?.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, [channel, ids, prefix, remember, ref]);
  const step = (i: number) => {
    const item = items[i];
    if (i >= 0 && i < items.length) {
      return {
        title: item.title,
        handleClick: () => {
          jump(item.id);
        },
      };
    }
    if (i < 0) {
      if (!agent) {
        return {
          title: channelOnly ? "Agent" : "Channels",
          handleClick: () => {
            open(channelOnly ? "agent" : "channels");
          },
        };
      }
      const host = applications[ui];
      if (supportsCreateSection(host, "plugins")) {
        return {
          title: "Features",
          handleClick: () => {
            open("plugins");
          },
        };
      }
      if (supportsCreateSection(host, "appearance")) {
        return {
          title: "Appearance",
          handleClick: () => {
            open("appearance");
          },
        };
      }
      return {
        title: "Interface",
        handleClick: () => {
          open("app");
        },
      };
    }
    return agent
      ? {
          title: "Setup",
          handleClick: () => {
            open("setup");
          },
        }
      : undefined;
  };
  return (
    <div className="create-settings-grid">
      <nav className="create-categories" aria-label={label}>
        <div className="create-rail-title">
          <span>{agent ? "Agent settings" : "Project setup"}</span>
          {headerAction}
        </div>
        {search}
        <select
          aria-label="Jump to category"
          value={current ?? ""}
          onChange={(e) => {
            jump(e.target.value);
          }}
        >
          {items.map(({ id, title }) => (
            <option value={id} key={id}>
              {title}
            </option>
          ))}
        </select>
        <div ref={links} className="create-rail-links">
          {items.map(({ id, title, icon, count, detail }) => {
            const summary =
              detail ??
              (count !== undefined && count > 0
                ? `${count} selected`
                : undefined);
            const contents = (
              <>
                {icon}
                <span>{title}</span>
                {summary !== undefined && (
                  <small title={summary}>{summary}</small>
                )}
              </>
            );
            return id === "channels" ? (
              <Button
                key={id}
                variant="ghost"
                aria-current={channel ? "page" : undefined}
                aria-label={title}
                onClick={() => {
                  jump(id);
                }}
              >
                {contents}
              </Button>
            ) : (
              <a
                key={id}
                href={`#${prefix}-${id}`}
                aria-current={current === id ? "location" : undefined}
                aria-label={title}
                onClick={(e) => {
                  e.preventDefault();
                  jump(id);
                }}
              >
                {contents}
              </a>
            );
          })}
        </div>
        {!channel && action}
      </nav>
      <main
        ref={ref}
        className="create-editor"
        data-testid={`${prefix}-scroll`}
      >
        <div className="create-editor-body">
          {channel ? (
            <div className="create-channels-page">
              <Channels />
              <Button
                variant="ghost"
                className="mt-5"
                onClick={() => {
                  open("agent");
                }}
              >
                <ArrowLeft />
                Back to Agent
              </Button>
            </div>
          ) : (
            children
          )}
        </div>
      </main>
      <WorkspaceFooter previous={step(index - 1)} next={step(index + 1)} />
    </div>
  );
};
