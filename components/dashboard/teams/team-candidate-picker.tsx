import { Check, UserRoundSearch } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceField } from "@/components/ui/form-controls";
import { useDashboardPagination } from "@/lib/use-dashboard-pagination";
import { DashboardPaginationFooter } from "../dashboard-collection-section";
import { DashboardSearchInput } from "../dashboard-section-panel";

type Candidate = {
  id: string;
  name: string;
  description?: string;
};

export function TeamCandidatePicker({
  disabled,
  empty,
  label,
  options,
  selectedId,
  onSelect,
}: {
  disabled: boolean;
  empty: string;
  label: string;
  options: Candidate[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const t = useTranslations("Teams.ui");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = options.filter((option) =>
    [option.name, option.description].some((field) => field?.toLowerCase().includes(search)),
  );
  const selected = options.find((option) => option.id === selectedId);
  const pagination = useDashboardPagination(matches, 6, search);

  return (
    <fieldset className="min-w-0 space-y-3" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold text-content-strong">{label}</legend>
      {selected ? (
        <div className="flex min-w-0 items-center gap-3 rounded-control-large border border-status-success-border bg-status-success-soft p-3">
          <Check aria-hidden className="size-4 shrink-0 text-status-success" />
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <p className="text-sm font-semibold text-content-strong">{selected.name}</p>
            {selected.description && (
              <p className="text-xs leading-5 text-content-muted">{selected.description}</p>
            )}
          </div>
          <Button onClick={() => onSelect(null)} size="compact" type="button" variant="outline">
            {t("change")}
          </Button>
        </div>
      ) : !options.length ? (
        <p className="flex gap-2 text-sm leading-6 text-content-muted">
          <UserRoundSearch aria-hidden className="mt-1 size-4 shrink-0" />
          {empty}
        </p>
      ) : (
        <>
          <DashboardSearchInput
            ariaLabel={t("searchCandidates")}
            onChange={setQuery}
            placeholder={t("searchCandidates")}
            value={query}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            {pagination.items.map((option) => (
              <ChoiceField
                key={option.id}
                checked={false}
                description={option.description}
                label={option.name}
                name="team-candidate"
                onChange={() => onSelect(option.id)}
                rootClassName="[overflow-wrap:anywhere]"
                type="radio"
                value={option.id}
              />
            ))}
          </div>
          {!matches.length && <p className="text-sm text-content-muted">{t("noResults")}</p>}
          {pagination.pageCount > 1 && (
            <DashboardPaginationFooter
              {...pagination}
              onNextPage={pagination.goToNextPage}
              onPreviousPage={pagination.goToPreviousPage}
            />
          )}
        </>
      )}
    </fieldset>
  );
}
