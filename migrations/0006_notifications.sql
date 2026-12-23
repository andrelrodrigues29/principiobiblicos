-- =====================================================================
-- Notificações por e-mail (Cloudflare Email Routing)
-- Ao lançar/corrigir a contagem de ofertas de um culto, o relatório
-- (público + ofertas) é enviado para quem tem "Receber e-mail de contagem".
-- =====================================================================

-- Configurações gerais do sistema (chave/valor)
CREATE TABLE app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Histórico de envios (para conferir entregas e erros)
CREATE TABLE notification_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  campus_id  INTEGER REFERENCES campuses(id) ON DELETE CASCADE,
  record_id  INTEGER,                  -- culto (att_records), se houver
  kind       TEXT    NOT NULL,         -- report | corrected | test
  recipient  TEXT    NOT NULL,
  subject    TEXT    NOT NULL,
  status     TEXT    NOT NULL,         -- sent | failed | skipped
  error      TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_notification_log_created ON notification_log(created_at);

-- Administrador configura o envio
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT 1, 'admin.email' WHERE EXISTS (SELECT 1 FROM roles WHERE id = 1);

-- Perfil para quem deve receber o relatório da contagem (atribuído por sede)
INSERT INTO roles (name, description, is_system)
  SELECT 'Receber e-mail de contagem', 'Recebe por e-mail o relatório de público e ofertas de cada culto da sede', 0
   WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Receber e-mail de contagem');
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT id, 'notifications.count_email' FROM roles WHERE name = 'Receber e-mail de contagem';
