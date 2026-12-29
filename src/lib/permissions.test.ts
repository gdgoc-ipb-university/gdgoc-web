import { describe, expect, it } from "vitest";
import { divisions } from "gdgoc-api/packages/shared/src/lib/onboarding";
import {
  adminPermissions, isPermission, normalizePermissions, permissionCatalog, permissionGroups, permissions, permissionsIn, protectedPermissions,
  roleLimits, systemRoles, type Permission,
} from "gdgoc-api/packages/shared/src/lib/permissions";

describe("permission catalog (#696)", () => {
  it("has the keys the epic lists, each in a known group with a label and a description", () => {
    expect(permissions).toEqual([
      "members.view", "members.manage", "members.export", "members.delete", "members.oprec",
      "roles.manage", "accessLog.view", "impersonate.view",
      "assignments.manage", "assignments.review", "programs.view", "programs.manage",
      "gatherings.manage", "cards.manage",
      "appreciations.review",
      "techSupport.handle",
      "league.view", "league.manage", "league.documents.review", "league.withdrawals.review",
      "gogo.manage", "gogo.teachers.manage", "gogo.dms", "discord.resync",
      "games.moderate",
    ]);
    const groups = permissionGroups.map((group) => group.key);
    for (const permission of permissions) {
      const entry = permissionCatalog[permission];
      expect(groups).toContain(entry.group);
      expect(entry.label.trim()).not.toBe("");
      expect(entry.description.trim()).not.toBe("");
    }
  });

  it("lists every group in catalog order, none of them empty", () => {
    expect(permissionGroups.flatMap((group) => permissionsIn(group.key))).toEqual(permissions);
    for (const group of permissionGroups) expect(permissionsIn(group.key).length).toBeGreaterThan(0);
  });

  it("has unique labels, and requirements that are other keys", () => {
    const labels = permissions.map((permission) => permissionCatalog[permission].label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const permission of permissions) {
      for (const required of (permissionCatalog[permission] as { requires?: readonly string[] }).requires ?? []) {
        expect(isPermission(required)).toBe(true);
        expect(required).not.toBe(permission);
      }
    }
  });

  it("separates viewing personal data from managing it", () => {
    expect(permissionCatalog["members.view"]).toMatchObject({ personalData: true });
    expect(permissionCatalog["members.manage"]).toMatchObject({ requires: ["members.view"] });
    expect(permissionCatalog["programs.manage"]).toMatchObject({ requires: ["programs.view"] });
    expect(permissionCatalog["league.manage"]).toMatchObject({ requires: ["league.view"] });
  });
});

describe("normalizePermissions", () => {
  it("drops unknown keys and duplicates, adds requirements, and keeps catalog order", () => {
    expect(normalizePermissions(["league.manage", "nope", "members.manage", "league.manage", "gogo.teachers.manage"]))
      .toEqual(["members.view", "members.manage", "league.view", "league.manage", "gogo.manage", "gogo.teachers.manage"]);
    expect(normalizePermissions([])).toEqual([]);
  });

  it("is idempotent", () => {
    const once = normalizePermissions(["discord.resync", "members.export", "programs.manage"]);
    expect(normalizePermissions(once)).toEqual(once);
  });
});

describe("system roles", () => {
  it("are already normalised, with unique keys and names inside the limits", () => {
    for (const role of systemRoles) {
      expect(normalizePermissions(role.permissions)).toEqual(role.permissions);
      expect(role.name.length).toBeLessThanOrEqual(roleLimits.name);
      expect(role.description.length).toBeLessThanOrEqual(roleLimits.description);
    }
    expect(new Set(systemRoles.map((role) => role.system)).size).toBe(systemRoles.length);
    expect(new Set(systemRoles.map((role) => role.name)).size).toBe(systemRoles.length);
  });

  it("give admins every staff key but the owner-only ones, Gogo's teachers and its DMs", () => {
    const ownerOnly: Permission[] = ["members.export", "members.delete", "members.oprec", "roles.manage", "accessLog.view", "impersonate.view", "discord.resync"];
    expect(new Set([...adminPermissions, ...ownerOnly, "gogo.teachers.manage", "gogo.dms"])).toEqual(new Set(permissions));
    expect(systemRoles.flatMap((role) => role.permissions).filter((permission) => ownerOnly.includes(permission))).toEqual([]);
  });

  it("open Gogo's DMs to Moderator Discord only (#929)", () => {
    expect(permissionCatalog["gogo.dms"]).toMatchObject({ personalData: true });
    expect(systemRoles.filter((role) => (role.permissions as readonly Permission[]).includes("gogo.dms")).map((role) => role.system)).toEqual(["gogoModerator"]);
  });

  it("reproduce the two tag rules for real divisions", () => {
    const tagged = systemRoles.filter((role) => "tagDivision" in role);
    expect(tagged.map((role) => [role.tagDivision, role.permissions])).toEqual([
      ["Media & Creative", ["appreciations.review"]],
      ["Technical", ["techSupport.handle"]],
    ]);
    for (const role of tagged) expect(divisions).toContain(role.tagDivision);
  });

  it("protect the accounts that change other people's access, which admins held only members.manage of", () => {
    expect(protectedPermissions).toEqual(["members.manage", "members.delete", "roles.manage"]);
    expect(adminPermissions.filter((permission) => protectedPermissions.includes(permission))).toEqual(["members.manage"]);
  });
});
