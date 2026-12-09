import type { Metadata } from "next";

import { getTranslations } from "next-intl/server";

import { getWorkspaceBusinessModule } from "@/lib/workspace-business-modules";
import {
  getWorkspaceConfigByRouteSegment,
  isWorkspaceWholesaleSectionKey,
  type WorkspaceRouteConfig,
  type WorkspaceWholesaleSectionKey,
} from "@/lib/workspace-config";

import type { SectionPageProps } from "./types";

// 标题生成不读取业务记录，也不授权页面；真实准入在 Page、领域服务和数据库执行。
export async function generateWorkspaceSectionMetadata({
  params,
}: SectionPageProps): Promise<Metadata> {
  const { section, workspace } = await params;
  const config = getWorkspaceConfigByRouteSegment(workspace);

  if (!config || !getWorkspaceBusinessModule("wholesale")) {
    return {};
  }

  const wholesaleSection = getEnabledWholesaleSection(section, config);
  if (!wholesaleSection) return {};
  const t = await getTranslations("WholesaleBusiness.sections");
  return { title: t(`${wholesaleSection}.title`) };
}

function getEnabledWholesaleSection(
  section: string,
  config: WorkspaceRouteConfig,
): WorkspaceWholesaleSectionKey | null {
  if (!isWorkspaceWholesaleSectionKey(section)) {
    return null;
  }

  return config.wholesalePageVariants?.[section] ? section : null;
}
