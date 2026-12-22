import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type ReactNode } from "react";

import { Button, InteractiveButton } from "@/components/ui/button";
import { RecordCard } from "@/components/ui/data-display";
import { useDashboardPagination } from "@/lib/use-dashboard-pagination";

import { DashboardPaginationFooter } from "../dashboard-collection-section";
import { DashboardSearchInput } from "../dashboard-section-panel";

type RecordContent = {
  title: string;
  subtitle?: ReactNode;
  badges?: ReactNode;
  summary?: ReactNode;
  details: ReactNode;
};

type MemberRecordsProps<Item> = {
  records: Item[];
  placeholder: string;
  fields: (row: Item) => (string | null | undefined)[];
  filters?: ReactNode;
  filterKey?: string;
  include?: (row: Item) => boolean;
  render: (row: Item) => RecordContent;
};

/** 搜索、翻页和展开状态只对当前成员的当前分类生效。 */
export function MemberRecords<Item extends { id: string }>({
  records,
  placeholder,
  fields,
  filters,
  filterKey = "",
  include,
  render,
}: MemberRecordsProps<Item>) {
  const t = useTranslations("Teams.member");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const visible = records.filter(
    (row) =>
      (!include || include(row)) &&
      (!search || fields(row).some((field) => field?.toLowerCase().includes(search))),
  );
  const queryKey = JSON.stringify([filterKey, search]);
  const pagination = useDashboardPagination(visible, 10, queryKey);
  const top = useRef<HTMLDivElement>(null);
  function changePage(action: () => void) {
    action();
    top.current?.scrollIntoView({ block: "start" });
  }

  if (!records.length) {
    return (
      <p className="py-6 text-center text-sm text-content-muted" role="status">
        {t("empty")}
      </p>
    );
  }

  return (
    <div className="min-w-0 scroll-mt-4 space-y-3" ref={top}>
      <div className="flex flex-wrap items-center gap-2">
        <DashboardSearchInput
          ariaLabel={placeholder}
          className="min-w-0 flex-1 basis-56"
          onChange={setQuery}
          placeholder={placeholder}
          value={query}
        />
        {filters}
      </div>
      {!visible.length ? (
        <p className="py-6 text-center text-sm text-content-muted" role="status">
          {t("noResults")}
        </p>
      ) : (
        <RecordList key={queryKey + pagination.page} records={pagination.items} render={render} />
      )}
      {pagination.pageCount > 1 && (
        <DashboardPaginationFooter
          {...pagination}
          onNextPage={() => changePage(pagination.goToNextPage)}
          onPreviousPage={() => changePage(pagination.goToPreviousPage)}
        />
      )}
    </div>
  );
}

function RecordList<Item extends { id: string }>({
  records,
  render,
}: Pick<MemberRecordsProps<Item>, "records" | "render">) {
  const [selected, setSelected] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const t = useTranslations("Teams.member");
  const id = useId();
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      {records.map((row) => {
        const open = selected === row.id;
        const { title, subtitle, badges, summary, details } = render(row);
        const panelId = `${id}-${row.id}`;
        return (
          <RecordCard className="min-w-0 p-0 sm:p-0" key={row.id}>
            <InteractiveButton
              aria-controls={open ? panelId : undefined}
              aria-expanded={open}
              className="flex w-full items-center gap-2 rounded-record-card p-3 text-start text-sm hover:bg-surface-inset sm:p-4"
              data-testid={`team-member-record-${row.id}`}
              onClick={(event) => {
                trigger.current = event.currentTarget;
                setSelected(open ? null : row.id);
              }}
              type="button"
            >
              <span className="grid min-w-0 flex-1 gap-2">
                <span className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <strong className="min-w-0 text-content-strong">{title}</strong>
                  {badges && (
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">{badges}</span>
                  )}
                </span>
                {subtitle && (
                  <span className="text-xs leading-5 text-content-muted">{subtitle}</span>
                )}
                {summary}
              </span>
              <ChevronDown
                aria-hidden
                className={`size-4 shrink-0 text-primary ${open ? "rotate-180" : ""}`}
              />
            </InteractiveButton>
            {open && (
              <div className="space-y-4 border-t border-border-subtle p-3 sm:p-4" id={panelId}>
                {details}
                <Button
                  onClick={() => {
                    trigger.current?.focus();
                    setSelected(null);
                  }}
                  size="compact"
                  type="button"
                  variant="outline"
                >
                  {t("collapse")}
                </Button>
              </div>
            )}
          </RecordCard>
        );
      })}
    </div>
  );
}
