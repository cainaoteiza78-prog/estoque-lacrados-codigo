-- Pessoas, cartões, sessões e auditoria (Neon / Postgres).

create table if not exists pessoas (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (length(trim(nome)) >= 3),
  perfil        text not null check (perfil in ('adm', 'gestor', 'operador')),
  permissoes    text[] not null default '{}',
  ativo         boolean not null default true,
  usuario       text unique check (usuario is null or usuario = lower(usuario)),
  senha_hash    text,
  dono          boolean not null default false,
  erros_senha   int not null default 0,
  bloqueado_ate timestamptz,
  criado_em     timestamptz not null default now(),
  check (perfil <> 'operador' or usuario is null)
);
-- um só ADM principal
create unique index if not exists pessoas_um_dono on pessoas (dono) where dono;

-- só o HMAC do UID normalizado (com pepper fora do banco) + os 4 últimos caracteres para achar na lista
create table if not exists cartoes (
  id        uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references pessoas (id),
  uid_hash  text not null unique,
  uid_fim   text not null,
  apelido   text not null,
  ativo     boolean not null default true,
  criado_em timestamptz not null default now()
);
create index if not exists cartoes_pessoa on cartoes (pessoa_id);

create table if not exists sessoes (
  token_hash   text primary key,
  pessoa_id    uuid not null references pessoas (id),
  metodo       text not null check (metodo in ('cartao', 'senha')),
  criada_em    timestamptz not null default now(),
  ultimo_uso   timestamptz not null default now(),
  encerrada_em timestamptz
);
create index if not exists sessoes_pessoa on sessoes (pessoa_id) where encerrada_em is null;

create table if not exists auditoria (
  id     bigserial primary key,
  em     timestamptz not null default now(),
  quem   uuid references pessoas (id),
  acao   text not null,
  alvo   text,
  antes  jsonb,
  depois jsonb
);

-- auditoria é só de acréscimo: nem o ADM altera ou apaga
create or replace function auditoria_imutavel() returns trigger language plpgsql as $$
begin
  raise exception 'A auditoria não pode ser alterada nem apagada.';
end $$;
drop trigger if exists auditoria_imutavel on auditoria;
create trigger auditoria_imutavel before update or delete on auditoria
  for each row execute function auditoria_imutavel();

-- o ADM principal não perde perfil, permissões nem acesso, nem por SQL do app
create or replace function dono_protegido() returns trigger language plpgsql as $$
begin
  if old.dono and (not new.dono or new.perfil <> 'adm' or not new.ativo
     or not (new.permissoes @> array['buscar','guardar','retirar','devolver','compras','inventario','cadastros','historico','ver_custo','gerir_usuarios'])) then
    raise exception 'O ADM principal não perde permissões.';
  end if;
  return new;
end $$;
drop trigger if exists dono_protegido on pessoas;
create trigger dono_protegido before update on pessoas
  for each row execute function dono_protegido();
