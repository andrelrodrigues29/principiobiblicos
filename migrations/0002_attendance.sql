-- =====================================================================
-- Módulo: Público dos cultos (contagem de pessoas)
-- Tudo é configurável pela tela: tipos de culto, agenda semanal e métricas.
-- =====================================================================

-- Tipos de culto ("Culto Família", "Culto Fé", "CRIE", ...), por sede
CREATE TABLE att_service_types (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  campus_id   INTEGER NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  description TEXT,
  color       TEXT    NOT NULL DEFAULT '#2563eb',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_att_service_types ON att_service_types(campus_id, name COLLATE NOCASE);

-- Agenda semanal: quais cultos acontecem em qual dia/horário (0 = domingo ... 6 = sábado)
CREATE TABLE att_schedules (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  campus_id       INTEGER NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
  service_type_id INTEGER NOT NULL REFERENCES att_service_types(id) ON DELETE CASCADE,
  weekday         INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time      TEXT    NOT NULL CHECK (start_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_att_schedules ON att_schedules(campus_id, weekday, start_time);

-- Métricas contadas em cada culto (configuráveis; valem para todas as sedes)
CREATE TABLE att_metrics (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  key              TEXT    NOT NULL,
  label            TEXT    NOT NULL,
  description      TEXT,
  category         TEXT    NOT NULL DEFAULT 'pessoas',  -- pessoas | veiculos | outros
  include_in_total INTEGER NOT NULL DEFAULT 0,          -- soma no "Público total"
  required         INTEGER NOT NULL DEFAULT 0,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_att_metrics_key ON att_metrics(key);

-- Um registro por culto realizado
CREATE TABLE att_records (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  campus_id        INTEGER NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
  service_type_id  INTEGER NOT NULL REFERENCES att_service_types(id),
  service_date     TEXT    NOT NULL CHECK (service_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  start_time       TEXT    NOT NULL CHECK (start_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  event_name       TEXT,               -- ex.: "Conferência de Páscoa"
  responsible_name TEXT,               -- quem fez a contagem
  notes            TEXT,
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_att_records_slot ON att_records(campus_id, service_date, start_time);
CREATE INDEX ix_att_records_date ON att_records(campus_id, service_date);
CREATE INDEX ix_att_records_type ON att_records(service_type_id);

-- Valores das métricas de cada registro. Ausência de linha = "não contado" (diferente de zero).
CREATE TABLE att_record_values (
  record_id  INTEGER NOT NULL REFERENCES att_records(id) ON DELETE CASCADE,
  metric_id  INTEGER NOT NULL REFERENCES att_metrics(id) ON DELETE CASCADE,
  value      INTEGER NOT NULL CHECK (value >= 0),
  PRIMARY KEY (record_id, metric_id)
);
CREATE INDEX ix_att_values_metric ON att_record_values(metric_id);

-- Métricas iniciais (as mesmas da planilha atual)
INSERT INTO att_metrics (key, label, description, category, include_in_total, required, sort_order) VALUES
  ('pessoas_templo', 'Pessoas no templo',      'Adultos presentes no templo',                          'pessoas',  1, 1, 10),
  ('voluntarios',    'Voluntários',            'Voluntários servindo durante o culto',                 'pessoas',  1, 0, 20),
  ('criancas',       'Crianças',               'Crianças no ministério infantil',                      'pessoas',  0, 0, 30),
  ('visitantes',     'Visitantes',             'Pessoas visitando pela primeira vez',                  'pessoas',  0, 0, 40),
  ('consolidados',   'Pessoas consolidadas',   'Decisões / pessoas consolidadas no culto',             'pessoas',  0, 0, 50),
  ('carros',         'Carros estacionados',    'Carros no estacionamento',                             'veiculos', 0, 0, 60),
  ('motos',          'Motos estacionadas',     'Motos no estacionamento',                              'veiculos', 0, 0, 70);
