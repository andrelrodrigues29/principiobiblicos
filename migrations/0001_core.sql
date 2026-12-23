-- =====================================================================
-- Núcleo do sistema: sedes, usuários, perfis, permissões, sessões, auditoria
-- =====================================================================

CREATE TABLE campuses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  city        TEXT,
  timezone    TEXT    NOT NULL DEFAULT 'America/Sao_Paulo',
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_campuses_name ON campuses(name COLLATE NOCASE);

CREATE TABLE users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  email          TEXT    NOT NULL COLLATE NOCASE,
  password_hash  TEXT    NOT NULL,
  is_superadmin  INTEGER NOT NULL DEFAULT 0,
  active         INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at  TEXT,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_users_email ON users(email);

-- Perfis de acesso. As permissões disponíveis são declaradas pelos módulos no código.
CREATE TABLE roles (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  description TEXT,
  is_system   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_roles_name ON roles(name COLLATE NOCASE);

CREATE TABLE role_permissions (
  role_id    INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission TEXT    NOT NULL,
  PRIMARY KEY (role_id, permission)
);

-- Vínculo usuário x perfil, opcionalmente restrito a uma sede (campus_id NULL = todas as sedes)
CREATE TABLE user_roles (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id    INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  campus_id  INTEGER REFERENCES campuses(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX ux_user_roles ON user_roles(user_id, role_id, IFNULL(campus_id, 0));
CREATE INDEX ix_user_roles_user ON user_roles(user_id);

CREATE TABLE sessions (
  id          TEXT    PRIMARY KEY,           -- SHA-256 do token (o token em si nunca é salvo)
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT    NOT NULL,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_sessions_user ON sessions(user_id);
CREATE INDEX ix_sessions_expires ON sessions(expires_at);

CREATE TABLE login_attempts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  email       TEXT    NOT NULL COLLATE NOCASE,
  ip          TEXT,
  success     INTEGER NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_login_attempts_email ON login_attempts(email, created_at);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  campus_id   INTEGER REFERENCES campuses(id) ON DELETE SET NULL,
  module      TEXT    NOT NULL,
  action      TEXT    NOT NULL,
  entity      TEXT,
  entity_id   TEXT,
  details     TEXT,                          -- JSON
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_audit_created ON audit_log(created_at);

-- Perfis padrão (podem ser editados pelo administrador)
INSERT INTO roles (id, name, description, is_system) VALUES
  (1, 'Administrador',          'Acesso total ao sistema',                                       1),
  (2, 'Pastor / Liderança',     'Visualiza painéis e relatórios, exporta dados',                 0),
  (3, 'Secretaria',             'Lança, corrige e configura cultos e métricas',                  0),
  (4, 'Voluntário de contagem', 'Registra a contagem de pessoas durante os cultos',              0),
  (5, 'Visualizador',           'Apenas consulta os dados de público',                           0);

INSERT INTO role_permissions (role_id, permission) VALUES
  (1, 'dashboard.view'), (1, 'attendance.view'), (1, 'attendance.create'), (1, 'attendance.edit'),
  (1, 'attendance.delete'), (1, 'attendance.export'), (1, 'attendance.settings'),
  (1, 'admin.campuses'), (1, 'admin.users'), (1, 'admin.roles'), (1, 'admin.audit'),

  (2, 'dashboard.view'), (2, 'attendance.view'), (2, 'attendance.export'),

  (3, 'dashboard.view'), (3, 'attendance.view'), (3, 'attendance.create'), (3, 'attendance.edit'),
  (3, 'attendance.delete'), (3, 'attendance.export'), (3, 'attendance.settings'),

  (4, 'attendance.view'), (4, 'attendance.create'),

  (5, 'dashboard.view'), (5, 'attendance.view');
