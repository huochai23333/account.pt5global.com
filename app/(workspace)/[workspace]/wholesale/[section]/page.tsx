import { notFound } from "next/navigation";

import { getServerSupabaseClient } from "@/lib/supabase-server";
import { redirectToWorkspaceAccessLimited } from "@/lib/server-auth";
import {
  getCurrentWorkspaceBusinessAccess,
  workspaceBusinessAccessIncludes,
} from "@/lib/workspace-business-access";
import { getWorkspaceBusinessModule } from "@/lib/workspace-business-modules";
import {
  getWorkspaceConfigByRouteSegment,
} from "@/lib/workspace-config";

import type { SectionPageProps } from "./types";
import { renderWholesaleSectionPage } from "./wholesale-section-page";

export { generateWorkspaceSectionMetadata as generateMetadata } from "./section-metadata";

/**
 * 动态 Page 只负责路由和工作区业务访问校验。
 * 领域查询、查询参数、命名空间和 Client 选择由已注册的业务 renderer 接管。
 */
export default async function WorkspaceSectionPage({
  params,
  searchParams,
}: SectionPageProps) {
  const [{ section, workspace }, resolvedSearchParams] =
    await Promise.all([params, searchParams]);
  const config = getWorkspaceConfigByRouteSegment(workspace);

  if (!config) notFound();

  const business = "wholesale";
  const businessModule = getWorkspaceBusinessModule(business);
  if (!businessModule) notFound();

  const accessSupabase = await getServerSupabaseClient();
  const workspaceBusinessAccess =
    await getCurrentWorkspaceBusinessAccess(accessSupabase);

  if (!workspaceBusinessAccessIncludes(workspaceBusinessAccess, business)) {
    redirectToWorkspaceAccessLimited();
  }

  return renderWholesaleSectionPage({
    business,
    config,
    searchParams: resolvedSearchParams,
    section,
  });
}
