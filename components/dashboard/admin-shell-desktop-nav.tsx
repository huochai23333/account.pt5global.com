"use client";

import { Fragment } from "react";
import { useTranslations } from "next-intl";

import { DesktopAdminNavLink } from "./admin-shell-nav-links";
import { AdminShellNavSearch } from "./admin-shell-nav-search";
import type { AdminShellNavViewProps } from "./admin-shell-nav-types";
import { useAdminShellNavigation } from "./use-admin-shell-navigation";
import { useAdminShellNavSearch } from "./use-admin-shell-nav-search";

/** 桌面按任务分区，搜索时只列匹配的链接，不增加折叠或二次点击。 */
export function AdminShellDesktopNav({
  emptyGroupsLabel,
  hasBusiness,
  items,
  sections,
}: AdminShellNavViewProps) {
  const t = useTranslations("DashboardShell");
  const {
    handleNavClick,
    pathname,
    prefetchRoute,
    resolvedPendingHref,
  } = useAdminShellNavigation(items);
  // 搜索只改变显示清单，跳转仍使用完整的权限内菜单。
  const { filteredItems, query, setQuery } = useAdminShellNavSearch(items, pathname);
  const visibleSections = query.trim() ? [{ key: "main" as const, items: filteredItems }] : sections;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 搜索框放在滚动容器之外，短屏滚动菜单时仍能继续输入。 */}
      <AdminShellNavSearch onQueryChange={setQuery} query={query} />
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
        {visibleSections.map((section) => (
          <Fragment key={section.key}>
            {section.key !== "main" ? (
              <h3 className="px-3 pt-4 pb-1 text-xs font-semibold text-content-muted">
                {t(`navSections.${section.key}`)}
              </h3>
            ) : null}
            {section.items.map((item) => (
              <DesktopAdminNavLink
                handleNavClick={handleNavClick}
                item={item}
                key={item.href}
                pathname={pathname}
                prefetchRoute={prefetchRoute}
                resolvedPendingHref={resolvedPendingHref}
              />
            ))}
          </Fragment>
        ))}

        {query.trim() && filteredItems.length === 0 ? (
          <p className="mx-1 px-4 py-3 text-sm leading-6 text-content-muted" role="status">
            {t("navSearch.empty")}
          </p>
        ) : null}
        {!query.trim() && !hasBusiness ? (
          <p className="mx-1 rounded-record-card border border-border-subtle bg-surface-panel px-4 py-3 text-sm leading-6 text-content-muted">
            {emptyGroupsLabel}
          </p>
        ) : null}
      </nav>
    </div>
  );
}
