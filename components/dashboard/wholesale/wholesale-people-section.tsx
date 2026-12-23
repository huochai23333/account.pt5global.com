"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { WholesaleProfile } from "@/lib/wholesale";
import { WholesaleAccountDialog } from "./wholesale-account-dialog";
import { WholesaleSalesAccountPeopleTab } from "./wholesale-people-tabs";
import { WholesalePageShell } from "./wholesale-ui";
import { ALL_DIRECTORY_ITEMS as ALL, filterWholesaleSalesAccounts } from "./wholesale-people-filters";
type WholesalePeopleSectionProps = {
  salesAccounts: WholesaleProfile[];
};
export function WholesalePeopleSection({
  salesAccounts,
}: WholesalePeopleSectionProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_people_section",
  );
  const [selectedProfile, setSelectedProfile] =
    useState<WholesaleProfile | null>(null);
  const [accountSearch, setAccountSearch] = useState("");
  const [accountRoleFilter, setAccountRoleFilter] = useState(ALL);
  const [accountStatusFilter, setAccountStatusFilter] = useState(ALL);
  const filteredAccounts = useMemo(
    () => filterWholesaleSalesAccounts(salesAccounts, {
      search: accountSearch,
      role: accountRoleFilter,
      status: accountStatusFilter,
    }),
    [accountRoleFilter, accountSearch, accountStatusFilter, salesAccounts],
  );
  return (
    <WholesalePageShell
      title={uiText("attribute003")}
    >
      <WholesaleSalesAccountPeopleTab
        accountRoleFilter={accountRoleFilter}
        accountSearch={accountSearch}
        accountStatusFilter={accountStatusFilter}
        filteredAccounts={filteredAccounts}
        onAccountRoleFilterChange={setAccountRoleFilter}
        onAccountSearchChange={setAccountSearch}
        onAccountStatusFilterChange={setAccountStatusFilter}
        onResetAccountFilters={() => {
          setAccountSearch("");
          setAccountRoleFilter(ALL);
          setAccountStatusFilter(ALL);
        }}
        onSelectProfile={setSelectedProfile}
      />

      <WholesaleAccountDialog
        onSelectedProfileChange={setSelectedProfile}
        selectedProfile={selectedProfile}
      />
    </WholesalePageShell>
  );
}
