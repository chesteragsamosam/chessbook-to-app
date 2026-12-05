import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { linkIdentity, userForIdentity } from "@/lib/auth/accounts";
import { takeFlow } from "@/lib/auth/flow";
import type { Identity } from "@/lib/auth/identity";
import { fetchIdentity, isOAuthProvider, oauthConfig } from "@/lib/auth/oauth";
import { currentUser, startSession } from "@/lib/auth/session";

/** GET /auth/<provider>/callback?code=…&state=…: back from Lichess or Google. */
export async function GET(request: NextRequest, ctx: RouteContext<"/auth/[provider]/callback">) {
  const { provider } = await ctx.params;
  if (!isOAuthProvider(provider)) return new Response("Not found", { status: 404 });
  const q = request.nextUrl.searchParams;
  const flow = await takeFlow();
  // No flow, another provider's, or a state that doesn't match: not a sign-in this browser started.
  if (!flow || flow.provider !== provider || q.get("state") !== flow.state) redirect("/signin?error=expired");

  const back = (error: string) =>
    flow.link ? `/settings?error=${error}&provider=${provider}` : `/signin?error=${error}&next=${encodeURIComponent(flow.next)}`;
  const code = q.get("code");
  const cfg = oauthConfig(provider);
  if (!code || !cfg) redirect(back(q.get("error") === "access_denied" ? "cancelled" : "failed"));

  let identity: Identity;
  try {
    identity = await fetchIdentity(provider, cfg, { redirectUri: `${request.nextUrl.origin}/auth/${provider}/callback`, state: flow.state, verifier: flow.verifier }, code);
  } catch (e) {
    console.error(`${provider} sign-in failed:`, e);
    redirect(back("failed"));
  }

  if (flow.link) {
    const user = await currentUser();
    if (!user) redirect("/signin?next=/settings");
    const result = await linkIdentity(user.id, identity);
    redirect(result === "linked" || result === "already" ? `/settings?linked=${provider}` : back(result));
  }

  const user = await userForIdentity(identity);
  await startSession(user.id);
  redirect(flow.next);
}
