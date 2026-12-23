-- =====================================================================
-- Módulo: Financeiro (contagem de dízimos e ofertas por culto)
-- Cada contagem é vinculada a um culto registrado no módulo de público
-- (att_records): mesma sede, data e horário. Valores em centavos.
-- =====================================================================

-- Fundos / categorias de arrecadação ("Ofertas", "Dízimos", "Missões"...)
CREATE TABLE fin_funds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  color       TEXT    NOT NULL DEFAULT '#257de0',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_fin_funds_name ON fin_funds(name COLLATE NOCASE);

-- Cédulas e moedas contadas em espécie
CREATE TABLE fin_denominations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  value_cents INTEGER NOT NULL CHECK (value_cents > 0),
  kind        TEXT    NOT NULL DEFAULT 'cedula' CHECK (kind IN ('cedula', 'moeda')),
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_fin_denominations ON fin_denominations(value_cents);

-- Outras formas de recebimento: valor total + quantidade de comprovantes
CREATE TABLE fin_methods (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_fin_methods_name ON fin_methods(name COLLATE NOCASE);

-- Uma contagem por culto
CREATE TABLE fin_counts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id   INTEGER NOT NULL REFERENCES att_records(id) ON DELETE RESTRICT,
  campus_id   INTEGER NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
  counted_by  TEXT,                 -- quem contou / conferiu
  notes       TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_fin_counts_record ON fin_counts(record_id);
CREATE INDEX ix_fin_counts_campus ON fin_counts(campus_id);

-- Espécie: quantidade de cédulas/moedas por fundo (guarda o valor de face,
-- para o histórico não mudar se a cédula for desativada)
CREATE TABLE fin_count_cash (
  count_id    INTEGER NOT NULL REFERENCES fin_counts(id) ON DELETE CASCADE,
  fund_id     INTEGER NOT NULL REFERENCES fin_funds(id),
  value_cents INTEGER NOT NULL CHECK (value_cents > 0),
  kind        TEXT    NOT NULL DEFAULT 'cedula',
  quantity    INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (count_id, fund_id, value_cents)
);

-- Cartão, PIX...: quantidade de comprovantes e valor total por fundo
CREATE TABLE fin_count_methods (
  count_id     INTEGER NOT NULL REFERENCES fin_counts(id) ON DELETE CASCADE,
  fund_id      INTEGER NOT NULL REFERENCES fin_funds(id),
  method_id    INTEGER NOT NULL REFERENCES fin_methods(id),
  quantity     INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  PRIMARY KEY (count_id, fund_id, method_id)
);

-- Envelopes recebidos por fundo
CREATE TABLE fin_count_envelopes (
  count_id    INTEGER NOT NULL REFERENCES fin_counts(id) ON DELETE CASCADE,
  fund_id     INTEGER NOT NULL REFERENCES fin_funds(id),
  quantity    INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (count_id, fund_id)
);

-- Configuração inicial
INSERT INTO fin_funds (name, color, sort_order) VALUES ('Ofertas', '#257de0', 10), ('Dízimos', '#00b894', 20);
INSERT INTO fin_denominations (value_cents, kind) VALUES
  (200, 'cedula'), (500, 'cedula'), (1000, 'cedula'), (2000, 'cedula'), (5000, 'cedula'), (10000, 'cedula'), (20000, 'cedula');
INSERT INTO fin_methods (name, sort_order, active) VALUES ('Cartão', 10, 1), ('PIX', 20, 0);

-- Permissões: Administrador tem tudo; Pastor / Liderança consulta e exporta
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT 1, p.value FROM json_each('["finance.view","finance.create","finance.edit","finance.delete","finance.export","finance.settings"]') p
   WHERE EXISTS (SELECT 1 FROM roles WHERE id = 1);
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT 2, p.value FROM json_each('["finance.view","finance.export"]') p
   WHERE EXISTS (SELECT 1 FROM roles WHERE id = 2 AND name = 'Pastor / Liderança');

-- Novo perfil: Tesouraria (lança e corrige contagens; vê os cultos para vincular)
INSERT INTO roles (name, description, is_system)
  SELECT 'Tesouraria', 'Lança e confere a contagem de dízimos e ofertas dos cultos', 0
   WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Tesouraria');
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT r.id, p.value FROM roles r, json_each('["attendance.view","finance.view","finance.create","finance.edit","finance.export"]') p
   WHERE r.name = 'Tesouraria';
