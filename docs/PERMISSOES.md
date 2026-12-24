# Perfis e permissões

| Permissão | Administrador | Administrador da sede | Pastor / Liderança | Secretaria | Tesouraria | Voluntário de contagem | Visualizador | Receber e-mail de contagem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Ver painel de indicadores (`dashboard.view`) | ✅ | ✅ | ✅ | ✅ |  |  | ✅ |  |
| Consultar registros (`attendance.view`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |  |
| Registrar contagem (`attendance.create`) | ✅ | ✅ |  | ✅ |  | ✅ |  |  |
| Editar registros (`attendance.edit`) | ✅ | ✅ |  | ✅ |  | *próprios, até 24h* |  |  |
| Excluir registros (`attendance.delete`) | ✅ | ✅ |  | ✅ |  |  |  |  |
| Exportar CSV (`attendance.export`) | ✅ | ✅ | ✅ | ✅ |  |  |  |  |
| Configurar cultos, agenda e métricas (`attendance.settings`) | ✅ | ✅ |  | ✅ |  |  |  |  |
| Importar histórico (`attendance.import`) | ✅ |  |  |  |  |  |  |  |
| Consultar contagens e painel financeiro (`finance.view`) | ✅ | ✅ | ✅ |  | ✅ |  |  |  |
| Lançar dízimos e ofertas (`finance.create`) | ✅ | ✅ |  |  | ✅ |  |  |  |
| Corrigir contagens (`finance.edit`) | ✅ | ✅ |  |  | ✅ |  |  |  |
| Excluir contagens (`finance.delete`) | ✅ | ✅ |  |  |  |  |  |  |
| Exportar dados financeiros (`finance.export`) | ✅ | ✅ | ✅ |  | ✅ |  |  |  |
| Configurar fundos, cédulas e formas (`finance.settings`) | ✅ |  |  |  |  |  |  |  |
| Personalizar a aparência da sede (`branding.manage`) | ✅ | ✅ |  |  |  |  |  |  |
| Gerenciar sedes (`admin.campuses`) | ✅ |  |  |  |  |  |  |  |
| Gerenciar usuários (`admin.users`) | ✅ |  |  |  |  |  |  |  |
| Gerenciar perfis (`admin.roles`) | ✅ |  |  |  |  |  |  |  |
| Ver relatórios compartilhados e modelos (`reports.view`) | ✅ | ✅ | ✅ | ✅ | ✅ |  | ✅ |  |
| Criar e editar os próprios relatórios (`reports.create`) | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |  |
| Exportar relatórios em PDF, Excel e CSV (`reports.export`) | ✅ | ✅ | ✅ | ✅ | ✅ |  |  |  |
| Gerenciar todos os relatórios e modelos (`reports.manage`) | ✅ |  |  |  |  |  |  |  |
| Receber e-mail de contagem (`notifications.count_email`) |  |  |  |  |  |  |  | ✅ |
| Ver auditoria (`admin.audit`) | ✅ |  |  |  |  |  |  |  |
| Configurar envio de e-mails (`admin.email`) | ✅ |  |  |  |  |  |  |  |

Os perfis acima são o ponto de partida — todos (exceto o Administrador) podem ser editados em *Administração → Perfis e permissões*, e novos perfis podem ser criados.

## Regras

- Cada usuário recebe um ou mais perfis, **cada um para uma sede específica ou para todas as sedes**.
- Permissões de administração (`admin.*`) só têm efeito quando o perfil é atribuído para **todas as sedes** — assim um administrador de uma sede não consegue se dar acesso às demais.
- **Métricas** valem para todas as sedes; alterá-las exige `attendance.settings` em todas as sedes.
- A **configuração do financeiro** (fundos, cédulas, formas de recebimento) também vale para todas as sedes; alterá-la exige `finance.settings` em todas as sedes.
- Quem lança uma contagem de ofertas pode corrigi-la em até 24h mesmo sem `finance.edit`.
- O perfil **Administrador da sede** vale só na sede em que for atribuído: gerencia cultos, financeiro, relatórios e a aparência daquela sede. Usuários, perfis, sedes e o padrão de aparência de todas as sedes continuam com o administrador geral.
- **Aparência**: quem tem `branding.manage` em uma sede altera só a aparência dela; o padrão de todas as sedes (e da tela de login) exige a permissão em todas as sedes.
- **Relatórios** não liberam dados por si só: cada fonte exige a permissão de consulta do módulo dela (ex.: `finance.view` para as fontes do financeiro, `admin.audit` para a auditoria), e só nas sedes em que a pessoa tem essa permissão. Um relatório compartilhado mostra a cada pessoa apenas o que ela pode ver.
- O perfil **Receber e-mail de contagem** só serve para receber o relatório: combine-o com outro perfil (ex.: Pastor / Liderança na mesma sede). Atribuído em uma sede, recebe os cultos daquela sede; em “todas as sedes”, recebe de todas.
- O perfil **Tesouraria** é criado pela migração do módulo financeiro. Em bancos onde um perfil “Pastor / Liderança” foi renomeado ou excluído, ele não recebe as permissões financeiras automaticamente.
- O **Administrador geral** (definido na configuração inicial) tem acesso irrestrito; só outro administrador geral pode criar ou alterar um administrador geral.
- Toda a autorização é feita no servidor; o front-end apenas esconde o que o usuário não pode usar.
