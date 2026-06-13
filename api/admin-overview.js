const { env, json, supabase } = require('./_utils');

function isAuthorized(req) {
  const auth = req.headers.authorization || '';
  const provided = String(auth.replace(/^Bearer\s+/i, '') || '');
  return Boolean(env('ADMIN_SECRET')) && provided === env('ADMIN_SECRET');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Metodo nao permitido.' });
  if (!isAuthorized(req)) return json(res, 401, { error: 'Nao autorizado.' });

  try {
    const [members, payments, withdrawals] = await Promise.all([
      supabase('members?select=id,name,email,ref_code,referred_by_code,status,balance,created_at&order=created_at.desc&limit=80'),
      supabase('payments?select=id,external_id,amount,status,provider,created_at,paid_at,members(name,email,ref_code)&order=created_at.desc&limit=80'),
      supabase('withdrawals?select=id,amount,pix_key,pix_type,status,requested_at,processed_at,members(name,email,ref_code)&order=requested_at.desc&limit=80')
    ]);

    const events = [
      ...payments.map((payment) => ({
        type: payment.status === 'paid' ? 'payment_paid' : 'payment_created',
        title: payment.status === 'paid' ? 'Pagamento confirmado' : 'Pix gerado',
        detail: `${payment.members?.name || 'Membro'} - ${formatMoney(payment.amount)}`,
        at: payment.paid_at || payment.created_at,
        status: payment.status
      })),
      ...withdrawals.map((withdrawal) => ({
        type: 'withdrawal',
        title: 'Saque solicitado',
        detail: `${withdrawal.members?.name || 'Membro'} - ${formatMoney(withdrawal.amount)} - ${withdrawal.pix_type}`,
        at: withdrawal.requested_at,
        status: withdrawal.status
      })),
      ...members.map((member) => ({
        type: 'member',
        title: member.status === 'active' ? 'Membro ativo' : 'Novo acesso',
        detail: `${member.name} ${member.referred_by_code ? `via ${member.referred_by_code}` : 'direto'}`,
        at: member.created_at,
        status: member.status
      }))
    ].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0)).slice(0, 80);

    return json(res, 200, {
      stats: {
        members: members.length,
        paidPayments: payments.filter((payment) => payment.status === 'paid').length,
        requestedWithdrawals: withdrawals.filter((withdrawal) => withdrawal.status === 'requested').length
      },
      events,
      members,
      payments,
      withdrawals
    });
  } catch (error) {
    console.error('admin-overview error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};

function formatMoney(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
