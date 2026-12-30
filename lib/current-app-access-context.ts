import type { SupabaseClient } from "@supabase/supabase-js";

import { AuthFlowError } from "./auth-failure";
import {
  normalizeAppRole,
  normalizeUserStatus,
  type UserStatus,
} from "./auth-metadata";
import type { AppRole } from "./auth-routing";

export type CurrentAppAccessContext = {
  role: AppRole | null;
  status: UserStatus | null;
};

/**
 * 从数据库读取当前账号真正生效的角色和状态。
 *
 * 管理员修改账号后，Auth 元数据可能因为网络或服务凭据问题没有及时更新。工作台跳转和权限判断
 * 必须使用数据库里的最新结果，不能在查询失败时退回旧元数据继续放行。
 */
export async function getCurrentAppAccessContext(
  supabase: SupabaseClient,
): Promise<CurrentAppAccessContext> {
  const { data, error, status } = await supabase.rpc("get_current_app_access_context");

  // PostgREST 把 HTTP 状态放在 error 同级，错误正文可能只有 JWT 错误码。
  if (status === 401) throw new AuthFlowError("invalidSession");
  if (error) {
    // 让调用页面进入现有的友好错误界面，避免把暂时的查询失败误判成客户角色。
    throw error;
  }

  const value = Array.isArray(data) ? data[0] : data;
  const accessContext = readRecord(value);
  const role = normalizeAppRole(accessContext?.role);
  // 只按数据库现职判断。已废弃的岗位要求重新登录，旧令牌的岗位不影响已调职账号。
  if (!role && typeof accessContext?.role === "string" && accessContext.role.trim()) {
    throw new AuthFlowError("invalidSession");
  }

  return {
    role,
    status: normalizeUserStatus(accessContext?.status),
  };
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}
