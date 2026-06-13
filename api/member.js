const { json, supabase, getBearer, hashToken, moneyEnv, intEnv } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Método não permitido.' });

  try {
    const url = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
    const token = getBearer(req);

    if (!email || !token) return json(res, 401, { error: 'Acesso inválido.' });

    const rows = await supabase(`members?email=eq.${encodeURIComponent(email)}&status=eq.active&limit=1`);
    const member = rows?.[0];
    if (!member || member.access_token_hash !== hashToken(token)) return json(res, 401, { error: 'Acesso inválido ou conta não ativa.' });

    const refs = await supabase(`members?referred_by_code=eq.${encodeURIComponent(member.ref_code)}&order=created_at.desc&select=name,status,created_at`);
    const paidRefs = refs.filter(r => r.status === 'active');
    const commissionAmount = moneyEnv('COMMISSION_AMOUNT', 10);
    const minPaidReferrals = intEnv('MIN_PAID_REFERRALS_FOR_WITHDRAWAL', 10);
    const paidReferrals = paidRefs.length;
    const remainingForWithdrawal = Math.max(0, minPaidReferrals - paidReferrals);
    const canWithdraw = paidReferrals >= minPaidReferrals && Number(member.balance || 0) > 0;

    return json(res, 200, {
      member: {
        name: member.name,
        email: member.email,
        phone: member.phone,
        plan: member.plan,
        status: member.status,
        ref_code: member.ref_code,
        balance: Number(member.balance || 0),
        created_at: member.created_at
      },
      stats: {
        totalReferrals: refs.length,
        paidReferrals,
        commissionAmount,
        minPaidReferrals,
        remainingForWithdrawal,
        canWithdraw
      },
      referrals: refs
    });
  } catch (error) {
    console.error('member error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};
