-- Cada entidade tem linha própria. `data` preserva os nomes do contrato; colunas
-- geradas tornam PKs, FKs e limites verificáveis pelo Postgres, inclusive via SQL.
create sequence if not exists lotes_numero_seq start with 1;
create table if not exists estoque_controle (id int primary key check (id = 1));
insert into estoque_controle values (1) on conflict do nothing;

create table if not exists marcas (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  nome_chave text not null unique,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check (length(data->>'name') > 0),
  check (jsonb_typeof(data->'active') = 'boolean')
);
create table if not exists perfumes (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  marca_id text generated always as (data->>'brandId') stored not null references marcas(id),
  nome_chave text not null,
  concentracao text generated always as (data->>'concentration') stored not null,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  unique (marca_id, nome_chave, concentracao),
  check (concentracao in ('EDP','EDT','Parfum','Extrait','EDC','Elixir')),
  check (length(data->>'name') > 0), check (jsonb_typeof(data->'active') = 'boolean')
);
create table if not exists fornecedores (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check (length(trim(data->>'name')) > 0), check (jsonb_typeof(data->'active') = 'boolean')
);
create table if not exists secoes (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  ordem int generated always as ((data->>'order')::int) stored not null check (ordem <> 0),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check ((data->>'order')::numeric = ordem), check (length(trim(data->>'name')) > 0)
);
create table if not exists posicoes (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  codigo text generated always as (data->>'code') stored not null,
  ativa boolean generated always as ((data->>'active')::boolean) stored not null,
  secao_id text generated always as (data->>'sectionId') stored references secoes(id),
  capacidade int generated always as ((data->>'capacity')::int) stored not null check (capacidade between 1 and 999),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check ((data->>'capacity')::numeric = capacidade),
  check (codigo ~ '^[A-Z0-9]+(-[A-Z0-9]+)?$' and length(codigo) <= 8),
  check (data->>'kind' in ('nicho','secao')),
  check ((data->>'kind' = 'secao' and secao_id is not null) or
    (data->>'kind' = 'nicho' and secao_id is null and (data->>'row')::numeric between 1 and 20
      and (data->>'col')::numeric between 1 and 8
      and (data->>'row')::numeric = (data->>'row')::int
      and (data->>'col')::numeric = (data->>'col')::int
      and codigo = (data->>'row') || substr('ABCDEFGH',(data->>'col')::int,1)))
);
create unique index if not exists posicoes_codigo_ativo on posicoes(codigo) where ativa;
create table if not exists lotes (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  numero bigint generated always as ((data->>'number')::bigint) stored not null unique check (numero > 0),
  fornecedor_id text generated always as (data->>'supplierId') stored not null references fornecedores(id),
  status text generated always as (case when data->>'closedAt' is not null then 'finalizada'
    when data->>'labelsPrintedAt' is not null then 'pendente' else 'rascunho' end) stored not null,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check (data->>'date' ~ '^\d{4}-\d{2}-\d{2}$'),
  check ((data->>'freight') is null or (data->>'freight')::numeric >= 0),
  check (status in ('rascunho','pendente','finalizada')),
  check (status <> 'finalizada' or data->>'labelsPrintedAt' is not null)
);
create table if not exists itens_lote (
  lote_id text not null references lotes(id) on delete cascade,
  indice int not null check (indice >= 0), data jsonb not null,
  perfume_id text generated always as (data->>'perfumeId') stored not null references perfumes(id),
  quantidade int generated always as ((data->>'quantity')::int) stored not null check (quantidade between 1 and 200),
  volume_ml int generated always as ((data->>'volumeMl')::int) stored not null check (volume_ml between 1 and 999),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  primary key(lote_id,indice),
  check ((data->>'quantity')::numeric = quantidade), check ((data->>'volumeMl')::numeric = volume_ml),
  check ((data->>'unitCost') is null or (data->>'unitCost')::numeric >= 0),
  check ((data->>'contentMl') is null or ((data->>'contentMl')::numeric between 1 and volume_ml
    and (data->>'contentMl')::numeric = (data->>'contentMl')::int))
);
create table if not exists frascos (
  data jsonb not null,
  codigo text generated always as (data->>'code') stored primary key check (codigo ~ '^\d{4,}-\d{2,}$'),
  lote_id text generated always as (data->>'lotId') stored not null references lotes(id) on delete cascade,
  item_indice int generated always as ((data->>'itemIndex')::int) stored not null,
  posicao_id text references posicoes(id) deferrable initially deferred,
  perfume_id text generated always as (data->>'perfumeId') stored not null references perfumes(id),
  status text generated always as (data->>'status') stored not null,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  foreign key(lote_id,item_indice) references itens_lote(lote_id,indice) deferrable initially deferred,
  check (status in ('aguardando_guarda','em_estoque','retirado','extraviado')),
  check ((status = 'em_estoque') = (data->>'positionCode' is not null)),
  check ((status = 'em_estoque') = (posicao_id is not null)),
  check (data->>'contentMl' is null or ((data->>'contentMl')::numeric between 1 and 999
    and (data->>'contentMl')::numeric = (data->>'contentMl')::int)),
  check (jsonb_typeof(data->'opened') = 'boolean')
);
create index if not exists frascos_lote on frascos(lote_id);
create table if not exists movimentacoes (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  ordem bigserial unique,
  lote_id text not null references lotes(id) on delete cascade,
  frasco_codigo text generated always as (data->>'bottleCode') stored not null references frascos(codigo) deferrable initially deferred,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check (data->>'kind' in ('entrada','guarda','movimentacao','retirada','devolucao','ajuste')),
  check (data->>'via' in ('cartao','senha')),
  check ((data->>'userId')::uuid = quem)
);
create index if not exists movimentacoes_frasco on movimentacoes(frasco_codigo,ordem);
create table if not exists compras_apagadas (
  data jsonb not null,
  numero bigint generated always as ((data->>'number')::bigint) stored primary key,
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check (length(data->>'reason') >= 5), check ((data->>'bottleCount')::numeric >= 0)
);
create table if not exists insumos (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  codigo text generated always as (data->>'code') stored not null unique check (codigo ~ '^[A-Z0-9]{1,10}$'),
  nome_chave text not null unique,
  pacote int generated always as ((data->>'packSize')::int) stored not null check (pacote between 1 and 100000),
  caixa int generated always as ((data->>'boxSize')::int) stored check (caixa between pacote and 1000000),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check ((data->>'packSize')::numeric = pacote),
  check (data->>'boxSize' is null or (data->>'boxSize')::numeric = caixa),
  check (jsonb_typeof(data->'active') = 'boolean')
);
create table if not exists movimentos_insumo (
  data jsonb not null,
  id text generated always as (data->>'id') stored primary key,
  ordem bigserial unique,
  insumo_id text generated always as (data->>'supplyId') stored not null references insumos(id),
  unidades int generated always as ((data->>'units')::int) stored not null,
  saldo int generated always as ((data->>'balanceAfter')::int) stored not null check (saldo >= 0),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  check ((data->>'units')::numeric = unidades), check ((data->>'balanceAfter')::numeric = saldo),
  check (data->>'kind' in ('entrada','saida','ajuste')),
  check (data->>'kind' = 'ajuste' or unidades > 0),
  check (data->>'via' in ('cartao','senha')), check ((data->>'userId')::uuid = quem)
);
create index if not exists movimentos_insumo_saldo on movimentos_insumo(insumo_id,ordem);

-- O PDF privado fica no Blob; nenhuma URL recebida do navegador é usada sem esta autorização.
create table if not exists notas (
  lote_id text primary key references lotes(id) on delete cascade,
  caminho text not null unique, nome text not null,
  tamanho int not null check (tamanho between 1 and 10485760),
  quem uuid not null references pessoas(id), quando timestamptz not null default now()
);
create table if not exists uploads_nota (
  id uuid primary key default gen_random_uuid(),
  lote_id text not null references lotes(id) on delete cascade,
  caminho text not null unique, nome text not null,
  tamanho int not null check (tamanho between 1 and 10485760),
  quem uuid not null references pessoas(id), quando timestamptz not null default now(),
  usado boolean not null default false
);
-- Exclusão física do Blob ocorre depois do commit; falha fica disponível para tentar de novo.
create table if not exists arquivos_a_excluir (
  caminho text primary key, quem uuid not null references pessoas(id), quando timestamptz not null default now()
);

create or replace function movimento_imutavel() returns trigger language plpgsql as $$
begin
  -- Só o CASCADE de lotes passa, após a função restrita apagar o pai. UPDATE nunca passa.
  if tg_op = 'DELETE' and tg_table_name = 'movimentacoes' and pg_trigger_depth() > 1 then
    if not exists(select 1 from lotes where id = old.lote_id) and exists(
      select 1 from auditoria where acao = 'compra_apagada' and alvo = old.lote_id
        and depois->>'transacao' = txid_current()::text) then
      return old;
    end if;
  end if;
  raise exception 'Os registros não podem ser alterados nem apagados.';
end $$;
drop trigger if exists movimento_imutavel on movimentacoes;
create trigger movimento_imutavel before update or delete on movimentacoes for each row execute function movimento_imutavel();
drop trigger if exists movimento_imutavel on movimentos_insumo;
create trigger movimento_imutavel before update or delete on movimentos_insumo for each row execute function movimento_imutavel();
drop trigger if exists movimento_imutavel on compras_apagadas;
create trigger movimento_imutavel before update or delete on compras_apagadas for each row execute function movimento_imutavel();

create or replace function lote_exclusao_restrita() returns trigger language plpgsql as $$
begin
  if old.status = 'finalizada' or not exists (
    select 1 from auditoria where acao = 'compra_apagada' and alvo = old.id
      and depois->>'transacao' = txid_current()::text
  ) then
    raise exception 'Use a operação de apagar compra com sessão e motivo.';
  end if;
  return old;
end $$;
drop trigger if exists lote_exclusao_restrita on lotes;
create trigger lote_exclusao_restrita before delete on lotes for each row execute function lote_exclusao_restrita();

create or replace function apagar_compra(p_lote text, p_motivo text, p_token_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare l lotes%rowtype; autor uuid; motivo text;
begin
  -- A mesma trava usada pelas rotas protege contagem, etiquetas e exclusão.
  perform id from estoque_controle where id=1 for update;
  select s.pessoa_id into autor from sessoes s join pessoas p on p.id=s.pessoa_id
    where s.token_hash=p_token_hash and s.encerrada_em is null and p.ativo
      and s.ultimo_uso > now() - interval '5 minutes' and 'compras'=any(p.permissoes)
    for update of s,p;
  if autor is null then raise exception 'Sessão sem permissão para apagar compra.'; end if;
  select * into l from lotes where id=p_lote for update;
  if not found then raise exception 'Lote não encontrado.'; end if;
  if l.status='finalizada' then raise exception 'Compra finalizada não pode ser apagada.'; end if;
  motivo := regexp_replace(trim(p_motivo),'\s+',' ','g');
  if length(motivo)<5 then raise exception 'Explique por que a compra está sendo apagada.'; end if;
  insert into auditoria(quem,acao,alvo,antes,depois) values
    (autor,'compra_apagada',p_lote,l.data,jsonb_build_object('motivo',motivo,'transacao',txid_current()::text));
  insert into compras_apagadas(data,quem) values (
    jsonb_build_object('number',l.numero,'supplierId',l.fornecedor_id,'date',l.data->>'date',
      'bottleCount',(select count(*) from frascos where lote_id=p_lote),
      'createdBy',l.data->>'createdBy','deletedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'deletedBy',autor,'reason',motivo),autor);
  insert into arquivos_a_excluir(caminho,quem) select caminho,autor from notas where lote_id=p_lote on conflict do nothing;
  insert into arquivos_a_excluir(caminho,quem) select caminho,autor from uploads_nota where lote_id=p_lote on conflict do nothing;
  delete from lotes where id=p_lote;
end $$;
revoke all on function apagar_compra(text,text,text) from public;

-- Ordem de inserção estável, mesmo depois de alterar o cadastro.
alter table marcas add column if not exists ordem bigserial;
alter table perfumes add column if not exists ordem bigserial;
alter table fornecedores add column if not exists ordem bigserial;
alter table secoes add column if not exists ordem bigserial;
alter table posicoes add column if not exists ordem bigserial;
alter table frascos add column if not exists ordem bigserial;
alter table insumos add column if not exists ordem bigserial;
