-- CANDIDATA R20. NÃO EXECUTAR EM PRODUÇÃO SEM APROVAÇÃO, BACKUP E TESTES.
-- Sem endpoint público de cadastro: empresas remetem proposta por e-mail; admin registra.
begin;
create schema if not exists mandato_vagas_privado_r20;
revoke all on schema mandato_vagas_privado_r20 from public;
create table public.mandato_vagas_r20 (
 id bigint generated always as identity primary key,
 empresa text not null check (char_length(btrim(empresa)) between 1 and 120),
 cnpj text not null default '' check (cnpj='' or cnpj ~ '^[0-9]{14}$'),
 cargo text not null check (char_length(btrim(cargo)) between 1 and 100),
 municipio text not null check (char_length(btrim(municipio)) between 1 and 80),
 modalidade text not null default 'Presencial' check (modalidade in ('Presencial','Híbrido','Remoto')),
 area text not null check (area in ('Comércio','Agricultura','Serviços','Indústria','Educação','Saúde','Estágio e aprendizagem','Outras')),
 tipo text not null check (tipo in ('Efetivo','Temporário','Estágio','Jovem aprendiz','Outro')),
 requisitos text not null check (char_length(btrim(requisitos)) between 1 and 1000),
 prazo date not null,
 link text not null default '' check (char_length(link)<=400 and (link='' or (link ~ '^https://[^/@[:space:]?#]+([/?#].*)?$' and link !~ '[[:cntrl:][:space:]]'))),
 email text not null default '' check(char_length(email)<=160 and (email='' or email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')),
 origem text not null check (char_length(btrim(origem)) between 1 and 240),
 status text not null default 'pendente' check (status in ('pendente','correcao','aprovada','rejeitada','retirada')),
 verificada boolean not null default false,
 motivo text not null default '' check (char_length(motivo)<=500),
 criada_em timestamptz not null default now(),
 atualizada_em timestamptz not null default now(),
 check (link<>'' or email<>''),
 check ((status='aprovada')=verificada),
 check (status not in ('correcao','rejeitada','retirada') or char_length(btrim(motivo))>0)
);
create index mandato_vagas_r20_publicas_idx on public.mandato_vagas_r20(prazo) where status='aprovada' and verificada;
create table public.mandato_vagas_auditoria_r20 (
 id bigint generated always as identity primary key,
 vaga_id bigint not null references public.mandato_vagas_r20(id),
 anterior text,
 novo text not null,
 motivo text not null,
 autor uuid not null,
 criado_em timestamptz not null default now()
);
alter table public.mandato_vagas_r20 enable row level security;
alter table public.mandato_vagas_auditoria_r20 enable row level security;
revoke all on public.mandato_vagas_r20, public.mandato_vagas_auditoria_r20 from public, anon, authenticated;
grant select on public.mandato_vagas_r20, public.mandato_vagas_auditoria_r20 to authenticated;
grant insert (empresa,cnpj,cargo,municipio,modalidade,area,tipo,requisitos,prazo,link,email,origem,status,verificada,motivo) on public.mandato_vagas_r20 to authenticated;
grant update (empresa,cnpj,cargo,municipio,modalidade,area,tipo,requisitos,prazo,link,email,origem,status,verificada,motivo) on public.mandato_vagas_r20 to authenticated;
grant usage on sequence public.mandato_vagas_r20_id_seq to authenticated;
create policy vagas_r20_admin_select on public.mandato_vagas_r20 for select to authenticated using ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2');
create policy vagas_r20_admin_insert on public.mandato_vagas_r20 for insert to authenticated with check ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2' and status='pendente' and not verificada);
create policy vagas_r20_admin_update on public.mandato_vagas_r20 for update to authenticated using ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2') with check ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2');
create policy vagas_r20_audit_select on public.mandato_vagas_auditoria_r20 for select to authenticated using ((select auth.uid())='ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid and (select auth.jwt()->>'aal')='aal2');

create function mandato_vagas_privado_r20.validar_estado() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP='UPDATE' then
  if not ((old.status in ('pendente','correcao') and new.status in ('pendente','correcao','aprovada','rejeitada')) or (old.status='aprovada' and new.status='retirada')) then
   raise exception 'Transição de status não permitida';
  end if;
  -- Qualquer edição do conteúdo deve voltar à fila pendente.
  if new.status<>'pendente' and (new.empresa,new.cnpj,new.cargo,new.municipio,new.modalidade,new.area,new.tipo,new.requisitos,new.prazo,new.link,new.email,new.origem) is distinct from (old.empresa,old.cnpj,old.cargo,old.municipio,old.modalidade,old.area,old.tipo,old.requisitos,old.prazo,old.link,old.email,old.origem) then
   raise exception 'Edite a vaga na fila pendente antes de decidir';
  end if;
 elsif new.status<>'pendente' or new.verificada then
  raise exception 'Cadastro deve começar pendente';
 end if;
 if new.status in ('pendente','aprovada') and new.prazo < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Prazo vencido'; end if;
 new.atualizada_em=clock_timestamp();
 return new;
end $$;
revoke all on function mandato_vagas_privado_r20.validar_estado() from public,anon,authenticated;
create trigger mandato_vagas_r20_validar before insert or update on public.mandato_vagas_r20 for each row execute function mandato_vagas_privado_r20.validar_estado();

create function mandato_vagas_privado_r20.auditar() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is distinct from 'ca5c30ec-828e-4c95-a0b9-a415bb9b3643'::uuid or coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'Acesso administrativo MFA obrigatório'; end if;
 insert into public.mandato_vagas_auditoria_r20(vaga_id,anterior,novo,motivo,autor) values(new.id,case when TG_OP='UPDATE' then old.status else null end,new.status,new.motivo,auth.uid());
 return new;
end $$;
revoke all on function mandato_vagas_privado_r20.auditar() from public,anon,authenticated;
create trigger mandato_vagas_r20_auditar after insert or update on public.mandato_vagas_r20 for each row execute function mandato_vagas_privado_r20.auditar();

-- Projeção pública: nenhum CNPJ, origem, motivo, auditoria ou registros pendentes.
create function mandato_vagas_privado_r20.listar_publicas() returns table(id bigint,empresa text,cargo text,municipio text,modalidade text,area text,tipo text,requisitos text,prazo date,link text,email text,aprovada boolean) language sql stable security definer set search_path='' as $$
 select v.id,v.empresa,v.cargo,v.municipio,v.modalidade,v.area,v.tipo,v.requisitos,v.prazo,v.link,v.email,true
 from public.mandato_vagas_r20 v where v.status='aprovada' and v.verificada and v.prazo >= (now() at time zone 'America/Sao_Paulo')::date
 order by v.prazo,v.id limit 500
$$;
revoke all on function mandato_vagas_privado_r20.listar_publicas() from public,anon,authenticated;
grant usage on schema mandato_vagas_privado_r20 to anon,authenticated;
grant execute on function mandato_vagas_privado_r20.listar_publicas() to anon,authenticated;
create function public.mandato_vagas_publicas_r20() returns table(id bigint,empresa text,cargo text,municipio text,modalidade text,area text,tipo text,requisitos text,prazo date,link text,email text,aprovada boolean) language sql stable security invoker set search_path='' as $$
 select * from mandato_vagas_privado_r20.listar_publicas()
$$;
revoke all on function public.mandato_vagas_publicas_r20() from public,anon,authenticated;
grant execute on function public.mandato_vagas_publicas_r20() to anon,authenticated;
commit;
