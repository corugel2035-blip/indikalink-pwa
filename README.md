# IndikaLink PWA

Versao mobile/PWA do sistema de acesso, convite, recompensas e solicitacao de saque.

## O que vem pronto

- Interface mobile dark com nome IndikaLink.
- Instalavel como PWA.
- Cadastro inicial com e-mail e codigo de convite manual.
- Perfil complementar apos pagamento com nome/apelido e WhatsApp opcional.
- Captura automatica de `?ref=CODIGO`.
- Pagamento Pix mock/manual/gateway.
- Painel do usuario com codigo, link, saldo, historico e saque.
- Painel admin em `/admin.html`.
- API admin para eventos, membros, pagamentos e saques.
- Supabase com ledger de comissoes e trava contra duplicidade.

## Fluxo

```txt
Pessoa acessa /
|
Preenche cadastro e codigo de convite opcional
|
/api/create-payment cria membro e pagamento
|
Pix e exibido
|
/api/payment-status ou webhook confirma pagamento
|
confirm_payment ativa o comprador
|
Se houver indicador valido, comissao entra no saldo
|
Usuario acessa /dashboard.html
|
Admin acompanha /admin.html
```

## Variaveis

```txt
SUPABASE_URL=https://SEU_PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY

ADMIN_SECRET=uma_senha_forte
WEBHOOK_SECRET=outra_senha_forte
DOCUMENT_HASH_SECRET=outro_segredo_longo

APP_NAME=IndikaLink
SUPPORT_URL=

PAYMENT_MODE=mock
DEV_MOCK_PAYMENTS=true
PIX_COPY_PASTE=COLE_AQUI_SEU_PIX_COPIA_E_COLA

TICKET_AMOUNT=20
COMMISSION_AMOUNT=10
MIN_PAID_REFERRALS_FOR_WITHDRAWAL=10
```

As variaveis de Telegram podem ficar vazias se voce nao quiser usar bot.

## Supabase

Execute:

```txt
sql/supabase-schema.sql
```

Se voce ja tem o banco antigo, rode tambem:

```txt
sql/migration-bot-state.sql
```

## Admin

Acesse:

```txt
https://SEU_DOMINIO/admin.html
```

Informe o mesmo valor de:

```txt
ADMIN_SECRET
```

O painel mostra:

```txt
Eventos recentes
Saques
Membros
```

## Codigo de convite

Cada usuario ativo recebe um codigo alfanumerico, por exemplo:

```txt
A7K9Q2
```

Ele pode indicar de duas formas:

```txt
https://seu-dominio.vercel.app/?ref=A7K9Q2
```

ou passando apenas o codigo para a pessoa digitar no cadastro.

## Duplicar operacao

Modelo recomendado para inicio:

1. Copie o repositorio.
2. Crie outro projeto Supabase.
3. Execute o SQL.
4. Crie outro projeto Vercel.
5. Configure variaveis novas.
6. Troque `APP_NAME`, valores e dominio.

Assim cada operacao fica isolada.
