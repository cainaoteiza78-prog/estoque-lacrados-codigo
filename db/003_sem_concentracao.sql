-- 20/10/2026: o perfume deixa de ter concentração (pedido do dono). Se precisar, ela vai no nome.
-- Cair a coluna gerada derruba junto o check dela e o unique (marca, nome, concentração).
alter table perfumes drop column if exists concentracao;
update perfumes set data = data - 'concentration' where data ? 'concentration';
create unique index if not exists perfumes_marca_nome on perfumes(marca_id, nome_chave);
