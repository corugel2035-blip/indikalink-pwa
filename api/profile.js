const { json, readBody, supabase, getBearer, hashToken, cleanDigits } = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Metodo nao permitido.' });

  try {
    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const token = getBearer(req);

    if (!email || !token) return json(res, 401, { error: 'Acesso invalido.' });
    if (name && name.length < 2) return json(res, 400, { error: 'Informe um nome valido.' });
    if (phone && cleanDigits(phone).length < 10) return json(res, 400, { error: 'Informe um WhatsApp valido ou deixe em branco.' });

    const rows = await supabase(`members?email=eq.${encodeURIComponent(email)}&status=eq.active&limit=1`);
    const member = rows?.[0];
    if (!member || member.access_token_hash !== hashToken(token)) return json(res, 401, { error: 'Acesso invalido.' });

    const updated = await supabase(`members?id=eq.${member.id}`, {
      method: 'PATCH',
      body: {
        name: name || member.name,
        phone: phone || null
      }
    });

    return json(res, 200, { ok: true, member: updated?.[0] });
  } catch (error) {
    console.error('profile error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};
