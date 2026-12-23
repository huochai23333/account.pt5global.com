"use client";

import { DashboardPagedRecords } from "@/components/dashboard/dashboard-paged-records";

import { DashboardDirectoryFilters } from "@/components/dashboard/dashboard-resource-filter-section";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import {
  DashboardFilterField,
  DashboardListSection,
} from "@/components/dashboard/dashboard-section-panel";
import { Select } from "@/components/ui/select";
import type { WholesaleCustomer, WholesaleProfile } from "@/lib/wholesale";
import { WholesaleCustomerDirectory } from "./wholesale-customers-directory";
import { WholesaleSalesAccountDirectory } from "./wholesale-people-directory";
type WholesaleCustomerPeopleTabProps = {
  customerKindFilter: string;
  customerSalesFilter: string;
  customerSearch: string;
  customers: WholesaleCustomer[];
  filteredCustomers: WholesaleCustomer[];
  onCustomerKindFilterChange: (value: string) => void;
  onCustomerSalesFilterChange: (value: string) => void;
  onCustomerSearchChange: (value: string) => void;
  onResetCustomerFilters: () => void;
  onSelectCustomer: (customer: WholesaleCustomer) => void;
  profilesById: Map<string, WholesaleProfile>;
  salesAccounts: WholesaleProfile[];
};
type WholesaleSalesAccountPeopleTabProps = {
  accountRoleFilter: string;
  accountSearch: string;
  accountStatusFilter: string;
  filteredAccounts: WholesaleProfile[];
  onAccountRoleFilterChange: (value: string) => void;
  onAccountSearchChange: (value: string) => void;
  onAccountStatusFilterChange: (value: string) => void;
  onResetAccountFilters: () => void;
  onSelectProfile: (profile: WholesaleProfile) => void;
};
const ALL = "all";
export function WholesaleCustomerPeopleTab({
  customerKindFilter,
  customerSalesFilter,
  customerSearch,
  customers,
  filteredCustomers,
  onCustomerKindFilterChange,
  onCustomerSalesFilterChange,
  onCustomerSearchChange,
  onResetCustomerFilters,
  onSelectCustomer,
  profilesById,
  salesAccounts,
}: WholesaleCustomerPeopleTabProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_people_tabs",
  );
  // 客户可能由管理员认领线索后建档，筛选补入实际负责人；业务员账户及订单候选范围保持独立。
  const ownerOptions = [...salesAccounts];
  for (const customer of customers) {
    const owner = customer.assigned_sales_user_id ? profilesById.get(customer.assigned_sales_user_id) : undefined;
    if (owner?.role === "administrator" && !ownerOptions.some((profile) => profile.user_id === owner.user_id)) ownerOptions.push(owner);
  }
  return (
    <DashboardListSection ariaLabel={uiText("attribute001")}>
      <DashboardDirectoryFilters
        activeCount={[customerKindFilter, customerSalesFilter].filter((value) => value !== ALL).length}
        onReset={onResetCustomerFilters}
        onSearch={onCustomerSearchChange}
        placeholder={uiText("attribute003")}
        search={customerSearch}
        searchLabel={uiText("attribute002")}
      >
        <DashboardFilterField label={uiText("attribute004")}>
          <Select
            aria-label={uiText("attribute004")}
            onValueChange={onCustomerKindFilterChange}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text002" />
                ),
                value: ALL,
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text003" />
                ),
                value: "registered_account",
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text004" />
                ),
                value: "sales_created",
              },
            ]}
            value={customerKindFilter}
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute005")}>
          <Select
            aria-label={uiText("attribute005")}
            onValueChange={onCustomerSalesFilterChange}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text005" />
                ),
                value: ALL,
              },
              ...ownerOptions.map((profile) => ({
                label: profile.name || profile.email,
                value: profile.user_id,
              })),
            ]}
            value={customerSalesFilter}
          />
        </DashboardFilterField>
      </DashboardDirectoryFilters>
      <div className="mt-4">
        <DashboardPagedRecords items={filteredCustomers}
          queryKey={JSON.stringify([customerSearch, customerKindFilter, customerSalesFilter])}>
          {(pageRows) => (
            <WholesaleCustomerDirectory
              customers={pageRows}
              onSelect={onSelectCustomer}
              profilesById={profilesById}
            />
          )}
        </DashboardPagedRecords>
      </div>
    </DashboardListSection>
  );
}
export function WholesaleSalesAccountPeopleTab({
  accountRoleFilter,
  accountSearch,
  accountStatusFilter,
  filteredAccounts,
  onAccountRoleFilterChange,
  onAccountSearchChange,
  onAccountStatusFilterChange,
  onResetAccountFilters,
  onSelectProfile,
}: WholesaleSalesAccountPeopleTabProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_people_tabs",
  );
  const t = useTranslations("WholesaleBusiness.directoryUi");
  return (
    <DashboardListSection ariaLabel={uiText("attribute006")}>
      <DashboardDirectoryFilters
        activeCount={[accountRoleFilter, accountStatusFilter].filter((value) => value !== ALL).length}
        onReset={onResetAccountFilters}
        onSearch={onAccountSearchChange}
        placeholder={uiText("attribute008")}
        search={accountSearch}
        searchLabel={uiText("attribute007")}
      >
        <DashboardFilterField label={uiText("attribute009")}>
          <Select
            aria-label={uiText("attribute009")}
            onValueChange={onAccountRoleFilterChange}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text007" />
                ),
                value: ALL,
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text008" />
                ),
                value: "salesman",
              },
              { label: t("roles.manager"), value: "manager" },
            ]}
            value={accountRoleFilter}
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute010")}>
          <Select
            aria-label={uiText("attribute010")}
            onValueChange={onAccountStatusFilterChange}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text009" />
                ),
                value: ALL,
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text010" />
                ),
                value: "active",
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text011" />
                ),
                value: "inactive",
              },
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_people_tabs.text012" />
                ),
                value: "suspended",
              },
            ]}
            value={accountStatusFilter}
          />
        </DashboardFilterField>
      </DashboardDirectoryFilters>
      <div className="mt-4">
        <DashboardPagedRecords items={filteredAccounts}
          queryKey={JSON.stringify([accountSearch, accountRoleFilter, accountStatusFilter])}>
          {(pageRows) => (
            <WholesaleSalesAccountDirectory
              accounts={pageRows}
              onSelect={onSelectProfile}
            />
          )}
        </DashboardPagedRecords>
      </div>
    </DashboardListSection>
  );
}
