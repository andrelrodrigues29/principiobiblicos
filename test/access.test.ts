import { describe, expect, it } from "vitest";
import { Access } from "../shared/access";

describe("Access (perfis por sede)", () => {
  const volunteer = new Access(false, [{ campusId: 1, permissions: ["attendance.view", "attendance.create"] }]);
  const globalSecretary = new Access(false, [{ campusId: null, permissions: ["attendance.settings", "attendance.view"] }]);
  const campusAdmin = new Access(false, [{ campusId: 2, permissions: ["admin.users", "attendance.view"] }]);

  it("concede apenas na sede atribuída", () => {
    expect(volunteer.can("attendance.create", 1)).toBe(true);
    expect(volunteer.can("attendance.create", 2)).toBe(false);
    expect(volunteer.can("attendance.delete", 1)).toBe(false);
  });

  it("sem sede informada, basta ter em alguma sede", () => {
    expect(volunteer.can("attendance.view")).toBe(true);
  });

  it("perfil global vale para todas as sedes", () => {
    expect(globalSecretary.can("attendance.settings", 99)).toBe(true);
    expect(globalSecretary.campusesWith("attendance.settings")).toBe("all");
    expect(volunteer.campusesWith("attendance.create")).toEqual([1]);
  });

  it("permissões de administração exigem concessão global", () => {
    expect(campusAdmin.can("admin.users")).toBe(false);
    expect(campusAdmin.can("admin.users", 2)).toBe(false);
    expect(campusAdmin.campusesWith("admin.users")).toEqual([]);
  });

  it("canAny: quem só cria relatórios abre os próprios (reports.create sem reports.view)", () => {
    const creator = new Access(false, [{ campusId: 1, permissions: ["reports.create"] }]);
    expect(creator.can("reports.view", 1)).toBe(false);
    expect(creator.canAny(["reports.view", "reports.create"], 1)).toBe(true);
    expect(creator.canAny(["reports.view", "reports.create"], 2)).toBe(false); // outra sede, não
    const viewer = new Access(false, [{ campusId: 1, permissions: ["reports.view"] }]);
    expect(viewer.canAny(["reports.view", "reports.create"], 1)).toBe(true);
    const none = new Access(false, [{ campusId: 1, permissions: ["attendance.view"] }]);
    expect(none.canAny(["reports.view", "reports.create"], 1)).toBe(false);
  });

  it("administrador geral pode tudo", () => {
    const su = new Access(true, []);
    expect(su.can("admin.roles")).toBe(true);
    expect(su.accessibleCampuses()).toBe("all");
  });
});
