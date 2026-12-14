# Integração · RZEnergy CRM → Greencom CRM

O botão **Clientes → Ficha de cliente → Pedir Propostas** envia a ficha guardada para o CRM de propostas mediante confirmação. A ação está disponível aos três perfis, mas apenas quando o utilizador é o responsável atual da ficha, mesmo no caso do Administrador. Fichas sem responsável ou atribuídas a outra pessoa não podem ser enviadas. Se o CRM confirmar o pedido, o RZEnergy mostra «Pedido Enviado» na ficha e não abre o Greencom. O registo original permanece no RZEnergy CRM.

## Contrato do Greencom

O botão envia um pedido servidor a servidor para `POST /api/webhooks/proposal-requests`, por HTTPS:

- `Authorization: Bearer <token partilhado>`: o Greencom valida-o contra `PROPOSAL_INBOX_TOKEN`. Nunca colocar o token em código de frontend.
- `Content-Type: application/json` e `Accept: application/json`.
- `Idempotency-Key: <UUID>`: se receber novamente a mesma chave para a mesma operação, devolver o pedido original sem o duplicar. Rejeitar a reutilização da chave com outro cliente. O RZEnergy reutiliza a chave em tentativas na mesma ficha aberta após falha; não é um mecanismo de deduplicação entre novas sessões.

Exemplo de corpo, com dados fictícios:

```json
{
  "id": "123",
  "name": "Empresa de Exemplo",
  "nif": "",
  "phone": "",
  "email": "",
  "address": "",
  "services": ["eletricidade", "gas", "solar"],
  "consumption": ""
}
```

`id` é o identificador no RZEnergy, enviado como texto. O Greencom valida o corpo estritamente: `name` é obrigatório e `source` e `client` não são aceites. Não são enviados notas internas, reports, estado da ficha ou dados de sessão do utilizador.

O RZEnergy guarda consumo, potência e fornecedor num só campo livre e envia-o em `consumption`. O Greencom deixa `power` e `supplier` vazios quando não são enviados. Se o texto exceder o limite de 250 caracteres do Greencom, o RZEnergy pede ao utilizador para o encurtar e guardar a ficha antes de reenviar. Não corta o texto automaticamente.

O Greencom responde `201` ao criar um pedido, `200` se já existir um pedido com a mesma chave para a mesma ficha, ou `409` se a chave pertencer a outra ficha. A resposta de sucesso tem este formato:

```json
{
  "id": "273fb98e-ea8c-420e-a74c-4c8ce3dfd07c",
  "url": "https://greencom.example/pedidos-de-propostas/273fb98e-ea8c-420e-a74c-4c8ce3dfd07c"
}
```

O Greencom gera a ligação a partir de `WEBSITE_URL`. O RZEnergy só aceita uma URL HTTPS da mesma origem que o endpoint. Não há sessão partilhada entre os CRMs: no Greencom, apenas Administradores podem abrir **Pedidos de propostas**. A integração cria um pedido nessa área, não um cliente nem uma proposta enviada.

## Para ativar no RZEnergy CRM

1. Configurar no `.env` privado da raiz `PROPOSAL_CRM_ENDPOINT` (URL completa do webhook HTTPS do Greencom) e `PROPOSAL_CRM_TOKEN` (o mesmo valor que `PROPOSAL_INBOX_TOKEN` no Greencom). Não partilhar o token em chat, PDF ou GitHub.
2. Reiniciar ou republicar a aplicação no ambiente onde a integração será usada. Sem configuração, o botão fica visível mas desativado. A indicação no botão verifica a presença de configuração, não a disponibilidade do sistema remoto.
3. Testar com uma ficha fictícia atribuída ao utilizador que faz o envio. Depois de confirmar, abrir **Pedidos de propostas** com uma conta de Administrador no Greencom e verificar se aparece o pedido. Se o envio der erro depois de chegar ao Greencom, verificar a lista antes de repetir; a chave é reutilizada apenas enquanto a mesma ficha estiver aberta no RZEnergy.

O RZEnergy espera até 20 segundos sem PDFs e até 35 segundos com PDFs. Se a ligação cair ou expirar, repete uma única vez com o mesmo corpo e `Idempotency-Key` (até mais 30 segundos sem PDFs ou 45 segundos com PDFs). Não segue redirecionamentos nem repete rejeições HTTP. Se não for possível confirmar a criação, a ficha mostra um erro em vez da mensagem de sucesso.

## Anexos PDF

Na ficha guardada e atribuída ao utilizador, a secção **Anexos PDF** permite guardar, descarregar e remover até 3 ficheiros (2 MiB por ficheiro). Um carregamento incompleto bloqueia o envio até ser removido ou substituído. Os links de download são assinados e válidos por 60 segundos. Retirar um anexo da ficha não elimina a cópia de pedidos já recebidos pelo Greencom.

- Ativar a tabela nova na base de dados do RZEnergy com `migrations/001-client-pdfs.sql` antes de publicar, se o ambiente não usar já a base da pré-visualização. É uma migração aditiva e reaplicável.
- Configurar `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` no `.env` privado de cada CRM. Usar buckets privados sem política de leitura pública. No bucket RZEnergy, permitir CORS para `PUT` com `content-type` a partir das origens autorizadas do RZEnergy. Pode aplicar expiração de 1 dia ao prefixo `rz-client-pdfs/stage/` para limpar carregamentos abandonados; não aplicar ao prefixo dos PDFs guardados.
- Atualizar o Greencom com o patch entregue antes de ativar o envio de anexos em produção. Sem a atualização, o Greencom rejeita pedidos com PDFs; o RZEnergy não os envia novamente sem os anexos.
- Sem PDFs, o pedido continua em JSON. Com PDFs, o corpo passa a `multipart/form-data`, com `proposal` (o mesmo JSON, como texto) e `pdf` (uma parte binária por ficheiro). O Greencom guarda uma cópia em armazenamento privado e confirma `attachmentCount` na resposta. O RZEnergy só mostra «Pedido Enviado» se o número confirmado corresponder ao envio. Não há URLs temporários nem chaves de armazenamento no corpo enviado.
