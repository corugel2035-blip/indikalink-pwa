const { env, json, moneyEnv, intEnv } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Metodo nao permitido.' });

  const paymentMode = env('PAYMENT_MODE', 'mock');
  const required = {
    SUPABASE_URL: Boolean(env('SUPABASE_URL')),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(env('SUPABASE_SERVICE_ROLE_KEY')),
    ADMIN_SECRET: Boolean(env('ADMIN_SECRET')),
    DOCUMENT_HASH_SECRET: Boolean(env('DOCUMENT_HASH_SECRET')),
    WEBHOOK_SECRET: Boolean(env('WEBHOOK_SECRET')),
    TELEGRAM_BOT_TOKEN: Boolean(env('TELEGRAM_BOT_TOKEN')),
    TELEGRAM_BOT_USERNAME: Boolean(env('TELEGRAM_BOT_USERNAME')),
    TELEGRAM_WEBHOOK_SECRET: Boolean(env('TELEGRAM_WEBHOOK_SECRET')),
    PUBLIC_SITE_URL: Boolean(env('PUBLIC_SITE_URL')),
    TELEGRAM_ADMIN_CHAT_ID: Boolean(env('TELEGRAM_ADMIN_CHAT_ID'))
  };

  const missing = Object.entries(required)
    .filter(([, present]) => !present)
    .map(([name]) => name);

  return json(res, missing.length ? 503 : 200, {
    ok: missing.length === 0,
    missing,
    paymentMode,
    mockPayments: paymentMode === 'mock' && env('DEV_MOCK_PAYMENTS', 'true') !== 'false',
    manualPixConfigured: paymentMode !== 'manual_pix' || Boolean(env('PIX_COPY_PASTE')),
    telegramBotUsername: env('TELEGRAM_BOT_USERNAME', ''),
    adminNotifications: Boolean(env('TELEGRAM_ADMIN_CHAT_ID')),
    ticketAmount: moneyEnv('TICKET_AMOUNT', 20),
    commissionAmount: moneyEnv('COMMISSION_AMOUNT', 10),
    minPaidReferralsForWithdrawal: intEnv('MIN_PAID_REFERRALS_FOR_WITHDRAWAL', 10)
  });
};
