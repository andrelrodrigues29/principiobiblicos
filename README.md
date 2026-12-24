# Gestão Igreja

Sistema web de gestão de igreja, **modular**, com **controle de acesso por perfis e sedes**, rodando na **Cloudflare** (Workers + banco D1) com código no GitHub.

Módulos disponíveis:
- **Público dos cultos**: contagem de pessoas em cada culto, substituindo a planilha do Google Forms.
- **Financeiro**: contagem de dízimos e ofertas de cada culto, vinculada ao registro de público.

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
- Importação do histórico (planilha antiga ou outro sistema) pela tela, com modelo de arquivo, prévia e limpeza automática dos dados

**Financeiro (dízimos e ofertas)**
- Cada contagem é **vinculada a um culto registrado** no módulo de público (mesma sede, data e horário). Se o culto ainda não foi registrado, o sistema leva ao registro e volta direto para a contagem
- Lançamento por fundo (**Ofertas**, **Dízimos** e outros que você criar): quantidade de **cédulas** (o sistema calcula os valores), **valor total em moedas**, **cartão** (comprovantes + valor total), PIX ou outras formas, e **envelopes**
- Total em tempo real e **relatório pronto para o WhatsApp**, no formato usado na contagem (botões Copiar e WhatsApp)
- Painel com total arrecadado, comparação com o período anterior, média por culto, **valor por pessoa** (total ÷ público do culto), arrecadação por fundo e por forma de recebimento, por tipo de culto, e cultos ainda sem contagem
- Lista de contagens com situação (lançada / pendente) e exportação para Excel (CSV)
- Tudo configurável: fundos, cédulas e moedas, formas de recebimento (desativar preserva o histórico)
- Um culto com contagem lançada não pode ser excluído sem antes excluir a contagem; toda alteração vai para a auditoria

**Relatórios personalizados**
- Construtor de relatórios com **prévia ao vivo**: escolha a fonte de dados, as colunas, como agrupar (dia, semana, mês, trimestre, ano, dia da semana, mês do ano), o cálculo de cada valor (soma, média, mínimo, máximo, contagem, contagem de distintos) e a visualização (tabela, barras, barras empilhadas, horizontais, linhas, área, pizza ou indicadores)
- **Fórmulas** entre colunas, como numa planilha: `[Total arrecadado] / [Público total]`, `round([Visitantes] / [Público total] * 100, 1)`, com `if`, `min`, `max`, `coalesce`
- **Filtros** sobre os dados (antes de agrupar) e sobre o resultado (ex.: só meses acima de R$ 10.000), ordenação, “top N”, linha de total, colunas ocultas, títulos e formatos (R$, %, número, casas decimais)
- Período relativo (este mês, últimos 12 meses, ano passado...) ou personalizado; quem abre o relatório pode trocar o período e a sede na hora
- **Exportação para PDF** (com o gráfico, cabeçalho, filtros e paginação), **Excel .xlsx** (números de verdade, formatos de R$ e data, filtro e cabeçalho congelado) e CSV
- Relatórios privados ou compartilhados, 8 **modelos prontos** para duplicar e personalizar, e auditoria de criação, alteração e exportação
- Fontes atuais: cultos (público), contagens de ofertas, lançamentos por fundo e forma, auditoria, usuários e perfis, e-mails enviados. **Módulos futuros publicam suas próprias fontes** e aparecem no construtor automaticamente
- Cada pessoa só vê dados dos módulos e sedes a que tem acesso, mesmo em relatórios compartilhados

**E-mail do relatório de contagem**
- Ao salvar a contagem de ofertas de um culto, o **relatório completo** (público + dízimos e ofertas, no mesmo formato do WhatsApp) é enviado por e-mail para quem tem o perfil **“Receber e-mail de contagem”** na sede (ou em todas as sedes)
- Correções da contagem ou do público de um culto já lançado são **reenviadas marcadas como CORRIGIDO**
- Tela *Administração → E-mails de contagem*: liga/desliga o envio, remetente, lista de destinatários, e-mail de teste e histórico dos envios (enviado / falhou, com o motivo)

**Aparência por sede**
- Tela *Administração → Aparência*: **nome exibido**, **subtítulo**, **logo da igreja**, **cor principal** (12 cores sugeridas ou personalizada) e **estilo do menu** (na cor principal, escuro ou claro), com **pré-visualização ao vivo**
- Um **padrão para todas as sedes** (também usado na tela de login) e, se quiser, uma aparência própria para cada sede; o que ficar em branco segue o padrão
- A essência do sistema é preservada: textos, disposição, ícones e cores dos gráficos não mudam, e cores claras demais são escurecidas automaticamente para manter botões e menus legíveis
- O nome e o logo aparecem no menu, na aba do navegador, nos PDFs dos relatórios e no e-mail de contagem
- Só quem tem a permissão **“Personalizar a aparência da sede”** altera: o administrador geral (padrão e todas as sedes) e o novo perfil **Administrador da sede** (só a sede em que for atribuído)

**Plataforma**
- **Multi-sede**: cada sede tem seus cultos, agenda e registros; usuários veem só as sedes a que têm acesso
- **Perfis configuráveis**: Administrador, Administrador da sede, Pastor/Liderança, Secretaria, Tesouraria, Voluntário de contagem e Visualizador já vêm prontos; o administrador cria outros e marca as permissões de cada um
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
    finance/            dízimos e ofertas (contagens por culto, painel, configurações)
    index.ts            ← registro de módulos do servidor
src/                    Front-end (React + Tailwind), servido pelo mesmo Worker
  core/                 layout, menu, cliente da API, componentes de interface
  modules/
    attendance/         painel, registros, formulário, configurações
    finance/            painel, lançamento, contagens, configurações
    admin/              telas de administração
    account/            minha conta
    index.ts            ← registro de módulos do front-end
shared/                 código usado nos dois lados (permissões, tipos, cálculos)
migrations/             estrutura do banco D1 (SQL versionado)
scripts/                script de deploy (migrações + publicação)
test/                   testes automatizados
```

### Como adicionar um novo módulo (ex.: Membros, Células, Finanças)

1. **Permissões**: declare em `shared/permissions.ts` — elas aparecem automaticamente na tela de Perfis
2. **Banco**: crie `migrations/000N_<modulo>.sql` com as tabelas (prefixo do módulo, ex.: `mbr_`)
3. **API**: crie `worker/modules/<modulo>/index.ts` exportando um `ServerModule` e registre em `worker/modules/index.ts`
4. **Telas**: crie `src/modules/<modulo>/index.tsx` exportando um `WebModule` (menu + rotas) e registre em `src/modules/index.ts`

O menu, as rotas e o controle de acesso passam a valer sozinhos.

## Colocando no ar

O deploy é feito pela **integração Git da Cloudflare** (Workers Builds): a cada push na `main`, a Cloudflare baixa o código, compila e publica. **Não é preciso criar o banco manualmente**: no primeiro deploy o banco D1 `gestao-igreja` é criado sozinho e as tabelas são aplicadas.

### Configuração na Cloudflare (uma vez)

Em *Workers & Pages → (seu Worker) → Settings → Build*:

| Campo | Valor |
|---|---|
| Git repository | `andrelrodrigues29/principiobiblicos` |
| Production branch | `main` |
| Build command | *(deixe em branco)* |
| **Deploy command** | **`npm run deploy`** |
| Non-production branch deploy command | `npx wrangler versions upload` (padrão) |
| Root directory | `/` |

> ⚠️ O **Deploy command** precisa ser `npm run deploy` (e não o padrão `npx wrangler deploy`): é ele que cria/atualiza as tabelas do banco antes e depois de publicar. Com o padrão, o site sobe mas o banco fica sem tabelas.

> O nome do Worker na Cloudflare (`principiobiblicos`) é o mesmo do campo `name` em `wrangler.jsonc`. Se um dia renomear o Worker, altere esse campo também.

Depois do primeiro deploy, abra o endereço do Worker (`https://principiobiblicos.<sua-conta>.workers.dev`). Aparece a **Configuração inicial**: cadastre a sede e o administrador geral.

Para usar um domínio próprio (ex.: `gestao.suaigreja.com.br`): *Workers → (seu Worker) → Settings → Domains & Routes*.

### Ativando o e-mail do relatório (Cloudflare Email Routing)

O envio usa o **Email Routing** da Cloudflare, que só entrega para endereços **verificados**. É preciso que o domínio da igreja esteja na Cloudflare.

1. No painel da Cloudflare, abra o domínio → **Email → Email Routing** e clique em **Enable Email Routing** (a Cloudflare cria os registros DNS).
2. Em **Destination addresses**, adicione o e-mail de cada pessoa que vai receber o relatório. Cada pessoa recebe um link de confirmação e precisa clicar nele.
3. No sistema, em *Administração → Usuários*, dê o perfil **“Receber e-mail de contagem”** a essas pessoas (na sede desejada ou em todas).
4. Em *Administração → E-mails de contagem*, informe o **e-mail remetente** (um endereço do domínio, ex.: `contagem@suaigreja.com.br`; não precisa existir caixa de entrada), ligue o envio, salve e use **Enviar teste**.

> Pessoa nova recebendo o relatório? Lembre de adicionar o e-mail dela em *Destination addresses* também; até ela confirmar, o envio para ela aparece como “Falhou” no histórico. O binding `EMAIL` já está em `wrangler.jsonc` (`send_email`).

### Deploy manual (opcional, pelo computador)

```bash
npx wrangler login
```

```bash
npm run deploy
```

### Verificação no GitHub

O workflow `.github/workflows/ci.yml` roda verificação de tipos, testes e build em todo pull request e na `main`. Ele não publica nada — quem publica é a Cloudflare.

## Relatórios para módulos novos

Cada módulo do servidor pode publicar fontes de dados para o módulo de Relatórios. Basta declarar `reportSources` no `ServerModule` (exemplo completo em `worker/modules/finance/reportSources.ts`):

```ts
export const membrosModule: ServerModule = {
  id: "members", basePath: "/members", routes,
  reportSources: [{
    id: "members.people", label: "Membros", module: "members", moduleLabel: "Membros",
    description: "Uma linha por membro.",
    permission: "members.view",          // quem pode ler os dados
    campusScoped: true,                  // a subconsulta precisa ter a coluna campus_id
    dateField: "joined_at",              // campo usado pelo filtro de período
    from: "SELECT m.id, m.campus_id, m.name, m.joined_at, m.birth_date FROM members m",
    fields: () => [
      dim("name", "Nome", "t.name"),
      dim("joined_at", "Data de entrada", "t.joined_at", "date"),
      measure("people", "Membros", "t.id", "number", { defaultAgg: "count" }),
    ],
  }],
};
```

O construtor, os filtros, os gráficos e as exportações passam a funcionar com os novos dados sem nenhuma outra mudança. Campos podem ser gerados a partir do banco (como as métricas de público e os fundos do financeiro), então itens configuráveis aparecem nos relatórios assim que forem criados.

## Importando o histórico (planilha ou outro sistema)

Pela própria tela, sem salvar arquivos em pastas do sistema: **Registros → Importar histórico**. O botão aparece só para quem tem a permissão *Importar histórico*, que por padrão é só o perfil **Administrador**.

1. Clique em **Baixar modelo (.csv)**. As colunas seguem as métricas configuradas no sistema, e a tela explica como preencher cada uma.
2. Preencha uma linha por culto no Excel ou no Google Sheets e salve como **CSV**.
   - A exportação da planilha antiga do **Google Forms** (aba "Respostas ao formulário", *Arquivo → Fazer download → CSV*) também é aceita diretamente.
3. Envie o arquivo. O sistema mostra uma **prévia**, sem gravar nada:
   - quantos registros são novos e quantos já existem;
   - linhas com erro;
   - ajustes automáticos;
   - tipos de culto que serão criados.
4. Escolha o que fazer com os cultos que já existem (manter ou substituir) e confirme.

Correções automáticas feitas na importação:
- nomes de culto digitados de formas diferentes (`culto fé`, `Culto Fé `, `Culto fe` → **Culto Fé**; `Culto Worship Nigth` → **Worship Night**; etc.)
- conferências e eventos (`Conferência Páscoa…`, `Conf. Flame…`) → tipo do culto + nome do evento preservado
- culto em branco: deduzido pela agenda da sede (dia + horário) ou pelo dia da semana
- datas com erro de digitação (`30/092026`), horários `18:00:00` / `19h30` → `19:30`, valores `03` → `3`, `Nenhuma` → `0`
- `Não perguntamos` e campos vazios → **não contado** (não vira zero)
- o mesmo culto repetido no arquivo → mantém o envio mais recente e avisa
- dia da semana informado que não bate com a data → vale a data, com anotação no registro
- arquivos salvos pelo Excel em português (codificação Windows-1252) são lidos corretamente

Toda importação fica registrada na **Auditoria**.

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
- **Valores em dinheiro são guardados em centavos** (inteiros), sem erro de arredondamento. A contagem guarda o valor de face de cada cédula, então desativar ou excluir uma cédula não altera o histórico.
- **Valor por pessoa** = total arrecadado ÷ público total dos cultos que têm contagem lançada.
