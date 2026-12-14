# RZEnergy CRM — Design

- **Marca**: logótipo RZEnergy (`/brand/rzenergy-logo.png`, versão escura `/brand/rzenergy-logo-dark.png`) no topo e no login; selo Iberdrola (`/brand/iberdrola.png`) no login e no rodapé.
- **Cores**: teal `#14A39A` (destaque/primária), cinzento escuro `#33373D` (texto), laranja `#F39222` e azul `#1BA3E0` (secundárias). Gradiente da marca teal→azul→laranja usado em linhas finas e no "raio".
- **Estados**: Em espera cinzento, Em tratamento amarelo, Adjudicado verde, Não Adjudicado vermelho (etiquetas pill com ponto).
- **Tipografia**: Montserrat (títulos, 600–700, tracking apertado), DM Sans (corpo, 400–500).
- **Layout**: topo fixo com logótipo + navegação em tabs sublinhadas; conteúdo max 1280px; cartões com borda fina, raio 12px, sem sombras pesadas. Rodapé com selo Iberdrola.
- **Modo claro/escuro**: classe `.dark` em `<html>`, preferência guardada em localStorage.
- **UX**: confirmações dentro do site (modal), toasts para sucesso/erro, loaders em todos os pedidos, atualização automática a cada 5s.
- **Pedidos de proposta**: ação secundária na ficha guardada, depois dos botões de edição. Disponível para os três perfis apenas quando o cliente está atribuído ao utilizador atual. A confirmação é feita na própria ficha e indica os dados enviados; sem ligação configurada, a ação fica desativada e explica porquê. Após sucesso, mostra «Pedido Enviado» na ficha, sem abrir outra página. Em caso de falha, mostra uma mensagem em português sem expor o conteúdo devolvido pelo serviço externo.
- **Anexos PDF**: secção compacta na ficha guardada, antes do envio do pedido, com lista, download e remoção; apenas para o responsável. Limite de 3 PDFs de 2 MiB por ficha. Indicar ficheiros pendentes e erros sem sair da ficha.
- **Call Center**: reutiliza o calendário geral. Em Clientes, edita as fichas que lhe estão atribuídas e consulta em modo «Só leitura» as que criou mas estão atribuídas a outra pessoa. Na criação, escolhe o responsável, podendo escolher-se a si próprio. A aba Report mantém o mesmo layout e mostra apenas os clientes atribuídos ao utilizador e o respetivo histórico.
- **Base de Dados**: aba exclusiva de administrador com modelo Excel, seletor de ficheiro, pré-visualização compacta e atribuição opcional. Usa os mesmos cartões, botões, campos, tipografia e cores do CRM. Os clientes importados sem responsável podem ser localizados pelo filtro em Clientes.
- **Gestão de clientes**: os administradores têm um filtro por responsável no mesmo cartão de pesquisa. As ações de seleção mostram o total e o botão destrutivo, com confirmação explícita. A seleção é limpa se os filtros mudarem, mas mantém-se ao mudar de página.
