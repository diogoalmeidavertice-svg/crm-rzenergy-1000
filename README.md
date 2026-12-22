# RZEnergy CRM

CRM comercial da RZEnergy (eletricidade, gás e solar): calendário da equipa, fichas de clientes, reports e gestão de utilizadores.

## Stack
- Bun + Vite + React 19 + Tailwind
- API Hono + oRPC
- Drizzle ORM sobre SQLite/Turso
- Autenticação: bcrypt + JWT em cookie HttpOnly (7 dias)

## Desenvolvimento
```bash
bun install
bun run db:push   # cria as tabelas
bun run dev       # http://localhost:4200
```

Variáveis de ambiente (`.env`): ligação à base de dados e `JWT_SECRET`.

## Perfis
- **Admin**: vê e gere tudo (clientes, calendários de todos, utilizadores, transferências).
- **Comercial**: vê apenas os seus clientes, eventos e reports.

No primeiro acesso, o ecrã de login pede para criar a conta de Administrador.

Na aba **Clientes**, todos os perfis podem filtrar por base de dados importada, sem alterar os clientes a que têm acesso. A importação e a gestão das bases continuam reservadas ao Administrador.

Na ficha de um cliente guardado, o botão **REPORT** regista o contacto e atualiza o estado sem sair da ficha. Pode também agendar o próximo contacto. Aplicam-se as mesmas permissões da aba **Report**.

## Pedir Propostas

Os três perfis podem enviar pedidos para um CRM externo apenas a partir de fichas atribuídas ao próprio utilizador. A regra também se aplica ao Administrador. Consulte [o contrato da integração](INTEGRACAO-PROPOSTAS.md) antes de configurar o destino.

### Perfil Call Center

O Admin pode criar contas Call Center em **Utilizadores**. Este perfil consulta todos os calendários, pode criar eventos para qualquer utilizador e editar eventos existentes de qualquer responsável. Em **Clientes**, pode editar todas as fichas e, ao criar uma, escolhe o responsável, podendo atribuí-la a si próprio. Na aba **Report**, pode registar contactos, atualizar o estado e consultar o histórico apenas dos clientes que lhe estão atribuídos. Não pode apagar eventos ou clientes, reatribuir eventos ou fichas existentes, nem gerir utilizadores.

Ao atualizar uma instalação existente, corra `bun run db:push` antes de disponibilizar a nova versão. A atualização acrescenta o campo de autor da ficha; não atribui retroativamente autores a clientes anteriores.

## Vercel (GitHub)

- O **Root Directory** do projeto Vercel deve ser a **raiz do repositório** (`.`), não `packages/web`. A configuração `vercel.json` compila o Vite e executa `deploy/build-vercel.ts` para publicar as páginas e a API Hono como uma única função Node.js. Um deploy apenas de `dist` não inclui a API.
- Em **Settings → Environment Variables → Production**, configure `DATABASE_URL` e `DATABASE_AUTH_TOKEN` para a base Turso/libSQL existente (não use um ficheiro SQLite local em Vercel), e `JWT_SECRET` (ou `BETTER_AUTH_SECRET`). Para manter o envio e anexos, configure também `PROPOSAL_CRM_ENDPOINT`, `PROPOSAL_CRM_TOKEN`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` e `WEBSITE_URL`. Não envie `.env` para o GitHub. Garanta que a base já tem o esquema e a migração de anexos antes de ativar o ambiente; ver `INTEGRACAO-PROPOSTAS.md`.
- Volte a publicar após alterar as definições. Verifique `/api/health` (deve devolver `{ "status": "ok" }`), depois abra `/clientes` e inicie sessão. Para PDFs, autorize a origem da Vercel no CORS do bucket RZEnergy e mantenha o Greencom atualizado. Se o Greencom também estiver na Vercel, o limite normal de entrada de 4,5 MB por função pode rejeitar pedidos com vários PDFs; verifique o limite do projeto Greencom.

## Instalar o CRM como aplicação (PWA)

Abra [RZEnergy CRM](https://crm-rzenergy-1000.vercel.app/) diretamente no navegador.

- **Android (Chrome):** menu ⋮ → **Adicionar ao ecrã principal** → **Instalar**.
- **iPhone (Safari):** **Partilhar** → **Adicionar ao ecrã principal** → ative **Abrir como app web**, se aparecer → **Adicionar**.
- **Windows (Edge ou Chrome):** use o ícone de instalação da barra de endereços. No Edge também pode usar **⋯ → Aplicações → Instalar este site como uma aplicação**.

A aplicação abre numa janela própria e usa a mesma conta e base de dados do site. Precisa de Internet; não guarda fichas, PDFs nem operações na cache da PWA.

## Base de Dados — importar clientes

- Em **Base de Dados**, um administrador pode descarregar o modelo Excel, selecionar um ficheiro `.xlsx` e verificar a pré-visualização antes de confirmar. Usa-se a primeira folha, com os cabeçalhos na primeira linha e até 1 000 clientes por ficheiro. O ficheiro é lido no navegador; só as linhas validadas são enviadas ao servidor para verificar duplicados e para confirmar a importação.
- Preencha **Nome da base de dados** para cada Excel (por exemplo, `BTN Negocio - Esposende`). Cada importação fica separada no **Histórico de importações**, mesmo que reutilize um nome. Os administradores podem abrir ou filtrar os clientes por base. Fichas anteriores não são agrupadas automaticamente.
- Em **Histórico de importações → Eliminar base**, o administrador pode manter os clientes no CRM, retirando só a associação à base, ou eliminar definitivamente as fichas dessa importação. Nenhuma opção vem selecionada e as outras bases não são afetadas.
- Colunas: **Nome / Empresa** (obrigatória), NIF, Telefone, Email, Morada, CPE, CUI, Potência, Escalão e Observações. Mantenha NIF, telefone, CPE e CUI como texto para preservar zeros à esquerda.
- Um CPE ou CUI repetido é assinalado como duplicado. Na ausência de ambos, comparam-se nome/empresa, NIF, telefone, email e morada com outros registos sem estes códigos. Os duplicados são ignorados por defeito. Na pré-visualização, marque os que pretende incluir ou use os botões para incluir ou ignorar todos. Cada duplicado incluído cria uma nova ficha; a importação nunca sobrescreve clientes existentes.
- Atribua toda a lista a uma pessoa, indique quantidades por responsável (por ordem do Excel, contando só as linhas a importar) ou selecione linhas para atribuir em grupo. No modo por quantidade, clique em **Atribuir por quantidade** para validar a distribuição antes de confirmar. Se não houver linhas a importar suficientes, ajuste as quantidades; não é feita uma distribuição parcial. As restantes ficam sem responsável. O resultado mostra os totais reais por pessoa. Para distribuir mais tarde, use **Clientes sem responsável**, selecione as fichas e escolha **Atribuir selecionados**. O funcionário encontra os seus clientes na aba **Clientes**.
- Numa base de dados existente, aplique as migrações em falta por ordem, incluindo `migrations/004-client-import-batches.sql` para suportar bases com nome.

## Utilizadores — perfis e acesso

Em **Utilizadores → Editar**, um administrador pode alterar o perfil de outra conta ou marcar **Inativar conta**. Inativar bloqueia novos logins e invalida sessões existentes sem apagar clientes, eventos ou reports. Para reativar, desmarque a opção; será necessário iniciar sessão novamente.

Antes de publicar numa base de dados existente, aplique uma vez `migrations/003-user-access.sql`. A migração mantém todas as contas existentes ativas.

## Chat interno

Todos os utilizadores ativos podem escrever no **Canal Geral** e trocar mensagens privadas com outro utilizador ativo. As mensagens privadas só são visíveis aos dois participantes; a navegação e a lista de conversas mostram os totais por ler. A atualização é automática, sem avisos externos.

Antes de publicar, aplique `migrations/005-chat.sql` à base de dados existente. Inativar uma conta não apaga as conversas, mas impede novos envios para essa conta. Eliminar a conta remove o seu histórico privado; as mensagens no Geral mantêm-se.
## SCRIPT — Guião e Email Tipo

Todos os utilizadores autenticados podem consultar os textos partilhados. Só os administradores podem criar e editar guiões (título e texto) e modelos de email (título, assunto e corpo). Os modelos são guardados no CRM e não enviam emails.

Antes de publicar numa instalação existente, aplique as migrações `006-script-templates.sql` e `007-script-template-email-title.sql` em falta. Os modelos anteriores continuam a mostrar o assunto no botão até receberem um título.

### PDFs de simulação nas fichas de cliente

Antes de publicar, aplique `migrations/009-client-simulations.sql`. Os dois simuladores arquivam os PDFs no mesmo armazenamento privado usado pelos anexos (`S3_*`), mas os PDFs de simulação têm um histórico próprio e não são enviados em «Pedir Propostas». As permissões são as de edição da ficha (administrador ou responsável).
