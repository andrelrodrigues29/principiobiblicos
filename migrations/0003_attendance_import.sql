-- Permissão de importação de histórico (planilhas / outros sistemas): apenas Administrador
INSERT OR IGNORE INTO role_permissions (role_id, permission) VALUES (1, 'attendance.import');
