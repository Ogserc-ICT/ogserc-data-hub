import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Asked by the browser's idle timer (IdleLogout.tsx) while the user is active, so typing or reading without loading a page
 * still counts. The middleware does the work: it pushes the idle deadline back, or answers 401 once the session has ended.
 */
export async function GET() {
  const me = await currentUser();
  return new Response(null, { status: me ? 204 : 401, headers: { "cache-control": "no-store" } });
}
