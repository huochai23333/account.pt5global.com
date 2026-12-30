"use client";

import Link from "next/link";
import {
  BadgeDollarSign,
  ArrowLeftRight,
  BadgeCheck,
  ClipboardClock,
  ClipboardList,
  ContactRound,
  CreditCard,
  GitBranchPlus,
  Home,
  FolderOpen,
  LayoutTemplate,
  LoaderCircle,
  Mail,
  Megaphone,
  Network,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  UserCog,
  UserRound,
  UsersRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import type { WorkspaceNavSegment } from "@/lib/workspace-config";
import { cn } from "@/lib/utils";

import type { AdminShellNavLink } from "./admin-shell-nav-types";
import { useAdminShellNavigation } from "./use-admin-shell-navigation";

// 图标与链接外观放在独立模块，桌面侧栏和手机菜单共用同一套入口。
const ADMIN_NAV_ICONS: Record<WorkspaceNavSegment, LucideIcon> = {
  documents: FolderOpen,
  accounts: UserCog,
  announcements: Megaphone,
  "company-templates": LayoutTemplate,
  "company-expenses": ReceiptText,
  commission: WalletCards,
  credit: CreditCard,
  customers: UsersRound,
  home: Home,
  "inventory-orders": ClipboardList,
  logistics: Truck,
  mail: Mail,
  leads: ContactRound,
  my: UserRound,
  orders: ShoppingCart,
  people: UserRound,
  records: ClipboardClock,
  referrals: GitBranchPlus,
  reviews: ShieldCheck,
  settings: ArrowLeftRight,
  "settlement-releases": BadgeDollarSign,
  tasks: ClipboardList,
  team: Network,
  vip: BadgeCheck,
};

export function AdminNavIcon({ item, className }: { item: AdminShellNavLink; className: string }) {
  const Icon = item.icon === "settings" && (item.groupKey || item.isSystemSettings) ? Settings : ADMIN_NAV_ICONS[item.icon];
  return <Icon aria-hidden="true" className={className} />;
}

type NavLinkProps = {
  handleNavClick: ReturnType<typeof useAdminShellNavigation>["handleNavClick"];
  item: AdminShellNavLink;
  pathname: string;
  prefetchRoute: ReturnType<typeof useAdminShellNavigation>["prefetchRoute"];
  resolvedPendingHref: string | null;
};

export function DesktopAdminNavLink({
  handleNavClick,
  isFocusable = true,
  item,
  pathname,
  prefetchRoute,
  resolvedPendingHref,
}: NavLinkProps & { isFocusable?: boolean }) {
  const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const isPending = resolvedPendingHref === item.href && !isActive;

  // 登录后的板块只在用户悬停或聚焦时手动预载，
  // 避免页面刚打开就长期保存所有板块的旧数据。
  return (
    <Link
      aria-busy={isPending || undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex min-h-10 items-center gap-2 rounded-control-default px-3 py-2 text-sm transition-colors",
        // 选中和等待跳转时只改变颜色，不横向移动，保证整列图标与文字始终对齐。
        isActive
          ? "bg-primary text-white shadow-surface-interactive"
          : isPending
            ? "bg-surface-inset text-brand-hover shadow-surface-interactive"
            : "text-content-muted hover:bg-surface-inset hover:text-primary",
      )}
      href={item.href}
      onClick={(event) => handleNavClick(event, item.href)}
      onFocus={() => prefetchRoute(item.href)}
      onMouseEnter={() => prefetchRoute(item.href)}
      prefetch={false}
      tabIndex={isFocusable ? undefined : -1}
    >
      {isPending ? (
        <LoaderCircle className="size-[18px] shrink-0 animate-spin" />
      ) : (
        <AdminNavIcon item={item} className="size-[18px] shrink-0" />
      )}
      <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{item.label}</span>
      {item.badgeCount ? (
        <span className="min-w-5 rounded-full bg-status-danger px-1.5 py-0.5 text-center text-[11px] font-bold text-white">
          {item.badgeCount > 99 ? "99+" : item.badgeCount}
        </span>
      ) : null}
    </Link>
  );
}

export function MobileAdminNavLink({
  handleNavClick,
  isFocusable = true,
  item,
  pathname,
  prefetchRoute,
  resolvedPendingHref,
  setMobileMenuOpen,
}: NavLinkProps & {
  isFocusable?: boolean;
  setMobileMenuOpen: (value: boolean) => void;
}) {
  const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const isPending = resolvedPendingHref === item.href && !isActive;

  // 移动端没有稳定的悬停动作，点击时直接读取最新页面，
  // 避免复用长时间闲置前保存的页面内容。
  return (
    <Link
      aria-busy={isPending || undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex min-h-11 min-w-0 items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-colors",
        isActive
          ? "bg-primary text-white shadow-surface-interactive"
          : isPending
            ? "bg-surface-inset text-brand-hover"
            : "text-primary hover:bg-status-info-soft",
      )}
      href={item.href}
      onClick={(event) => {
        handleNavClick(event, item.href);
        setMobileMenuOpen(false);
      }}
      onFocus={() => prefetchRoute(item.href)}
      onMouseEnter={() => prefetchRoute(item.href)}
      prefetch={false}
      tabIndex={isFocusable ? undefined : -1}
    >
      {isPending ? (
        <LoaderCircle className="size-4 shrink-0 animate-spin" />
      ) : (
        <AdminNavIcon item={item} className="size-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{item.label}</span>
      {item.badgeCount ? (
        <span className="min-w-5 rounded-full bg-status-danger px-1.5 py-0.5 text-center text-[11px] font-bold text-white">
          {item.badgeCount > 99 ? "99+" : item.badgeCount}
        </span>
      ) : null}
    </Link>
  );
}
