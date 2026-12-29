import { getServerAuthContext } from "@/lib/server-auth";
import { readLimitedJsonBody, RequestBodyTooLargeError } from "@/lib/server-request-body";
import { getServerSupabaseClient } from "@/lib/supabase-server";
import { isTeamError } from "@/lib/wholesale-teams";
import { getTeamView, isTeamAction, saveTeamChange } from "@/lib/wholesale-team-server";

const headers = { "Cache-Control": "private, no-store" };

function failure(code: string, status: number) {
  return Response.json({ error: code }, { headers, status });
}

async function handleTeamRequest(request: Request) {
  const write = request.method === "POST";
  try {
    const { userId, role, status } = await getServerAuthContext();
    if (!userId) return failure("team_forbidden", 401);
    if (status !== "active" || (role !== "administrator" && role !== "manager")) {
      return failure("team_forbidden", 403);
    }
    const supabase = await getServerSupabaseClient();
    if (!write) {
      const result = await getTeamView(supabase, new URL(request.url).searchParams);
      return Response.json(result, { headers });
    }
    if (
      request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return failure("team_invalid", 400);
    const input = await readLimitedJsonBody(request, 16_384);
    // 旧版表单携带的名称也要明确拒绝，避免用户误以为已改名。
    if (input && typeof input === "object" && "name" in input) return failure("team_name_fixed", 400);
    if (!isTeamAction(input)) return failure("team_invalid", 400);
    // 旧申请仅供管理员处理。成员岗位、原归属及组长是否带领其中一组由事务按最新名单核对。
    if (role === "manager" && input.action !== "move" && input.action !== "edit") {
      return failure("team_forbidden", 403);
    }
    return Response.json(await saveTeamChange(supabase, input), { headers });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return failure("team_invalid", 413);
    if (error instanceof SyntaxError) return failure("team_invalid", 400);
    const code = error instanceof Error ? error.message : "";
    if (!isTeamError(code)) return failure(write ? "team_unconfirmed" : "team_unavailable", 503);
    if (code === "team_forbidden") return failure(code, 403);
    if (code === "team_not_found") return failure(code, 404);
    if (code === "team_invalid" || code === "team_name_fixed") return failure(code, 400);
    return failure(code, 409);
  }
}

export { handleTeamRequest as GET, handleTeamRequest as POST };
