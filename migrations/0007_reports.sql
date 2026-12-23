-- =====================================================================
-- Módulo de Relatórios: relatórios personalizados sobre as fontes de dados
-- publicadas por cada módulo (público, financeiro, administração e futuros).
-- =====================================================================

CREATE TABLE rpt_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  description TEXT,
  source      TEXT    NOT NULL,                -- id da fonte (ex.: finance.counts)
  definition  TEXT    NOT NULL,                -- JSON: colunas, filtros, gráfico...
  visibility  TEXT    NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared')),
  is_template INTEGER NOT NULL DEFAULT 0,      -- modelo pronto, visível a todos
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_rpt_reports_owner ON rpt_reports(created_by);

-- Permissões
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT 1, p.value FROM json_each('["reports.view","reports.create","reports.export","reports.manage"]') p
   WHERE EXISTS (SELECT 1 FROM roles WHERE id = 1);
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT r.id, p.value FROM roles r, json_each('["reports.view","reports.create","reports.export"]') p
   WHERE r.name IN ('Pastor / Liderança', 'Secretaria', 'Tesouraria');
INSERT OR IGNORE INTO role_permissions (role_id, permission)
  SELECT id, 'reports.view' FROM roles WHERE name = 'Visualizador';

-- Modelos prontos (podem ser duplicados e personalizados)

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Público mensal por tipo de culto', 'Soma do público total de cada mês, separado por tipo de culto.', 'attendance.records',
   '{"source":"attendance.records","mode":"grouped","period":{"preset":"last_12_months"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date","bucket":"month"},{"id":"c2","kind":"field","field":"service_type"},{"id":"c3","kind":"field","field":"attendance_total"}],"filters":[],"sort":[],"limit":null,"totals":true,"view":{"type":"stacked","x":"c1","series":"c2","measures":["c3"],"showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Média de público por dia da semana e tipo de culto', 'Quantos cultos houve e a média de público de cada um.', 'attendance.records',
   '{"source":"attendance.records","mode":"grouped","period":{"preset":"last_90"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date","bucket":"weekday"},{"id":"c2","kind":"field","field":"service_type"},{"id":"c3","kind":"field","field":"services"},{"id":"c4","kind":"field","field":"attendance_total","agg":"avg","label":"Média de público","decimals":0}],"filters":[],"sort":[],"limit":null,"totals":true,"view":{"type":"table","x":"c1","measures":["c4"],"showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Visitantes e consolidados por mês', 'Evolução mensal de visitantes e consolidados, com a taxa de consolidação.', 'attendance.records',
   '{"source":"attendance.records","mode":"grouped","period":{"preset":"last_12_months"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date","bucket":"month"},{"id":"c2","kind":"field","field":"m_visitantes"},{"id":"c3","kind":"field","field":"m_consolidados"},{"id":"c4","kind":"formula","expr":"[Pessoas consolidadas] / [Visitantes] * 100","label":"Consolidados por visitante","format":"percent","decimals":1}],"filters":[],"sort":[],"limit":null,"totals":true,"view":{"type":"line","x":"c1","measures":["c2","c3"],"showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Arrecadação mensal por fundo', 'Total arrecadado em cada mês, por fundo (Ofertas, Dízimos...).', 'finance.lines',
   '{"source":"finance.lines","mode":"grouped","period":{"preset":"last_12_months"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date","bucket":"month"},{"id":"c2","kind":"field","field":"fund"},{"id":"c3","kind":"field","field":"amount"}],"filters":[],"sort":[],"limit":null,"totals":true,"view":{"type":"stacked","x":"c1","series":"c2","measures":["c3"],"showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Arrecadação por forma de recebimento', 'Quanto entrou em dinheiro, cartão, PIX e outras formas.', 'finance.lines',
   '{"source":"finance.lines","mode":"grouped","period":{"preset":"this_month"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"method"},{"id":"c2","kind":"field","field":"amount"}],"filters":[],"sort":[{"column":"c2","dir":"desc"}],"limit":null,"totals":true,"view":{"type":"pie","x":"c1","measures":["c2"],"showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Valor por pessoa em cada culto', 'Total arrecadado, público e valor por pessoa de cada culto contado.', 'finance.counts',
   '{"source":"finance.counts","mode":"rows","period":{"preset":"last_30"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date"},{"id":"c2","kind":"field","field":"start_time"},{"id":"c3","kind":"field","field":"service_type"},{"id":"c4","kind":"field","field":"total"},{"id":"c5","kind":"field","field":"attendance_total"},{"id":"c6","kind":"field","field":"per_person"}],"filters":[],"sort":[{"column":"c1","dir":"desc"},{"column":"c2","dir":"desc"}],"limit":null,"totals":true,"view":{"type":"table","showTable":true}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Resumo financeiro do período', 'Indicadores do período: total, dinheiro, cartão/PIX, envelopes e valor por pessoa.', 'finance.counts',
   '{"source":"finance.counts","mode":"grouped","period":{"preset":"this_month"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"total"},{"id":"c2","kind":"field","field":"cash"},{"id":"c3","kind":"field","field":"methods"},{"id":"c4","kind":"field","field":"counts"},{"id":"c5","kind":"field","field":"envelopes"},{"id":"c6","kind":"field","field":"per_person"}],"filters":[],"sort":[],"limit":null,"totals":false,"view":{"type":"kpi","showTable":false}}', 'shared', 1);

INSERT INTO rpt_reports (name, description, source, definition, visibility, is_template) VALUES
  ('Comparativo anual de arrecadação', 'Cada mês do ano lado a lado com os anos anteriores.', 'finance.counts',
   '{"source":"finance.counts","mode":"grouped","period":{"preset":"all"},"campusIds":null,"columns":[{"id":"c1","kind":"field","field":"service_date","bucket":"monthname"},{"id":"c2","kind":"field","field":"service_date","bucket":"year"},{"id":"c3","kind":"field","field":"total"}],"filters":[],"sort":[],"limit":null,"totals":true,"view":{"type":"line","x":"c1","series":"c2","measures":["c3"],"showTable":true}}', 'shared', 1);
