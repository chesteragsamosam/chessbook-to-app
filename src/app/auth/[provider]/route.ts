import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { saveFlow } from "@/lib/auth/flow";
import { safeNext } from "@/lib/auth/identity";
import { authorizeUrl, isOAuthProvider, oauthConfig, randomToken } from "@/lib/auth/oauth";

/**
 * GET /auth/lichess|google[?next=/path][&link=1]: off to the provider to sign in (or, with link=1, to add
 * it to the signed-in account). The provider sends the browser back to /auth/<provider>/callback.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/auth/[provider]">) {
  const { provider } = await ctx.params;
  if (!isOAuthProvider(provider)) return new Response("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const link = q.get("link") === "1";
  const next = safeNext(q.get("next"), link ? "/settings" : "/");
  const cfg = oauthConfig(provider);
  if (!cfg) redirect(link ? "/settings?error=unavailable" : `/signin?error=unavailable&next=${encodeURIComponent(next)}`);

  const flow = { redirectUri: `${request.nextUrl.origin}/auth/${provider}/callback`, state: randomToken(), verifier: randomToken(48) };
  await saveFlow({ provider, state: flow.state, verifier: flow.verifier, next, link });
  redirect(authorizeUrl(provider, cfg, flow));
}
