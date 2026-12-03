import test from "node:test";
import assert from "node:assert/strict";
import { resolveTenant, tenantErrorBody } from "../src/lib/tenant-session.mjs";

test("a legacy bearer token keeps its own tenant", () => {
  const verdict = resolveTenant({
    legacy: { userId: "u1", email: "a@example.test", role: "manager", companyId: "c1" },
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.tenant.companyId, "c1");
  assert.equal(verdict.tenant.source, "legacy");
});

test("a legacy token without a company is refused, not defaulted", () => {
  const verdict = resolveTenant({ legacy: { userId: "u1", role: "viewer", companyId: "" } });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.status, 403);
  assert.equal(verdict.error, "no_company_scope");
});

test("an administrator session resolves to the configured company", () => {
  // This is the case the dashboard actually hits: NextAuth signs in, the API
  // gets a session with userId but no company, and the route needs a scope.
  const verdict = resolveTenant({
    nextAuth: { userId: "dev-admin", email: "owner@example.test", role: "admin" },
    adminCompanyId: "company-42",
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.tenant.companyId, "company-42");
  assert.equal(verdict.tenant.source, "admin");
});

test("an administrator session with no configured company is told so, and given nothing", () => {
  // The alternative — silently using the first company in the database — would
  // read another tenant's rows and look like a working feature. It must not.
  const verdict = resolveTenant({
    nextAuth: { userId: "dev-admin", role: "admin" },
    adminCompanyId: "",
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.status, 409);
  assert.equal(verdict.error, "admin_company_not_configured");
  assert.match(verdict.message, /ALO_ADMIN_COMPANY_ID/);
});

test("a non-administrator session without a company is refused", () => {
  const verdict = resolveTenant({ nextAuth: { userId: "u9", role: "viewer" } });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.status, 403);
  assert.equal(verdict.error, "admin_session_only");
});

test("an administrator role is recognised under all three spellings", () => {
  for (const role of ["admin", "owner", "super_admin"]) {
    const verdict = resolveTenant({ nextAuth: { userId: "u1", role }, adminCompanyId: "c1" });
    assert.equal(verdict.ok, true, `role ${role} should be accepted`);
  }
});

test("no identity at all is a 401, never a default tenant", () => {
  const verdict = resolveTenant({});
  assert.equal(verdict.ok, false);
  assert.equal(verdict.status, 401);
  assert.deepEqual(tenantErrorBody(verdict), {
    error: "unauthorized",
    message: "Sign in is required.",
  });
});

test("a legacy token wins over a session, because it names its own tenant", () => {
  const verdict = resolveTenant({
    legacy: { userId: "u1", role: "manager", companyId: "legacy-co" },
    nextAuth: { userId: "dev-admin", role: "admin" },
    adminCompanyId: "admin-co",
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.tenant.companyId, "legacy-co");
});

test("an empty or whitespace admin company id does not count as configured", () => {
  for (const value of ["", "   ", "\t"]) {
    const verdict = resolveTenant({ nextAuth: { userId: "dev-admin", role: "admin" }, adminCompanyId: value });
    assert.equal(verdict.ok, false, `"${value}" must not be accepted as a company`);
    assert.equal(verdict.error, "admin_company_not_configured");
  }
});
