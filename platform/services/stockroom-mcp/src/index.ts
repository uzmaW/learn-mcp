import { createMcpHandler } from "@modelcontextprotocol/server";

import {
  HttpError,
  authenticatePrincipal,
  errorResponse,
  unauthorizedResponse,
} from "./auth";
import { me, signIn, signOut, signUp } from "./auth-routes";
import { createStockroomServer } from "./mcp";
import type { AppEnv } from "./types";
import { hostedUiPage, hostedWidgetPage } from "./ui";
import { handleQueue } from "./queue";
import { metricsPayload } from "./features/observability";
import { dashboardPayload } from "./features/dashboard";
import { handleRest } from "./rest";
import { applySecurityHeaders } from "./features/security";
import { corsConfig, preflightResponse, withCors } from "./cors";
import type { WidgetName } from "./types";

export { UserState, CompanyMeter } from "./durable";
export { SalesReportWorkflow } from "./workflow";

async function jsonRoute(
  request: Request,
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    return errorResponse(error);
  }
}

export default {
  async fetch(request: Request, env: AppEnv): Promise<Response> {
    const url = new URL(request.url);
    const cors = corsConfig(env.ALLOWED_ORIGINS);
    const respond = (response: Response): Response =>
      withCors(applySecurityHeaders(response), request, cors);

    if (request.method === "OPTIONS") {
      return withCors(preflightResponse(request, cors), request, cors);
    }

    if (url.pathname === "/health") {
      return respond(
        Response.json({
          ok: true,
          service: "stockroom-mcp",
          issuer: env.OAUTH_ISSUER ?? null,
          now: new Date().toISOString(),
        }),
      );
    }

    if (url.pathname === "/") {
      return respond(
        Response.json({
          service: "stockroom-sales",
          mcp: "/mcp",
          auth: "/api/auth/sign-in",
          ui: "/ui/dashboard",
          now: new Date().toISOString(),
        }),
      );
    }

    if (url.pathname === "/.well-known/oauth-protected-resource") {
      const resource = env.AUTH_AUDIENCE ?? `${url.origin}/mcp`;
      const metadata: Record<string, unknown> = {
        resource,
        bearer_methods_supported: ["header"],
        scopes_supported: ["openid", "profile", "email", "offline_access", "mcp:tools"],
      };
      if (env.AUTH_IDENTITY_URL) {
        try {
          metadata.authorization_servers = [new URL(env.AUTH_IDENTITY_URL).origin];
        } catch {
          // Leave the field out when the URL is malformed.
        }
      }
      return respond(Response.json(metadata));
    }

    if (url.pathname === "/api/auth/sign-up" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signUp(request, env)));
    }
    if (url.pathname === "/api/auth/sign-in" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signIn(request, env)));
    }
    if (url.pathname === "/api/auth/sign-out" && request.method === "POST") {
      return respond(await jsonRoute(request, () => signOut(request, env)));
    }
    if (url.pathname === "/api/auth/me") {
      return respond(await jsonRoute(request, () => me(request, env)));
    }

    if (url.pathname === "/ui/dashboard" || url.pathname === "/ui") {
      return respond(hostedUiPage());
    }
    if (url.pathname.startsWith("/ui/widget/")) {
      return respond(
        hostedWidgetPage((url.pathname.split("/").pop() ?? "dashboard") as WidgetName),
      );
    }

    if (url.pathname === "/dashboard") {
      try {
        return respond(Response.json(await dashboardPayload(env, request)));
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
    }

    if (url.pathname === "/metrics") {
      try {
        return respond(Response.json(await metricsPayload(env, request)));
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
    }

    if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/auth/")) {
      return respond(await handleRest(request, env));
    }

    if (url.pathname === "/mcp" || url.pathname.startsWith("/mcp/")) {
      let identity;
      try {
        identity = await authenticatePrincipal(request, env);
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return respond(unauthorizedResponse(request, env));
        }
        return respond(errorResponse(error));
      }
      const handler = createMcpHandler(() => createStockroomServer(env, identity));
      return respond(
        await handler.fetch(request, {
          authInfo: {
            token: request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "",
            clientId: identity.clientId,
            scopes: identity.scopes,
            expiresAt: identity.expiresAt,
            resource: new URL(env.AUTH_AUDIENCE ?? `${url.origin}/mcp`),
            extra: {
              userId: identity.userId,
              companyId: identity.companyId,
              role: identity.role,
            },
          },
        }),
      );
    }

    return respond(new Response("Not found", { status: 404 }));
  },

  async queue(batch: MessageBatch<unknown>, env: AppEnv): Promise<void> {
    await handleQueue(batch, env);
  },
};
