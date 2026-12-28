import type {
  WorkspaceBusinessKey,
  WorkspaceNavSegment,
} from "@/lib/workspace-config";

export type AdminShellNavLink = {
  badgeCount?: number;
  isSystemSettings?: boolean;
  groupKey?: WorkspaceBusinessKey;
  groupLabel?: string;
  href: string;
  icon: WorkspaceNavSegment;
  label: string;
};

export type AdminShellNavGroup = {
  items: readonly AdminShellNavLink[];
  key: WorkspaceBusinessKey;
  label: string;
};

/** 展示分区不改动原有业务归属，权限和地址继续由服务端工作台配置决定。 */
export type AdminShellNavSection = {
  key: "main" | "sales" | "finance" | "documents" | "management";
  items: readonly AdminShellNavLink[];
};

export type AdminShellNavViewProps = {
  emptyGroupsLabel: string;
  hasBusiness: boolean;
  items: readonly AdminShellNavLink[];
  sections: readonly AdminShellNavSection[];
};
