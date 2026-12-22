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
  query,
  hint,
  busy,
  onQuery,
  onDates,
}: {
  dates?: TeamDates;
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
  const active = Boolean(dates?.start || dates?.end);
  const changed = start !== dates?.start || end !== dates?.end;
  return (
    <DashboardResourceFilterSection
      activeFilterCount={active ? 1 : 0}
      activeFilterSummary={
        dates && (active ? t("range", { start: dates.start || "…", end: dates.end || "…" }) : t("allTime"))
      }
      gridClassName="sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onReset={() => {
        onQuery("");
        setStart("");
        setEnd("");
        if (active) onDates({ start: "", end: "" });
      }}
      resetDisabled={busy || (!query && !active && !start && !end)}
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
