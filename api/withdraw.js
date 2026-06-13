const { json, readBody, supabase, rpc, getBearer, hashToken, intEnv } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });

  try {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const pixKey = String(body.pixKey || '').trim();
    const pixType = String(body.pixType || 'CPF').trim().toUpperCase();
    const token = getBearer(req);

    if (!email || !token) return json(res, 401, { error: 'Acesso inválido.' });
    if (!pixKey) return json(res, 400, { error: 'Informe sua chave Pix.' });

    const rows = await supabase(`members?email=eq.${encodeURIComponent(email)}&status=eq.active&limit=1`);
    const member = rows?.[0];
    if (!member || member.access_token_hash !== hashToken(token)) return json(res, 401, { error: 'Acesso inválido.' });

    const minPaidReferrals = intEnv('MIN_PAID_REFERRALS_FOR_WITHDRAWAL', 10);
    const refs = await supabase(`members?referred_by_code=eq.${encodeURIComponent(member.ref_code)}&status=eq.active&select=id`);
    const paidReferrals = Array.isArray(refs) ? refs.length : 0;
    if (paidReferrals < minPaidReferrals) {
      return json(res, 403, {
        error: `Saque bloqueado. Você precisa de ${minPaidReferrals} indicações confirmadas para solicitar.`,
        paidReferrals,
        minPaidReferrals,
        remainingForWithdrawal: minPaidReferrals - paidReferrals
      });
    }

    const result = await rpc('request_withdrawal', {
      p_member_id: member.id,
      p_pix_key: pixKey,
      p_pix_type: pixType,
      p_min_confirmed_referrals: minPaidReferrals
    });

    return json(res, 200, { ok: true, result });
  } catch (error) {
    console.error('withdraw error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};
