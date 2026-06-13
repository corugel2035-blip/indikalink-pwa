create extension if not exists pgcrypto;

-- Remove em ambiente de teste se quiser recriar do zero.
-- drop table if exists withdrawals cascade;
-- drop table if exists commission_ledger cascade;
-- drop table if exists payments cascade;
-- drop table if exists members cascade;

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  phone text,
  telegram_id bigint unique,
  telegram_chat_id bigint,
  telegram_username text,
  bot_state jsonb not null default '{}'::jsonb,
  document_hash text,
  document_last4 text,
  plan text not null default 'ticket_20',
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  ref_code text not null unique,
  referred_by_code text,
  access_token_hash text not null,
  balance numeric(12,2) not null default 0,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique,
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(12,2) not null default 20,
  commission_amount numeric(12,2) not null default 10,
  status text not null default 'pending' check (status in ('pending','paid','expired','canceled','refunded')),
  provider text not null default 'mock',
  raw_payload jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists commission_ledger (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references members(id) on delete cascade,
  buyer_member_id uuid not null references members(id) on delete cascade,
  payment_id uuid not null unique references payments(id) on delete cascade,
  amount numeric(12,2) not null,
  status text not null default 'available' check (status in ('available','withdraw_requested','paid','reversed')),
  created_at timestamptz not null default now()
);

create table if not exists withdrawals (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  amount numeric(12,2) not null,
  pix_key text not null,
  pix_type text not null,
  status text not null default 'requested' check (status in ('requested','processing','paid','rejected')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists idx_members_ref_code on members(ref_code);
create index if not exists idx_members_referred_by_code on members(referred_by_code);
create index if not exists idx_members_telegram_id on members(telegram_id);
create index if not exists idx_payments_external_id on payments(external_id);
create index if not exists idx_payments_member_id on payments(member_id);
create index if not exists idx_commission_referrer on commission_ledger(referrer_id);
create index if not exists idx_withdrawals_member on withdrawals(member_id);

alter table members add column if not exists telegram_id bigint unique;
alter table members add column if not exists telegram_chat_id bigint;
alter table members add column if not exists telegram_username text;
alter table members add column if not exists bot_state jsonb not null default '{}'::jsonb;

alter table members enable row level security;
alter table payments enable row level security;
alter table commission_ledger enable row level security;
alter table withdrawals enable row level security;

-- Sem policies públicas: o front não fala direto com Supabase.
-- As APIs usam SUPABASE_SERVICE_ROLE_KEY e passam por validação no backend.

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists members_updated_at on members;
create trigger members_updated_at
before update on members
for each row execute function set_updated_at();

drop trigger if exists payments_updated_at on payments;
create trigger payments_updated_at
before update on payments
for each row execute function set_updated_at();

create or replace function confirm_payment(p_external_id text, p_gateway_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment payments%rowtype;
  v_buyer members%rowtype;
  v_referrer members%rowtype;
  v_inserted_commission uuid;
begin
  select * into v_payment
  from payments
  where external_id = p_external_id
  for update;

  if not found then
    raise exception 'Pagamento não encontrado: %', p_external_id;
  end if;

  if v_payment.status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true, 'payment_id', v_payment.id);
  end if;

  update payments
  set status = 'paid', paid_at = now(), raw_payload = coalesce(raw_payload, '{}'::jsonb) || coalesce(p_gateway_payload, '{}'::jsonb)
  where id = v_payment.id
  returning * into v_payment;

  update members
  set status = 'active', activated_at = coalesce(activated_at, now())
  where id = v_payment.member_id
  returning * into v_buyer;

  if v_buyer.referred_by_code is not null then
    select * into v_referrer
    from members
    where ref_code = v_buyer.referred_by_code
      and status = 'active'
      and id <> v_buyer.id
    limit 1
    for update;

    if found then
      insert into commission_ledger (referrer_id, buyer_member_id, payment_id, amount, status)
      values (v_referrer.id, v_buyer.id, v_payment.id, v_payment.commission_amount, 'available')
      on conflict (payment_id) do nothing
      returning id into v_inserted_commission;

      if v_inserted_commission is not null then
        update members
        set balance = balance + v_payment.commission_amount
        where id = v_referrer.id;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_paid', false,
    'payment_id', v_payment.id,
    'buyer_id', v_buyer.id,
    'commission_created', v_inserted_commission is not null
  );
end;
$$;

create or replace function request_withdrawal(
  p_member_id uuid,
  p_pix_key text,
  p_pix_type text,
  p_min_confirmed_referrals integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member members%rowtype;
  v_withdrawal withdrawals%rowtype;
  v_amount numeric(12,2);
  v_min_confirmed_referrals integer := greatest(coalesce(p_min_confirmed_referrals, 10), 1);
  v_confirmed_referrals integer := 0;
begin
  select * into v_member
  from members
  where id = p_member_id and status = 'active'
  for update;

  if not found then
    raise exception 'Membro não encontrado ou inativo.';
  end if;

  select count(*) into v_confirmed_referrals
  from members
  where referred_by_code = v_member.ref_code
    and status = 'active';

  if v_confirmed_referrals < v_min_confirmed_referrals then
    raise exception 'Saque bloqueado. E necessario atingir % indicacoes confirmadas para solicitar saque.', v_min_confirmed_referrals;
  end if;

  v_amount := v_member.balance;

  if v_amount < 5 then
    raise exception 'Saldo mínimo de R$5,00 para solicitar saque.';
  end if;

  update members
  set balance = 0
  where id = v_member.id;

  insert into withdrawals (member_id, amount, pix_key, pix_type, status)
  values (v_member.id, v_amount, p_pix_key, p_pix_type, 'requested')
  returning * into v_withdrawal;

  update commission_ledger
  set status = 'withdraw_requested'
  where referrer_id = v_member.id and status = 'available';

  return jsonb_build_object('ok', true, 'withdrawal_id', v_withdrawal.id, 'amount', v_amount);
end;
$$;

create or replace function process_withdrawal(p_withdrawal_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_withdrawal withdrawals%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
begin
  if v_status not in ('paid', 'rejected') then
    raise exception 'Status invalido. Use paid ou rejected.';
  end if;

  select * into v_withdrawal
  from withdrawals
  where id = p_withdrawal_id
  for update;

  if not found then
    raise exception 'Saque nao encontrado.';
  end if;

  if v_withdrawal.status <> 'requested' then
    raise exception 'Saque ja processado com status %.', v_withdrawal.status;
  end if;

  update withdrawals
  set status = v_status,
      processed_at = now()
  where id = v_withdrawal.id
  returning * into v_withdrawal;

  if v_status = 'paid' then
    update commission_ledger
    set status = 'paid'
    where referrer_id = v_withdrawal.member_id
      and status = 'withdraw_requested';
  else
    update members
    set balance = balance + v_withdrawal.amount
    where id = v_withdrawal.member_id;

    update commission_ledger
    set status = 'available'
    where referrer_id = v_withdrawal.member_id
      and status = 'withdraw_requested';
  end if;

  return jsonb_build_object(
    'ok', true,
    'withdrawal_id', v_withdrawal.id,
    'status', v_withdrawal.status,
    'amount', v_withdrawal.amount
  );
end;
$$;
