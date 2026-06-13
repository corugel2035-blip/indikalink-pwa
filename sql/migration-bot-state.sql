alter table members add column if not exists bot_state jsonb not null default '{}'::jsonb;
