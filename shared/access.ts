import { GLOBAL_PERMISSIONS } from "./permissions";

/** Concessão de permissões: campusId null = vale para todas as sedes. */
export interface Grant {
  campusId: number | null;
  permissions: string[];
}

/**
 * Resolve o que um usuário pode fazer. Usado no Worker (autorização real)
 * e no front-end (apenas para esconder/mostrar botões e menus).
 */
export class Access {
  private readonly global = new Set<string>();
  private readonly byCampus = new Map<number, Set<string>>();

  constructor(
    readonly isSuperadmin: boolean,
    grants: Grant[],
  ) {
    for (const g of grants) {
      if (g.campusId === null) {
        g.permissions.forEach((p) => this.global.add(p));
      } else {
        const set = this.byCampus.get(g.campusId) ?? new Set<string>();
        g.permissions.forEach((p) => set.add(p));
        this.byCampus.set(g.campusId, set);
      }
    }
  }

  /**
   * Pode executar `perm`? Com `campusId`, verifica naquela sede.
   * Sem `campusId`, basta ter a permissão em alguma sede.
   * Permissões globais (admin.*) só valem se concedidas para todas as sedes.
   */
  can(perm: string, campusId?: number | null): boolean {
    if (this.isSuperadmin) return true;
    if (this.global.has(perm)) return true;
    if (GLOBAL_PERMISSIONS.has(perm)) return false;
    if (campusId === undefined || campusId === null) {
      for (const set of this.byCampus.values()) if (set.has(perm)) return true;
      return false;
    }
    return this.byCampus.get(campusId)?.has(perm) ?? false;
  }

  /** Pode executar qualquer uma das permissões? (ex.: ver ou criar relatórios) */
  canAny(perms: string[], campusId?: number | null): boolean {
    return perms.some((p) => this.can(p, campusId));
  }

  /** Sedes em que o usuário tem a permissão: "all" ou lista de IDs. */
  campusesWith(perm: string): "all" | number[] {
    if (this.isSuperadmin || this.global.has(perm)) return "all";
    if (GLOBAL_PERMISSIONS.has(perm)) return [];
    const ids: number[] = [];
    for (const [id, set] of this.byCampus) if (set.has(perm)) ids.push(id);
    return ids;
  }

  /** Sedes às quais o usuário tem qualquer acesso. */
  accessibleCampuses(): "all" | number[] {
    if (this.isSuperadmin || this.global.size > 0) return "all";
    return [...this.byCampus.keys()];
  }
}
