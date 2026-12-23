import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { validateDatePickers } from "@/components/ui/date-picker-validation";
import { DashboardFormField } from "../dashboard-form-dialog";
import { DashboardResourceFilterSection } from "../dashboard-resource-filter-section";
import { DashboardSearchInput } from "../dashboard-section-panel";
import type { TeamDates } from "./team-display";

export function TeamFilters({
  dates,
  defaultDates,
  query,
  hint,
  busy,
  onQuery,
  onDates,
}: {
  dates?: TeamDates;
  defaultDates: TeamDates;
  query: string;
  hint: string;
  busy: boolean;
  onQuery: (value: string) => void;
  onDates: (value: TeamDates) => void;
}) {
  const t = useTranslations("Teams.ui");
  const [start, setStart] = useState(dates?.start ?? "");
  const [end, setEnd] = useState(dates?.end ?? "");
  const invalid = !!start && !!end && start > end;
  const recent = dates?.start === defaultDates.start && dates.end === defaultDates.end;
  const allTime = dates && !dates.start && !dates.end;
  const changed = !!dates && (start !== dates.start || end !== dates.end);
  return (
    <DashboardResourceFilterSection
      collapseDesktop
      activeFilterCount={dates && !recent && !allTime ? 1 : 0}
      activeFilterSummary={
        dates && (
          <span className="flex flex-wrap items-center gap-x-2">
            {allTime ? t("allTime") : (
              <>
                {recent && <strong>{t("recent")}</strong>}
                {t("range", { start: dates.start || "…", end: dates.end || "…" })}
              </>
            )}
            <Button
              size="compact"
              variant="link"
              type="button"
              data-testid="team-toggle-history"
              disabled={busy}
              onClick={() => onDates(allTime ? defaultDates : { start: "", end: "" })}
            >
              {t(allTime ? "showRecent" : "showHistory")}
            </Button>
          </span>
        )
      }
      gridClassName="sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onReset={() => {
        onQuery("");
        if (!dates) return;
        setStart(defaultDates.start);
        setEnd(defaultDates.end);
        if (!recent) onDates(defaultDates);
      }}
      resetDisabled={busy || (!query && !changed && (!dates || recent))}
      primary={<DashboardSearchInput ariaLabel={hint} onChange={onQuery} placeholder={hint} value={query} />}
      summary={
        dates &&
        (invalid ? (
          <span role="alert" className="text-status-danger">
            {t("invalidDates")}
          </span>
        ) : (
          t("dateHint")
        ))
      }
    >
      {dates && (
        <>
          <DashboardFormField label={t("startDate")} density="filter">
            <DatePicker data-testid="team-start" disabled={busy} onValueChange={setStart} value={start} />
          </DashboardFormField>
          <DashboardFormField label={t("endDate")} density="filter">
            <DatePicker data-testid="team-end" disabled={busy} onValueChange={setEnd} value={end} />
          </DashboardFormField>
          <Button
            data-testid="team-apply"
            disabled={busy || invalid || !changed}
            onClick={(event) => {
              if (validateDatePickers(event.currentTarget.closest("section"))) onDates({ start, end });
            }}
            size="compact"
            type="button"
            variant="outline"
          >
            {t("apply")}
          </Button>
        </>
      )}
    </DashboardResourceFilterSection>
  );
}
