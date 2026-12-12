import { useState, useRef } from "react";
import { Search } from "lucide-react";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/dialog";
import { ChoiceSearch } from "./choice-search";
import { IntegrationChoices } from "./integration-choices";
import type { CatalogControls } from "./integration-choices";
import { matchesIntegration } from "./integration-catalog";

interface Group {
  title: string;
  id: string;
  items: readonly EveCatalogItem[];
  appItems: readonly InstallationCatalogItem[];
}

interface SearchProps {
  groups: readonly Group[];
  controls: CatalogControls;
  loading: boolean;
  failed: boolean;
}
const SearchResults = ({ groups, controls, loading, failed }: SearchProps) => {
  const [input, setInput] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const query = input.trim().toLowerCase();
  const results = groups
    .map((group) => {
      const matchesCategory = group.title.toLowerCase().includes(query);
      return {
        ...group,
        items: group.items.filter(
          (item) => matchesCategory || matchesIntegration(item, query)
        ),
        appItems: group.appItems.filter(
          (item) => matchesCategory || matchesIntegration(item, query)
        ),
      };
    })
    .filter((group) => group.items.length + group.appItems.length > 0);
  const total = results.reduce(
    (sum, group) => sum + group.items.length + group.appItems.length,
    0
  );
  return (
    <>
      <div className="space-y-3 border-b p-4">
        <DialogTitle className="text-base">Search Agent</DialogTitle>
        <ChoiceSearch
          type="search"
          aria-label="Search all capabilities"
          placeholder="Search tools, channels, connections…"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            list.current?.scrollTo(0, 0);
          }}
        />
        <output className="text-muted-foreground block text-xs">
          {loading
            ? "Loading catalog…"
            : `${total} ${total === 1 ? "result" : "results"}`}
          {failed ? " · EVE catalog unavailable" : ""}
        </output>
      </div>
      <div
        ref={list}
        className="min-h-0 space-y-5 overflow-y-auto overscroll-contain p-4"
      >
        {results.map((group) => (
          <section key={group.id} className="space-y-2">
            <h3 className="text-sm font-medium">{group.title}</h3>
            <IntegrationChoices
              items={group.items}
              apps={group.appItems}
              controls={controls}
              search
            />
          </section>
        ))}
        {!loading && total === 0 && (
          <p className="text-muted-foreground py-6 text-center text-sm">
            No matches. Try another name or description.
          </p>
        )}
      </div>
    </>
  );
};

export const AgentSearch = (props: SearchProps) => (
  <Dialog>
    <DialogTrigger
      render={
        <Button
          aria-label="Search Agent"
          variant="outline"
          className="create-agent-search-trigger"
        />
      }
    >
      <Search aria-hidden="true" />
      <span>Search Agent</span>
    </DialogTrigger>
    <DialogContent className="create-agent-search flex h-[min(42rem,90dvh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
      <SearchResults {...props} />
    </DialogContent>
  </Dialog>
);
