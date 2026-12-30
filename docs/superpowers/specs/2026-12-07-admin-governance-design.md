# Agent Town Admin Governance Design

## Intent

Give Agent Town operators a safe, auditable way to manage global
administrators, customer capabilities, plans, and staged feature releases.
This is the governance foundation for later shared-company and RPG features;
it does not change or administer the OpenClaw backend.

## Goals

- Provide a dedicated Admin page, separate from the game HUD.
- Allow only an existing global Admin to grant or revoke global Admin access.
- Prevent removing or demoting the last global Admin.
- Let Admins manage database-backed plans and the features and limits they
  include.
- Let Admins grant temporary, scoped customer exceptions with a reason,
  expiry, and audit history.
- Support staged availability: internal preview, selected-account beta, then
  public release. A release stage never bypasses the customer's plan
  entitlement.
- Enforce all permissions and resolved entitlements on the server, not only
  by hiding UI.
- Preserve existing user, session, town, and avatar data during migration.

## Non-goals

- Real subscriptions, checkout, billing-provider integration, or automatic
  payment collection.
- Game coins, cosmetic purchases, CEO or sector levels, office editing,
  marketplace, or custom feature pilots.
- In-world Admin visits, invitations, or briefing requests. These follow as a
  separate product phase.
- Changing or administering OpenClaw agents, credentials, or backend.
- Publishing database contents, passwords, or secrets in documentation.

## Constraints and current state

- Authentication is custom and SQLite-backed. `lib/auth.ts` returns
  `SessionUser` with `role: "user" | "admin"`; the current code has no shared
  Admin route guard.
- `lib/db/schema.ts` contains users, sessions, towns, crew profiles, task
  history, avatars, and chat messages. There is no account/organization,
  plan, entitlement, feature rollout, or audit-log table.
- Town ownership and customer data are currently scoped by `userId`.
- Admin and CEO demo accounts are seeded by `npm run seed`; the README's
  permission note says Admin management is not implemented beyond the role
  flag.
- The project uses a custom server and SQLite. Schema changes must migrate
  existing databases without losing customer data.
- The worktree already contains unrelated and earlier uncommitted changes,
  including `tsconfig.json`; those are not part of this design's
  implementation scope and must not be swept into its commits.

## Approaches considered

1. **Governance foundation first (selected).** Build Admin authorization,
   plan/feature management, temporary account exceptions, staged rollout,
   audit history, and a dedicated console. Defer in-world support and game
   economy. This establishes access control before broader product features.
2. **World-support vertical slice.** Build the Admin console alongside
   invitations, avatar visits, and customer briefings. This demonstrates
   human support sooner, but joins social permissions and governance into a
   larger first release.
3. **Full immersive economy.** Deliver governance, progression, coins,
   catalog, and custom items together. This gives a broad product demo but
   increases migration and policy risk and makes acceptance harder to isolate.

The user selected approach 1 because plans and permission enforcement should
be validated before exposing economy or other customer-facing capabilities.

## Product decisions

- Global Admin access is distinct from customer/CEO capabilities. Only an
  existing global Admin may grant or revoke it; the final Admin cannot be
  removed.
- Admin controls live in a dedicated page, not in the in-world HUD.
- Plans and entitlements are stored in the database and managed by Admins.
- Exceptions are temporary, scoped to specific capabilities, justified, and
  auditable.
- Feature availability progresses from internal preview to selected-account
  beta to public. Plan entitlements remain effective at every stage.
- Plans control product capabilities and limits. Game coins, when introduced,
  buy cosmetics only; they do not replace subscription entitlements.
- Real checkout and subscription billing are not part of this first phase.
- Admin may still enter the game as an avatar later, but a private-company
  visit requires CEO invitation and acceptance.
- Future CEO progression uses verifiable business milestones; CEO level
  aggregates active-sector progress, while capabilities remain capped by the
  plan. These progression decisions are recorded for later phases, not
  implemented here.

## Design

### Admin authorization

- Add a shared server-side guard for authenticated global Admin operations.
- Every Admin API rechecks the caller's current role from the database.
  Client-side routing is for navigation only and is never the authorization
  boundary.
- A regular customer cannot manage global roles, plans, rollout, or exceptions
  by changing a URL or request body.
- Role changes and last-Admin protection must be atomic so concurrent
  requests cannot remove the final Admin.

### Plans, features, and account exceptions

- Admins can create, edit, and deactivate plans and configure supported
  feature entitlements and numeric limits.
- Existing plan definitions and audit history are retained; plans referenced
  by customers are deactivated rather than hard-deleted.
- Resolve a customer's effective capability from plan entitlement, rollout
  availability, and any active exception. An exception is scoped and expires
  automatically based on its expiry timestamp.
- Resolve customer entitlements against the account's assigned plan, not an
  individual user's global role or local browser state.
- Admin APIs validate allowed fields and values; they never accept arbitrary
  database properties or return password hashes, gateway credentials, or
  other secrets.
- Record each privileged mutation with the actor, target, action, reason when
  required, timestamp, and before/after values limited to non-secret
  governance data. The mutation and its audit row are committed atomically.

### Feature rollout

- `internal` is available only to global Admins and explicitly designated
  internal testers.
- `beta` is available only to selected customer accounts and only when their
  plan or a valid temporary exception grants the capability.
- `public` makes a capability eligible for all accounts, but the plan still
  determines which accounts are entitled to use it.
- Admin can change rollout stage and beta allow-list through the dedicated
  console. Changes are auditable and take effect on the server.

### Account scope and migration

Governance is customer-account scoped. Introduce customer accounts and
user-to-account memberships in this phase rather than using users as the
long-term entitlement owner. Each existing user receives a personal account
and an owner/CEO membership; existing towns are associated with that account
without changing their user-visible ownership or access. The model must allow
multiple members per account and a user to join multiple accounts later.
Global Admin remains a property of the user and is independent of company
membership. Invitation and membership-management UX are outside this phase.

Existing accounts are assigned a default plan whose entitlements preserve
current product access; features not yet released are not granted by that
compatibility plan.

Temporary exceptions grant capabilities only. They do not bypass the feature
rollout stage and do not alter numeric plan limits. Beta and internal tester
allow-lists are scoped per feature.

Deactivating a plan prevents new assignments but does not silently revoke
existing assignments. An Admin must explicitly change an existing account's
plan to change its effective entitlements. Admins can assign and change plans
for customer accounts through the console.

### Admin experience

- Provide a dedicated Admin console with separate sections for customers,
  global Admin access, plans, feature rollout, temporary exceptions, and
  audit history.
- Keep the game HUD available for normal users and do not place global
  management controls over the game UI.
- Show the effective plan, entitlements, rollout status, and active
  exceptions for a customer without exposing secrets.
- Make irreversible or high-impact actions explicit and confirm them before
  saving; preserve an audit trail rather than offering destructive deletion.

## Acceptance criteria

- A regular signed-in customer is denied from every Admin API and cannot
  reach management data through direct requests.
- An Admin can grant/revoke Admin status, but concurrent demotion attempts
  cannot leave the system without a global Admin.
- Admin can create, update, and deactivate a plan and manage its features and
  limits; deactivation preserves history and existing references.
- Internal, beta, and public rollout states are enforced server-side and
  combine correctly with plan entitlements.
- A temporary exception grants only its configured capability, applies only
  to its target customer, expires at the stored time, requires a reason, and
  is auditable.
- Failed/invalid writes do not leave partial governance changes or audit
  records; successful privileged changes have corresponding audit records.
- Admin console is separate from the HUD and does not obstruct game controls.
- Existing accounts, sessions, towns, and avatars remain intact after
  migrations; existing users receive one account without losing town access.
- No OpenClaw backend changes are required.
- Focused authorization, migration, entitlement, audit, and concurrency tests,
  plus typecheck and lint, pass before this phase is considered complete.

## Builder decisions

- Reuse the current custom session and SQLite access patterns unless a
  technical constraint discovered during implementation requires a change.
- Choose stable feature keys and plan/exception constraints based on existing
  product capabilities; do not make the feature catalog dynamically execute
  arbitrary code.
- Use explicit database transactions and constraints for privilege, plan,
  exception, rollout, and audit mutations.
- Follow existing API response and validation conventions, correcting only
  issues directly related to these new endpoints.
