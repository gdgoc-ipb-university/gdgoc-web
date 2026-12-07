# 0023. Dashboard roles are kept in the database as sets of permissions from a catalog in code

- Status: Accepted
- Date: 2026-12-07
- Links: #696 (E18), #697–#702

## Context

Dashboard access had three fixed roles: owners (verified emails in `APPRECIATION_ADMIN_EMAILS`), admins (`memberProfiles.role`, set by an owner) and members. Every staff function checked `requireStaff`, which opens all staff pages and their personal data at once. Each time one more area needed a few more people, it got a boolean on `memberProfiles` with its own setter, switch, access-log value and sidebar rule: Apresiasi review, the Tech Support queue (#92), Tech League documents (#520) and Moderator Discord (#690). Two tag rules sat beside them: a staff-confirmed Core Team or BoD tag in Media & Creative reviews Apresiasi, and in Technical handles Tech Support.

Members include SMA and SMK students under 18, so opening one page should not mean opening every member's data. Aldio (Web Tech) asked on 7 December 2026 for roles that staff create and edit on a dashboard page, each a set of permissions, with every page and server function checking one.

The options were: keep adding booleans; a fixed list of roles in code; or roles in the database built from permissions in code. Only the last lets the chapter shape access without a release, and keeps what the server checks reviewable in code.

## Decision

- **Permissions are a catalog in code**, `src/lib/permissions.ts`: one key per capability the server checks, such as `members.view`, `league.documents.review` or `roles.manage`, grouped for the Peran page. Viewing personal data and managing it are separate keys. A key that is useless alone brings the keys it needs.
- **Roles are data**: `roles` (name, description, permission keys, an optional tag rule, a system key on seeded roles) and `roleAssignments` (member, role, who gave it, when). A member holds the union of their roles, plus every role whose tag rule matches their confirmed Core Team or BoD tag, while their account is active and onboarded.
- **Owners stay env-based superusers.** They hold every key, are never stored in a table, and can't be deactivated, so no change to roles can lock the chapter out.
- **One check.** Staff functions call `requirePermission(ctx, key)`, denied by default. Self-service functions keep `requireMember`. A test lists every public Convex function and fails when one is neither and not on the reviewed list of public, participant and bot functions. Tech League participant checks and per-object grants (door helpers, assignment reviewers, cohort mentors) stay as they are.
- **No escalation.**
  - Only holders of `roles.manage` create, edit, delete, give or take roles.
  - Nobody adds or removes a permission they don't hold, or gives or takes a role whose permissions they don't all hold. Setting a tag rule, or confirming a tag that brings a tag role, counts as giving it.
  - No change may leave nobody able to manage roles, and nobody takes `roles.manage` away from themselves.
  - Accounts holding `members.manage`, `members.delete` or `roles.manage` change other people's access, so only owners deactivate, correct, block or delete them. Before roles, admins held exactly the first of these, so this is the old "only owners manage admins" rule.
  - Every role change and assignment is logged in the access log.
- **Migration with zero lost access.** Seven system roles reproduce the old access: Admin, Peninjau Apresiasi, Pengelola Tech Support, Peninjau Dokumen Tech League, Moderator Discord, and the two tag rules. `access:seedRoles` creates them and maps the old grants to assignments, and the old setters write both until they go. `access:previewRoles` compares every account's permissions under the old rules with the new ones; it must report no differences before any check switches. The old fields go last, unset by a migration before the schema drops them.
- **Checks stay cheap.** Owners short-circuit. Otherwise a check reads the profile (already read), the member's assignments by index, each assigned role by id, and, only for a confirmed Core Team or BoD tag, that division's tag roles by index. There are at most 50 roles.

## Consequences

- A new kind of staff work is a new key in the catalog and a `requirePermission` call; who gets it is decided on the Peran page, without a release.
- The catalog is the list a reviewer reads to know what any role can reach. Keys are stored as strings and normalised against the catalog on every save, so a retired key disappears from roles on their next save, and the checks ignore it at once.
- Editing a role changes access for everyone holding it at once. The access log keeps each change with what was added or removed.
- Owners remain the only way to manage roles until someone is given `roles.manage`. Giving it is itself limited to what the giver holds.
- Per-object grants are not roles: a door helper, an assignment's reviewer or a cohort's mentor is still set on that gathering, assignment or cohort.
- Until step 6 of #696 (#702), the old booleans and `role` were written beside the assignments, so the preview could compare them. #702 stopped writing and reading them, cleared them (`access:unsetOldGrants`) and dropped them from the schema.
