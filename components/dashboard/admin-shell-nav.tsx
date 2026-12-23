"use client";

import { useMemo } from "react";

import { AdminShellDesktopNav } from "./admin-shell-desktop-nav";
import { AdminShellMobileNav } from "./admin-shell-mobile-nav";
import type {
  AdminShellNavGroup,
  AdminShellNavLink,
  AdminShellNavSection,
} from "./admin-shell-nav-types";

type AdminShellNavProps = {
  emptyGroupsLabel: string;
  globalItems: readonly AdminShellNavLink[];
  groups: readonly AdminShellNavGroup[];
  mode: "desktop" | "mobile";
};

type SectionKey = AdminShellNavSection["key"];

function getSectionKey(item: AdminShellNavLink): SectionKey {
  switch (item.icon) {
    case "leads":
    case "customers":
    case "orders":
    case "inventory-orders":
    case "logistics":
    case "vip":
    case "referrals":
      return "sales";
    case "settlement-releases":
    case "commission":
    case "company-expenses":
      return "finance";
    case "settings":
      // 汇率和业务设置的末级地址相同，需要按业务归属区分。
      return item.groupKey ? "management" : "finance";
    case "company-templates":
    case "documents":
      return "documents";
    case "people":
    case "team":
    case "accounts":
    case "announcements":
      return "management";
    default:
      return "main";
  }
}

/** 每个已授权入口只分配一次。手机沿用同一顺序，保留原有桌面专用入口限制。 */
function getNavSections({
  globalItems,
  groups,
  mode,
}: Omit<AdminShellNavProps, "emptyGroupsLabel">) {
  const bySection: Record<SectionKey, AdminShellNavLink[]> = {
    main: [],
    sales: [],
    finance: [],
    documents: [],
    management: [],
  };
  for (const item of [...groups.flatMap((group) => group.items), ...globalItems]) {
    bySection[getSectionKey(item)].push(item);
  }
  const keys = Object.keys(bySection) as SectionKey[];
  // 直接打开模板子页面后缩窄窗口时，标题仍能匹配；手机菜单本身不提供文档链接。
  const items = keys.flatMap((key) => bySection[key]);
  const sections = keys
    .filter((key) => bySection[key].length && !(mode === "mobile" && key === "documents"))
    .map((key) => ({ key, items: bySection[key] }));
  const links = sections.flatMap((section) => section.items);
  return {
    items,
    // 运营、客户等短菜单直接排列，避免一个分区只有一个入口。
    sections: links.length < 8 ? [{ key: "main" as const, items: links }] : sections,
  };
}

export function AdminShellNav({
  emptyGroupsLabel,
  globalItems,
  groups,
  mode,
}: AdminShellNavProps) {
  const { items, sections } = useMemo(
    () => getNavSections({ globalItems, groups, mode }),
    [globalItems, groups, mode],
  );
  const Nav = mode === "mobile" ? AdminShellMobileNav : AdminShellDesktopNav;

  return (
    <Nav
      emptyGroupsLabel={emptyGroupsLabel}
      hasBusiness={groups.length > 0}
      items={items}
      sections={sections}
    />
  );
}
