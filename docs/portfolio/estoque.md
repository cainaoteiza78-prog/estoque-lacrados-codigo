# Estoque de lacrados — guia técnico do original
Snapshot ab714f2. Código original lido na árvore de trabalho, não executado. Texto elaborado com IA a partir da leitura do código; revisão do proprietário pendente.

## Problema e navegação
Rastreabilidade por frasco: consultar posição, receber compra, emitir etiquetas, guardar, transferir, retirar, devolver, reconciliar e registrar movimentos. Motivação e resultados dependem de confirmação do proprietário. 

| Tarefa | Rotas |
|---|---|
| Autenticação | /entrar |
| Consulta | /, /estoque, /mapa, /codigos, /insumos, /frasco/:code |
| Movimentação | /guardar, /retirar, /devolver |
| Compras | /compras, /compras/nova, /compras/:id, /compras/:id/editar, /etiquetas |
| Conferência | /inventario, /historico, /relatorios |
| Cadastros | /perfumes, /cadastros, /pessoas |


## Código original (lido, não executado)

### Camadas
| Arquivo | Responsabilidade |
|---|---|
| src/App.tsx | hash router, Shell, guard Need verifica permissões |
| src/components/Shell.tsx | navegação e contexto de perfil |
| src/data/contract.ts | entidades, permissões, Repository |
| src/data/repo.tsx | Provider React, sessão, revisão das consultas |
| src/data/server-repo.ts | adaptador do serviço real, excluído da demo |
| src/data/demo-repo.ts | implementação local, armazenamento e arquivos IndexedDB |
| src/data/seed.ts | geração determinística de cenários |
| src/lib/scanner.tsx, scan-queue.ts | captura e fila de leituras |
| src/pages/CompraNova.tsx, CompraDetalhe.tsx | itens, estados e detalhes de compras |
| src/pages/Guardar.tsx, Retirar.tsx, Devolver.tsx | estados e formulários de movimentações |
| src/pages/Inventario.tsx | conferência de posições |
| src/pages/Historico.tsx, Relatorios.tsx | histórico e agregações |
| src/index.css | identidade visual e tokens |

## Fluxo didático
Tela recebe leitura ou entrada manual e chama Repository. O adaptador valida permissão e estado, executa transição, registra movimento. Provider sinaliza mudança e refaz consultas. Pseudocódigo ilustrativo: se permissão/estado inválido, rejeitar; caso contrário, aplicar transição e registrar evento; atualizar consulta. O guard do navegador não assegura autorização em produção; o serviço real precisa validar usuário. O código declara Neon/Blob mas não foi conectado ou usado na demo.
O manifesto declara testes de equivalência e UI; não reexecutados no original.

### Funções verificadas diretamente na fonte

| Função e caminho | Entrada | Saída | Erro | Por que existe | Tradeoff | Teste no candidato |
|---|---|---|---|---|---|---|
| storeBottles, src/data/demo-repo.ts | códigos de frasco e posição | lista de movimentos e atualização para em_estoque | permissão, frasco fora do estoque/rascunho, posição inválida ou lotada | concentra validação antes de alterar lote; deduplica códigos | estado no navegador demonstra regras, não constitui transação multiusuário | armazenar código repetido gera um movimento, nova operação na mesma posição não duplica, guardar retirado rejeitado |
| withdrawBottles, src/data/demo-repo.ts | lista de códigos | movimentos de retirada, estado retirado e posição nula | permissão, já retirado ou extraviado, rascunho | baixa rastreável e validação prévia | não comprova bloqueio concorrente do banco | retirada de fixture armazenada e rejeição de nova retirada |
| returnBottle, src/data/demo-repo.ts | código, posição, motivo, nota e condição de abertura | movimento de devolução e estado em_estoque | permissão, estado diferente de retirado, nota insuficiente, posição lotada | exige justificativa para reintroduzir unidade | regras locais e histórico não substituem autorização real no serviço | nota curta rejeitada, devolução atualiza estado/local, operador sem permissão rejeitado |

Os exemplos/testes são sintéticos da demonstração, não testes do servidor original. As descrições de função são baseadas no código lido, não em métricas de produção.

## Demo (testada localmente)
29/29 verificações de navegador: 17 destinos ADM, 5 gestor e guard de pessoas, 4 operador e guards de pessoas/compras. Mais 11/11 verificações do adaptador local: guarda, retirada, devolução, rejeições e permissões. As mutações foram verificadas no domínio, não em jornada E2E do navegador; rotas dinâmicas e demais formulários continuam parciais. Zero solicitações externas e erros de página nos testes de navegador observados. Matriz detalhada da demo fica na staging privada.
