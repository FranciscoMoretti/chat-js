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
  readonly headerAction?: ReactNode;
  readonly action?: ReactNode;
  readonly search?: ReactNode;
  readonly children: ReactNode;
  readonly channelCount?: number;
}) => {
  const { ui } = useInstallation();
  const { view, open, destination, remember } = useWorkspaceNavigation();
  const agent = prefix === "agent";
  const channel = view === "channels";
  const items: readonly Category[] = agent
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
  const [active, setActive] = useState(destination ?? sections[0]?.id);
  const ids = sections.map((s) => s.id).join(" ");
  const index = channel
    ? items.length - 1
    : Math.max(
        0,
        items.findIndex((s) => s.id === active)
      );
  const current = items[index]?.id;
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
    const observer = new AbortController();
    if (container && !channel) {
      const targets = ids.split(" ").flatMap((id) => {
        const el = container.querySelector(`#${CSS.escape(`${prefix}-${id}`)}`);
        return el ? [{ id, el }] : [];
      });
      const update = () => {
        const top = container.getBoundingClientRect().top + 64;
        const nearest =
          targets.findLast(({ el }) => el.getBoundingClientRect().top <= top) ??
          targets[0];
        if (targets.length > 0) {
          setActive(nearest.id);
          remember(prefix, nearest.id);
        }
      };
      update();
      container.addEventListener("scroll", update, {
        passive: true,
        signal: observer.signal,
      });
    }
    return () => {
      observer.abort();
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
          title: "Channels",
          handleClick: () => {
            open("channels");
          },
        };
      }
      return ui === "none"
        ? {
            title: "Interface",
            handleClick: () => {
              open("app");
            },
          }
        : {
            title: "Plugins",
            handleClick: () => {
              open("plugins");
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
          <div>{agent ? "Agent settings" : "Project setup"}</div>
          {headerAction ?? (
            <span>{{ none: "Worker", board: "Board", chat: "Chat" }[ui]}</span>
          )}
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
        <div className="create-rail-links">
          {items.map(({ id, title, icon, count, detail }) => {
            const contents = (
              <>
                {icon}
                <span>
                  {title}
                  {detail !== undefined && (
                    <span className="create-category-detail">{detail}</span>
                  )}
                </span>
                {count !== undefined && count > 0 && (
                  <small>{count} selected</small>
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
