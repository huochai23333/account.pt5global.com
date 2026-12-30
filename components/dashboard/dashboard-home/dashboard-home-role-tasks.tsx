import { MailHealthPanel } from "../mail/mail-health-panel";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AppRole } from "@/lib/auth-routing";
import type { HomeRoleTaskCounts } from "@/lib/dashboard-home-role-task-counts";
import type { WorkspaceBusinessKey } from "@/lib/workspace-business-access";

type TaskKey =
  | "accounts"
  | "companyExpenses"
  | "creditFacility"
  | "creditOrders"
  | "exchangeRates"
  | "leads"
  | "mail"
  | "orders"
  | "referrals"
  | "settlements";
type TaskLink = { key: TaskKey; path: string };

/** 首页入口只链接当前岗位已经开放的页面；不把个人待办的数量误当成业务待处理数量。 */
function getRoleTasks(
  role: AppRole | null,
  workspaceBusinessAccess: WorkspaceBusinessKey[],
): TaskLink[] {
  const wholesale = workspaceBusinessAccess.includes("wholesale");
  switch (role) {
    case "administrator":
      return [
        { key: "accounts", path: "/admin/accounts" },
        ...(wholesale
          ? [
              { key: "leads" as const, path: "/admin/wholesale/leads" },
              { key: "creditFacility" as const, path: "/admin/wholesale/credit" },
            ]
          : []),
        { key: "mail", path: "/admin/mail" },
      ];
    case "finance":
      return [
        ...(wholesale
          ? [
              {
                key: "settlements" as const,
                path: "/finance/wholesale/settlement-releases",
              },
              {
                key: "creditOrders" as const,
                path: "/finance/wholesale/inventory-orders",
              },
              { key: "creditFacility" as const, path: "/finance/wholesale/credit" },
            ]
          : []),
        { key: "companyExpenses", path: "/finance/company-expenses" },
      ];
    case "salesman":
    case "manager":
      return [
        ...(wholesale
          ? [
              { key: "leads" as const, path: `/${role}/wholesale/leads` },
              { key: "orders" as const, path: `/${role}/wholesale/orders` },
              { key: "creditFacility" as const, path: `/${role}/wholesale/credit` },
            ]
          : []),
        { key: "mail", path: `/${role}/mail` },
      ];
    case "client":
      return wholesale
        ? [
            { key: "orders", path: "/client/wholesale/orders" },
            { key: "creditOrders", path: "/client/wholesale/inventory-orders" },
            { key: "creditFacility", path: "/client/wholesale/credit" },
            { key: "referrals", path: "/client/wholesale/referrals" },
          ]
        : [];
    case "operator":
      return [
        ...(wholesale
          ? [{ key: "orders" as const, path: "/operator/wholesale/orders" }]
          : []),
        { key: "exchangeRates", path: "/operator/settings" },
      ];
    default:
      return [];
  }
}

export function DashboardHomeRoleTasks({
  role,
  roleTaskCounts,
  workspaceBusinessAccess,
}: {
  role: AppRole | null;
  roleTaskCounts: HomeRoleTaskCounts;
  workspaceBusinessAccess: WorkspaceBusinessKey[];
}) {
  const t = useTranslations("DashboardHome.roleTasks");
  // 有真实待办的入口靠前；其余保留原岗位常用入口。
  const tasks = getRoleTasks(role, workspaceBusinessAccess).sort(
    (a, b) =>
      (roleTaskCounts[b.key as keyof HomeRoleTaskCounts] ?? 0) -
      (roleTaskCounts[a.key as keyof HomeRoleTaskCounts] ?? 0),
  );
  if (tasks.length === 0) return null;
  return (
    <section aria-labelledby="home-role-tasks-title" className="min-w-0">
      {role === "administrator" && <MailHealthPanel home />}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <h2
          className="text-sm font-bold text-content-strong"
          id="home-role-tasks-title"
        >
          {t("title")}
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1">
          {tasks.map((task) => {
            const count = roleTaskCounts[task.key as keyof HomeRoleTaskCounts];
            return (
              <Link
                className="flex min-h-11 items-center gap-1.5 rounded-control-default px-2.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-surface-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                href={task.path}
                key={task.key}
              >
                <span>
                  {t(task.key)}
                  {typeof count === "number" ? (
                    <span
                      className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs"
                      data-testid={`role-task-count-${task.key}`}
                    >
                      {t("pendingCount", { count })}
                    </span>
                  ) : null}
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0"
                />
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
