export type AppRole =
  | "administrator"
  | "operator"
  | "manager"
  | "salesman"
  | "finance"
  | "client";

const WORKSPACE_BASE_PATH_BY_ROLE = {
  administrator: "/admin",
  manager: "/manager",
  salesman: "/salesman",
  operator: "/operator",
  finance: "/finance",
  client: "/client",
} as const satisfies Record<AppRole, string>;

export type WorkspaceBasePath = (typeof WORKSPACE_BASE_PATH_BY_ROLE)[AppRole];

export const WORKSPACE_BASE_PATHS = [
  "/admin",
  "/manager",
  "/salesman",
  "/operator",
  "/finance",
  "/client",
] as const satisfies readonly WorkspaceBasePath[];

const WORKSPACE_ACCESS_BY_ROLE = {
  administrator: ["/admin"],
  manager: ["/manager"],
  salesman: ["/salesman"],
  operator: ["/operator"],
  finance: ["/finance"],
  client: ["/client"],
} as const satisfies Record<AppRole, readonly WorkspaceBasePath[]>;

export function getDefaultWorkspaceBasePath(role: AppRole | null): WorkspaceBasePath {
  if (!role || !Object.hasOwn(WORKSPACE_BASE_PATH_BY_ROLE, role)) {
    throw new Error("workspace_role_unavailable");
  }

  return WORKSPACE_BASE_PATH_BY_ROLE[role];
}

export function getAllowedWorkspaceBasePaths(
  role: AppRole | null,
): readonly WorkspaceBasePath[] {
  return role && Object.hasOwn(WORKSPACE_ACCESS_BY_ROLE, role) ? WORKSPACE_ACCESS_BY_ROLE[role] : [];
}

export function canAccessWorkspaceBasePath(
  role: AppRole | null,
  basePath: string,
): boolean {
  return getAllowedWorkspaceBasePaths(role).some(
    (allowedBasePath) => allowedBasePath === basePath,
  );
}

export function getWorkspaceBasePath(pathname: string): WorkspaceBasePath | null {
  for (const basePath of WORKSPACE_BASE_PATHS) {
    if (pathname === basePath || pathname.startsWith(`${basePath}/`)) {
      return basePath;
    }
  }

  return null;
}

export function getDefaultSignedInPathForRole(role: AppRole | null) {
  return `${getDefaultWorkspaceBasePath(role)}/home`;
}
