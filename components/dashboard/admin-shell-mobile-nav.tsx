"use client";

import { InteractiveButton as DesignButton } from "@/components/ui/button";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { ChevronDown, LoaderCircle } from "lucide-react";

import { cn } from "@/lib/utils";

import { AdminNavIcon, MobileAdminNavLink } from "./admin-shell-nav-links";
import type { AdminShellNavLink, AdminShellNavViewProps } from "./admin-shell-nav-types";
import { useAdminShellNavigation } from "./use-admin-shell-navigation";

/** 移动导航保留顶部菜单，展开时展示当前账号可访问的完整板块清单。 */
export function AdminShellMobileNav({
  emptyGroupsLabel,
  hasBusiness,
  items,
  sections,
}: AdminShellNavViewProps) {
  const t = useTranslations("DashboardShell");
  const { activeItem: current, handleNavClick, pathname, prefetchRoute, resolvedPendingHref } =
    useAdminShellNavigation(items);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // 个人设置只从头像进入。当前页标题仍须准确，不能回落为菜单首项“首页”。
  const activeItem: AdminShellNavLink | null = pathname.endsWith("/my")
    ? { icon: "my", label: t("accountMenu.personalSettings"), href: pathname }
    : current;
  if (!activeItem) {
    return null;
  }

  const activeIsPending = resolvedPendingHref === activeItem.href;
  const activeLabel = activeItem.groupLabel
    ? `${activeItem.groupLabel} / ${activeItem.label}`
    : activeItem.label;

  return (
    <div className="relative">
      <DesignButton
        aria-expanded={mobileMenuOpen}
        aria-label={activeLabel}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-record-card border border-surface-panel-border bg-surface-overlay px-4 py-3 text-left text-primary shadow-surface-interactive transition-colors hover:bg-surface-inset"
        onClick={() => setMobileMenuOpen((value) => !value)}
        type="button"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {activeIsPending ? (
            <LoaderCircle className="size-4 shrink-0 animate-spin" />
          ) : (
            <AdminNavIcon item={activeItem} className="size-4 shrink-0" />
          )}
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
            {activeItem.groupLabel ? (
              <span className="text-xs font-medium text-content-muted">{activeItem.groupLabel}</span>
            ) : null}
            <span className="text-sm font-semibold">{activeItem.label}</span>
          </span>
        </span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 transition-transform",
            mobileMenuOpen ? "rotate-180" : "rotate-0",
          )}
        />
      </DesignButton>

      {/* 菜单浮在页面内容上方，使用不透底的表面色，避免底下的文字与导航项叠读。 */}
      <nav
        aria-hidden={!mobileMenuOpen}
        className={cn(
          "absolute left-0 right-0 top-[calc(100%+0.5rem)] z-30 max-h-[62vh] overflow-y-auto rounded-control-large border border-surface-panel-border bg-surface-inset p-2 shadow-surface-interactive transition-[opacity,transform,clip-path] duration-200 ease-out",
          mobileMenuOpen
            ? "pointer-events-auto translate-y-0 opacity-100 [clip-path:inset(0_0_0_0)]"
            : "pointer-events-none -translate-y-1 opacity-0 [clip-path:inset(0_0_100%_0)]",
        )}
      >
        <div className="grid gap-3">
          {sections.map((section) => (
            <div className="grid gap-1" key={section.key}>
              {section.key !== "main" ? (
                <p className="px-3 pt-1 text-xs font-semibold text-content-muted">
                  {t(`navSections.${section.key}`)}
                </p>
              ) : null}
              {section.items.map((item) => (
                <MobileAdminNavLink
                  handleNavClick={handleNavClick}
                  isFocusable={mobileMenuOpen}
                  item={item}
                  key={item.href}
                  pathname={pathname}
                  prefetchRoute={prefetchRoute}
                  resolvedPendingHref={resolvedPendingHref}
                  setMobileMenuOpen={setMobileMenuOpen}
                />
              ))}
            </div>
          ))}
          {!hasBusiness ? (
            <p className="px-3 py-3 text-sm leading-6 text-content-muted">{emptyGroupsLabel}</p>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
