# Gestão Igreja

Sistema web de gestão de igreja, **modular**, com **controle de acesso por perfis e sedes**, rodando na **Cloudflare** (Workers + banco D1) com código no GitHub.

O primeiro módulo é o **Público dos cultos**: contagem de pessoas em cada culto, substituindo a planilha do Google Forms.

## O que já está pronto

**Público dos cultos**
- Lançamento da contagem pelo celular: escolhe a data, o sistema sugere os cultos agendados para aquele dia da semana, mostra o público total em tempo real e bloqueia lançamento duplicado do mesmo culto
- **Tudo configurável pela tela, sem mexer em código:**
  - **Tipos de culto** (Culto Família, Culto Fé, CRIE…): criar, renomear, mudar cor, desativar
  - **Agenda semanal**: adicionar/remover dias da semana e horários com um clique
  - **Métricas** (pessoas no templo, voluntários, crianças, visitantes, consolidados, carros, motos…): criar novas (ex.: "Pessoas online", "Batismos"), renomear, reordenar, definir se somam no público total, tornar obrigatórias ou desativar — o histórico é sempre preservado
- Painel com média de público por culto, comparação com o período anterior, evolução semanal/mensal, ranking por tipo de culto, média por dia/horário e cultos de maior público
- Lista de registros com filtros e exportação para Excel (CSV)
- Valor em branco é "não contado", diferente de zero — as médias não são distorcidas
- Importação do histórico da planilha, com limpeza automática dos dados

**Plataforma**
- **Multi-sede**: cada sede tem seus cultos, agenda e registros; usuários veem só as sedes a que têm acesso
- **Perfis configuráveis**: Administrador, Pastor/Liderança, Secretaria, Voluntário de contagem e Visualizador já vêm prontos; o administrador cria outros e marca as permissões de cada um
- Perfis atribuídos **por sede** (ex.: Secretaria na Sede Central, Visualizador na Congregação Norte)
- Voluntários corrigem o próprio lançamento em até 24h sem precisar de permissão de edição
- **Auditoria**: toda criação, alteração, exclusão e exportação fica registrada (quem, quando, antes/depois)
- Segurança: senhas com PBKDF2, sessões em cookie HttpOnly, bloqueio após 5 tentativas de login, proteção CSRF, troca obrigatória da senha provisória

## Arquitetura

```
worker/                 API (Cloudflare Worker + Hono)
  core/                 autenticação, sessões, permissões, auditoria, erros
  modules/
    auth/               login, configuração inicial, troca de senha
    admin/              sedes, usuários, perfis, auditoria
    attendance/         público dos cultos (registros, indicadores, configurações)
    index.ts            ← registro de módulos do servidor
src/                    Front-end (React + Tailwind), servido pelo mesmo Worker
  core/                 layout, menu, cliente da API, componentes de interface
  modules/
    attendance/         painel, registros, formulário, configurações
    admin/              telas de administração
    account/            minha conta
    index.ts            ← registro de módulos do front-end
shared/                 código usado nos dois lados (permissões, tipos, cálculos)
migrations/             estrutura do banco D1 (SQL versionado)
scripts/                importação da planilha
test/                   testes automatizados
```

### Como adicionar um novo módulo (ex.: Membros, Células, Finanças)

1. **Permissões**: declare em `shared/permissions.ts` — elas aparecem automaticamente na tela de Perfis
2. **Banco**: crie `migrations/000N_<modulo>.sql` com as tabelas (prefixo do módulo, ex.: `mbr_`)
3. **API**: crie `worker/modules/<modulo>/index.ts` exportando um `ServerModule` e registre em `worker/modules/index.ts`
4. **Telas**: crie `src/modules/<modulo>/index.tsx` exportando um `WebModule` (menu + rotas) e registre em `src/modules/index.ts`

O menu, as rotas e o controle de acesso passam a valer sozinhos.

## Colocando no ar (primeira vez)

Pré-requisitos: conta gratuita na [Cloudflare](https://dash.cloudflare.com) e Node.js 22.

```bash
npm install
```

```bash
npx wrangler login
```

Crie o banco de dados e copie o `database_id` exibido para o arquivo `wrangler.jsonc`:

```bash
npx wrangler d1 create gestao-igreja
```

Crie as tabelas e publique:

```bash
npm run deploy
```

Abra o endereço exibido (`https://gestao-igreja.<sua-conta>.workers.dev`). No primeiro acesso aparece a **Configuração inicial**: cadastre a sede e o administrador geral.

### Deploy automático pelo GitHub

O workflow `.github/workflows/ci-deploy.yml` roda os testes em todo pull request e publica a cada push na `main`. Configure em *Settings → Secrets and variables → Actions* do repositório:

| Secret | Onde obter |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare → *My Profile → API Tokens → Create Token* → modelo **Edit Cloudflare Workers**, adicionando a permissão **D1: Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → página inicial da conta (coluna da direita) |

Também é possível usar um domínio próprio (ex.: `gestao.suaigreja.com.br`) em *Workers → gestao-igreja → Settings → Domains & Routes*.

## Importando o histórico da planilha

> A pasta `data/` está no `.gitignore`: os dados da igreja (nomes de voluntários etc.) **não vão para o GitHub**, que é público.

1. No Google Sheets, na aba **Respostas ao formulário 1**: *Arquivo → Fazer download → Valores separados por vírgula (.csv)*
2. Salve como `data/planilha.csv`
3. Gere o SQL e leia o relatório (o `--campus` é o ID da sede; a primeira é `1`):

```bash
npm run import:planilha -- data/planilha.csv --campus 1
```

4. Aplique no banco:

```bash
npx wrangler d1 execute DB --remote --file data/planilha.import.sql
```

O importador corrige automaticamente:
- nomes de culto digitados de formas diferentes (`culto fé`, `Culto Fé `, `Culto fe` → **Culto Fé**; `Culto Worship Nigth` → **Worship Night**; etc.)
- conferências e eventos (`Conferência Páscoa…`, `Conf. Flame…`) → tipo do culto + nome do evento preservado
- registros antigos sem "Qual Culto": deduz pelo dia da semana (domingo → Culto Família, quarta → Culto Fé, segunda → CRIE, sexta → Culto Hero)
- datas digitadas errado (`30/092026`), horários `18:00:00` → `18:00`, valores `03` → `3`, `Nenhuma` → `0`
- `Não perguntamos` e campos vazios → **não contado** (não vira zero)
- o mesmo culto enviado duas vezes → mantém o envio mais recente e avisa
- dia da semana informado que não bate com a data → usa a data e anota no registro

Tudo que foi ajustado aparece no relatório. Rodar a importação de novo não duplica registros (use `--replace` para sobrescrever).

## Desenvolvimento local

```bash
npm run db:migrate:local
```

```bash
npm run dev
```

Acesse http://localhost:5173 (a API local roda na porta 8787). Outros comandos:

| Comando | O que faz |
|---|---|
| `npm run check` | verificação de tipos + testes |
| `npm test` | testes automatizados |
| `npm run build` | build de produção |

## Dúvidas de negócio já definidas (ajustáveis)

- **Público total = Pessoas no templo + Voluntários** (igual à tabela dinâmica da planilha). Crianças não somam porque ficam no ministério infantil. Para mudar, edite a métrica em *Configurações → Métricas → Soma no público total*.
- **Métricas valem para todas as sedes**, para permitir comparação entre elas. Tipos de culto e agenda são por sede.
- A semana do painel vai de segunda a domingo (o culto de domingo fecha a semana).
