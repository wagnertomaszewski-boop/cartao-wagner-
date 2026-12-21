create table public.oportunidades_emprego (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 empresa text not null check (char_length(trim(empresa)) between 1 and 120),
 cnpj text not null default '' check (cnpj = '' or (cnpj ~ '^[0-9./-]+$' and char_length(regexp_replace(cnpj,'[^0-9]','','g'))=14)),
 origem text not null check (char_length(origem)<=160 and origem ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 cargo text not null check (char_length(trim(cargo)) between 1 and 100),
 municipio text not null check (char_length(trim(municipio)) between 1 and 80),
 modalidade text not null check (modalidade in ('Presencial','Híbrido','Remoto')),
 area text not null check (area in ('Comércio','Agricultura','Serviços','Indústria','Educação','Saúde','Estágio e aprendizagem','Outras')),
 tipo text not null check (tipo in ('Efetivo','Temporário','Estágio','Jovem aprendiz','Outro')),
 requisitos text not null check (char_length(trim(requisitos)) between 1 and 1000),
 prazo date not null,
 link text not null default '' check (link='' or (char_length(link)<=400 and link ~ '^https://[^[:space:]@/]+(/[^[:space:]]*|\?[^[:space:]]*|#[^[:space:]]*)?$')),
 email text not null default '' check (email='' or (char_length(email)<=160 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
 estado text not null default 'pendente' check (estado in ('pendente','aprovada','rejeitada','retirada')),
 revisada_em timestamptz,
 check (link<>'' or email<>'')
);
alter table public.oportunidades_emprego enable row level security;
revoke all on public.oportunidades_emprego from public,anon,authenticated;
grant insert (empresa,cnpj,origem,cargo,municipio,modalidade,area,tipo,requisitos,prazo,link,email) on public.oportunidades_emprego to anon;
grant select (empresa,cargo,municipio,modalidade,area,tipo,requisitos,prazo,link,email,estado) on public.oportunidades_emprego to anon;
grant select on public.oportunidades_emprego to authenticated;
grant update (estado,revisada_em) on public.oportunidades_emprego to authenticated;
create policy oportunidade_receber on public.oportunidades_emprego for insert to anon with check (estado='pendente' and revisada_em is null and prazo >= (now() at time zone 'America/Sao_Paulo')::date and prazo <= (now() at time zone 'America/Sao_Paulo')::date + 365);
create policy oportunidade_publicar on public.oportunidades_emprego for select to anon using (estado='aprovada' and prazo >= (now() at time zone 'America/Sao_Paulo')::date);
create policy oportunidade_admin_ler on public.oportunidades_emprego for select to authenticated using ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid);
create policy oportunidade_admin_revisar on public.oportunidades_emprego for update to authenticated using ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2') with check ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2' and (estado<>'aprovada' or prazo >= (now() at time zone 'America/Sao_Paulo')::date));
create index oportunidades_estado_prazo on public.oportunidades_emprego(estado,prazo);
create unique index oportunidades_submissao_duplicada on public.oportunidades_emprego(lower(origem),lower(empresa),lower(cargo),lower(municipio),prazo);
comment on table public.oportunidades_emprego is 'Anúncios enviados pelo empregador; publicação somente após revisão administrativa com MFA. CNPJ e origem privados.';
