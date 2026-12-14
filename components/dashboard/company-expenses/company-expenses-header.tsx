"use client";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DashboardSectionHeader } from "../dashboard-section-header";

/** 公司费用页头只负责展示页面身份和创建入口，不承载筛选或表单状态。 */
export function CompanyExpensesHeaderSection({
  copy,
  onCreate,
  children,
}: {
  copy: { create: string; title: string };
  children: React.ReactNode;
  onCreate: () => void;
}) {
  return (
    <DashboardSectionHeader
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="default" onClick={onCreate}>
            <Plus className="size-4" />
            {copy.create}
          </Button>
          {children}
        </div>
      }
      presentation="work"
      title={copy.title}
    />
  );
}
