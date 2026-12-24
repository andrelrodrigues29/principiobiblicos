-- =====================================================================
-- Aparência por sede: nome exibido, subtítulo, logo, cor principal e
-- estilo do menu. scope_id 0 = padrão de todas as sedes; >0 = id da sede.
-- Campos NULL herdam do padrão geral (e este, do padrão do sistema).
-- =====================================================================

CREATE TABLE branding (
  scope_id      INTEGER PRIMARY KEY CHECK (scope_id >= 0),
  display_name  TEXT,
  subtitle      TEXT,
  -- cor #rrggbb (validada também na API)
  primary_color TEXT CHECK (primary_color IS NULL OR (length(primary_color) = 7 AND substr(primary_color, 1, 1) = '#' AND lower(substr(primary_color, 2)) NOT GLOB '*[^0-9a-f]*')),
  sidebar_style TEXT CHECK (sidebar_style IS NULL OR sidebar_style IN ('brand', 'dark', 'light')),
  logo_mime     TEXT,
  logo_data     BLOB,
  logo_version  TEXT,
  updated_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Remove a aparência de uma sede excluída
CREATE TRIGGER trg_branding_campus_delete AFTER DELETE ON campuses
BEGIN
  DELETE FROM branding WHERE scope_id = OLD.id;
END;

-- Administrador geral personaliza a aparência
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT 1, 'branding.manage' WHERE EXISTS (SELECT 1 FROM roles WHERE id = 1);

-- Administrador da sede: gerencia a sede em que foi atribuído
-- (cultos, financeiro, relatórios e aparência daquela sede)
INSERT INTO roles (name, description, is_system)
  SELECT 'Administrador da sede', 'Gerencia cultos, financeiro, relatórios e a aparência da sede em que for atribuído', 0
   WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Administrador da sede');
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT r.id, p.value FROM roles r, json_each('[
    "dashboard.view",
    "attendance.view","attendance.create","attendance.edit","attendance.delete","attendance.export","attendance.settings",
    "finance.view","finance.create","finance.edit","finance.delete","finance.export",
    "reports.view","reports.create","reports.export",
    "branding.manage"
  ]') p
   WHERE r.name = 'Administrador da sede';
