"use client";

import { useState } from "react";

import { signOutCurrentBrowserSession } from "@/lib/browser-auth-session";
import { getBrowserSupabaseClient } from "@/lib/supabase";

/** 各端只从账号菜单退出；切换账号也要知道退出是否正在进行。 */
export function useAdminShellLogout() {
  const supabase = getBrowserSupabaseClient();
  const [logoutPending, setLogoutPending] = useState(false);

  const handleLogout = () => {
    if (logoutPending) return;
    setLogoutPending(true);
    signOutCurrentBrowserSession(supabase);
  };

  return { handleLogout, logoutPending };
}
