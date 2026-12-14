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

## Pedir Propostas

Os três perfis podem enviar pedidos para um CRM externo apenas a partir de fichas atribuídas ao próprio utilizador. A regra também se aplica ao Administrador. Consulte [o contrato da integração](INTEGRACAO-PROPOSTAS.md) antes de configurar o destino.

### Perfil Call Center

O Admin pode criar contas Call Center em **Utilizadores**. Este perfil consulta todos os calendários e pode criar eventos para qualquer utilizador. Em **Clientes**, cria fichas e escolhe o responsável, podendo atribuí-las a si próprio. Pode editar as fichas que lhe estão atribuídas, mesmo que tenham sido criadas por outra pessoa. As fichas que criou mas já não lhe estão atribuídas ficam em modo de leitura. Na aba **Report**, pode registar contactos, atualizar o estado e consultar o histórico apenas dos clientes que lhe estão atribuídos. Não pode editar ou apagar eventos, apagar clientes, reatribuir fichas existentes ou gerir utilizadores.

Ao atualizar uma instalação existente, corra `bun run db:push` antes de disponibilizar a nova versão. A atualização acrescenta o campo de autor da ficha; não atribui retroativamente autores a clientes anteriores.
