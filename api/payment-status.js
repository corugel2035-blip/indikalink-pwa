const { env, json, supabase, rpc } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Método não permitido.' });

  try {
    const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const paymentId = String(url.searchParams.get('paymentId') || '').trim();
    if (!paymentId) return json(res, 400, { error: 'paymentId obrigatório.' });

    const rows = await supabase(`payments?external_id=eq.${encodeURIComponent(paymentId)}&limit=1`);
    const payment = rows?.[0];
    if (!payment) return json(res, 404, { error: 'Pagamento não encontrado.' });

    if (payment.status === 'paid') return json(res, 200, { status: 'paid' });

    const mockEnabled = env('PAYMENT_MODE', 'mock') === 'mock' && env('DEV_MOCK_PAYMENTS', 'true') !== 'false';
    if (mockEnabled) {
      const created = new Date(payment.created_at).getTime();
      if (Date.now() - created > 15000) {
        await rpc('confirm_payment', { p_external_id: paymentId, p_gateway_payload: { source: 'mock_polling' } });
        return json(res, 200, { status: 'paid' });
      }
    }

    return json(res, 200, { status: payment.status || 'pending' });
  } catch (error) {
    console.error('payment-status error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};
