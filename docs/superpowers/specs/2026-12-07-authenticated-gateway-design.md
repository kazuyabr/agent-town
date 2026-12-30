# Authenticated Agent Town and Gateway Design

## Intent

Provide a usable login boundary for Agent Town and ensure each signed-in
customer's gateway credentials and gateway connection are resolved on the
server. This supports the product goal of separating customers while keeping
the current custom server, SQLite database, and pixel-office experience.

## Goals

- Show login and registration before mounting the city/game experience.
- Restore the current user from the existing session endpoint, and provide
  logout.
- Scope browser-persisted company/office state by authenticated user so
  signing out and into another account in the same browser does not reuse the
  previous account's local state.
- Require a valid session for gateway configuration, gateway tests, and
  `/api/gateway` WebSocket upgrades.
- Route the browser only through the same-origin WebSocket proxy. Resolve a
  user's configured external gateway and decrypt its token server-side;
  otherwise use the configured local OpenClaw gateway.
- Preserve an existing encrypted token when an external URL is updated with a
  blank or omitted token.
- Make gateway testing follow OpenClaw's `connect.challenge` → `connect` →
  `hello-ok` handshake, and only report success after an authenticated
  handshake succeeds.
- Validate request bodies and return explicit client errors.

## Non-goals

- Migrating to Auth.js; the current app has a custom HTTP server and existing
  SQLite-backed sessions.
- Creating an isolated OpenClaw agent/workspace for each local customer. That
  remains the next product phase; the local gateway is currently shared.
- Password reset, email verification, invitations, billing, or admin UI.
- Changing how external OpenClaw installations manage their own agents.

## Constraints and current state

- `lib/auth.ts` provides bcrypt password checks, opaque server-side sessions,
  and cookie lookup. Login, registration, logout, and session API handlers
  already exist, but the game UI does not currently use them.
- `lib/store.ts` and `lib/persistence.ts` save company/office state to
  localStorage using the Town slug only.
- `ConnectionPanel` currently stores gateway tokens in localStorage and can
  connect directly to a user-provided gateway URL.
- `lib/ws-proxy.ts` and its production `.mjs` counterpart currently use a
  process-wide gateway URL/token and do not authenticate upgrade requests.
- External configuration is stored on the user's `isExternal` Town row with
  an encrypted token.

## Approaches considered

1. **Integrate the existing custom session system (selected).** Add a
   pixel-styled login/register gate and logout, namespace browser state by
   user ID, and make the same-origin server proxy resolve the authenticated
   user's configured gateway. This fits the existing database and custom
   server without a session migration.
2. **Migrate to Auth.js v5.** It is present as a dependency but not wired in.
   This adds migration and custom-server compatibility work without advancing
   the gateway isolation requirement.
3. **Protect APIs only.** This leaves no way for a customer to sign in from
   the app and makes the existing connection UI unusable; it does not meet the
   chosen authenticated-access policy.

## Design

- Add a client-side auth gate around the current page. It checks
  `/api/auth/session`, presents login/register forms when unauthenticated, and
  exposes logout and the signed-in account when authenticated. Registration
  remains open as currently implemented.
- Mount the city and Studio provider only after authentication. Pass the
  account ID into client persistence scoping so Town data cannot be reused
  across accounts in one browser profile.
- Make all browser gateway connections use the internal same-origin
  `/api/gateway` endpoint. The upgrade handler checks the origin and session,
  resolves the user's external gateway settings when present, and injects the
  server-held token into the OpenClaw connect frame. If no external config
  exists, it uses the local gateway settings. Do not accept client-selected
  upstream URLs or tokens on the WebSocket endpoint.
- Make the test endpoint test the gateway resolved for the authenticated
  user, not arbitrary request-body destinations. It completes the real
  challenge/handshake and closes sockets and timers on every outcome.
- Keep secrets out of GET responses and browser storage. Blank or omitted
  token updates preserve the stored encrypted token; explicit removal clears
  the config.
- Apply the same behavior in development and production proxy entry points.

## Builder decisions

- Keep current app styling and forms in the existing pixel HUD visual
  language.
- Keep explicit validation and error messages in the current API response
  style unless an existing shared helper is identified.
- Retain existing local auto-connect behavior, but route it through the
  authenticated same-origin proxy.

## Acceptance checks

- Unauthenticated users see only login/register and cannot open gateway
  config/test APIs or the gateway WebSocket.
- A signed-in user can connect to the local gateway through the proxy.
- An external gateway config and its token are selected only for its owner;
  tokens never appear in browser storage or API responses.
- Gateway tests reject an invalid token and succeed only after `hello-ok`.
- Signing out and switching account does not restore the former account's
  persisted Town state.
- Existing focused auth tests, relevant new gateway tests, typecheck, and
  lint pass; each phase is committed and tagged before moving to the next.
