# Estoque de lacrados

Sistema orientado à rastreabilidade de cada frasco: compras, etiquetas, localização, armazenamento, retirada, devolução, inventário e histórico. Esta documentação foi elaborada com auxílio de IA a partir do código original e aguarda revisão do proprietário. A amostra pública, se aprovada, será uma seleção de código-fonte original com dados fictícios, sem os arquivos operacionais e ativos privados.

## Estrutura técnica

- `src/App.tsx` e `src/pages/`: navegação, interface, formulários, leitura de código e jornadas de estoque.
- `src/data/contract.ts`: entidades, permissões e interfaces de operações. `src/data/repo.tsx` mantém a seleção do adaptador real; `src/data/server-repo.ts` implementa o transporte para o serviço. `src/data/demo-repo.ts` é uma implementação local separada, com fixtures sintéticas; ela não substitui o backend do original.
- `api/`: rotas reais do serviço, autenticação, regras e persistência. As operações do estoque passam pelo contrato compartilhado; o servidor valida a sessão e as operações. A interface não constitui uma garantia independente de autorização.
- `db/`: migrações do esquema original, verificadas estaticamente, sem execução. Não há registros de clientes nesses arquivos revisados. Migrações podem alterar dados e precisam de validação antes de qualquer uso.
- `tests/demo-domain.ts`: teste de domínio com fixtures, não prova de equivalência ou autorização do servidor.

## Verificação local do frontend

Em um ambiente separado, com rede/instalação explicitamente autorizada e dependências verificadas pelo lockfile:

```sh
npm ci --ignore-scripts
npm run typecheck
npm run test:demo
npm run build
```

O comando `npm run dev` desta configuração serve apenas a interface local. A seleção do adaptador original permanece real; sem o serviço autorizado, as rotas dependentes da API não funcionam. Não há login de produção ou backend fake configurado por padrão nesta amostra. Não configure esta amostra com dados ou credenciais reais.

## Configuração do serviço original (referência, não execução)

As variáveis são fornecidas pelo ambiente autorizado: `DATABASE_URL` para o banco; `CARD_PEPPER` para operações de cartão/sessão; `NUVEMSHOP_STORE_ID`, `NUVEMSHOP_ACCESS_TOKEN` e `NUVEMSHOP_USER_AGENT` para a integração da loja. Nenhum valor, `.env` ou credencial é distribuído. A integração de arquivos também necessita de configuração do provedor, separada do código. Não execute migrações, scripts de administração ou integrações contra produção para avaliar a amostra.

A distribuição de código-fonte não inclui dependências instaladas, caches, bundles ou arquivos de dados. A revisão de licenças de dependências de execução encontrou um pacote declarado MIT sem texto autêntico no pacote ou na versão oficial correspondente; a redistribuição de artefatos runtime permanece bloqueada até resolver essa pendência. Nenhuma licença própria do projeto é afirmada aqui.

## Evidências e limites

Uma compilação isolada do frontend, análise TypeScript, 11 testes de domínio sintético e 26 testes de autenticação mockada foram executados com o cache de dependências verificado e sem tentativas de rede detectadas pelo guard Node. Os testes não executaram o banco, as migrações, a API real ou uma implantação. A correção de rejeição de hashes de senha malformados existe apenas na candidata privada; não foi aplicada em produção. Testes originais de integração, configurações de deploy e scripts operacionais foram retidos para revisão. Nenhum resultado de produção ou licença de ativo de terceiros é inferido desta amostra.
