import type { AppRole } from "./auth-routing";
import { isWholesaleSalesRole } from "./sales-staff-roles.ts";

/**
 * 批发业务的角色能力必须集中维护。
 *
 * 初学者容易把“页面能打开”“能修改业务数据”“拥有管理员权限”混在一起。
 * 这里把三类能力拆成明确的布尔值，页面只读取能力，不再自行拼接角色判断；
 * 数据库仍会执行最终权限校验，避免用户绕过页面按钮直接调用接口。
 */
export type WholesaleRoleCapabilities = {
  canAllocateSettlementRelease: boolean;
  canAssignSalesUser: boolean;
  canMaintainCustomerRecords: boolean;
  canLinkCustomerAccount: boolean;
  canManageEveryOrder: boolean;
  canManageInventoryCredit: boolean;
  canManageInventoryOrders: boolean;
  canManageLogistics: boolean;
  canPublishSettlementRelease: boolean;
  canReadFullBackoffice: boolean;
  canReadFullDirectory: boolean;
  canSettleCommission: boolean;
  usesPersonalCommissionScope: boolean;
  usesWholesaleSalesScope: boolean;
};

export function getWholesaleRoleCapabilities(
  role: AppRole | null,
): WholesaleRoleCapabilities {
  const isAdministrator = role === "administrator";
  const isSales = isWholesaleSalesRole(role);
  const isWholesaleCollaborator = isSales || role === "finance";

  return {
    canAllocateSettlementRelease:
      isAdministrator || isWholesaleCollaborator,
    canAssignSalesUser: isAdministrator || isWholesaleCollaborator,
    // 档案写入仅限管理员和销售岗位。账号关联走独立的数据库权限，财务也能操作。
    canMaintainCustomerRecords: isAdministrator || isSales,
    canLinkCustomerAccount: isAdministrator || isWholesaleCollaborator,
    canManageEveryOrder: isAdministrator || isWholesaleCollaborator,
    canManageInventoryCredit: isAdministrator || isWholesaleCollaborator,
    canManageInventoryOrders: isAdministrator || isWholesaleCollaborator,
    canManageLogistics: isAdministrator || isWholesaleCollaborator,
    canPublishSettlementRelease:
      isAdministrator || role === "finance",
    // 业务组长不继承旧经理的全员提成读取范围，个人收益只按受益人筛选。
    canReadFullBackoffice: isAdministrator || role === "operator",
    canReadFullDirectory:
      isAdministrator ||
      role === "operator" ||
      role === "recruiter" ||
      isWholesaleCollaborator,
    canSettleCommission: isAdministrator,
    // 财务和销售岗位可跨账号协作，个人提成仍只展示本人收益。
    usesPersonalCommissionScope: isWholesaleCollaborator,
    usesWholesaleSalesScope: isWholesaleCollaborator,
  };
}

/** 财务、业务员和业务组长共同承担批发日常协作，管理员专属能力单独判断。 */
export function canCollaborateAcrossWholesale(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).usesWholesaleSalesScope;
}

/** 批发客户、推荐关系和人员名称的完整读取范围。 */
export function canReadFullWholesaleDirectory(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).canReadFullDirectory;
}

/** 批发后台统计的完整读取范围，销售岗位的个人提成另行筛选。 */
export function canReadFullWholesaleBackoffice(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).canReadFullBackoffice;
}

/** 财务、业务员和业务组长都采用批发协作查询范围。 */
export function canUseWholesaleSalesScope(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).usesWholesaleSalesScope;
}

/** 管理员、财务和销售岗位都能处理任意业务员名下的订单。 */
export function canManageEveryWholesaleOrder(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).canManageEveryOrder;
}

/** 管理员、财务和销售岗位可在具备批发权限的业务员与业务组长之间转派订单。 */
export function canAssignWholesaleSalesUser(role: AppRole | null) {
  return getWholesaleRoleCapabilities(role).canAssignSalesUser;
}
