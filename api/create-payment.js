const {
  env,
  json,
  readBody,
  supabase,
  hashToken,
  hashDocument,
  randomToken,
  randomRefCode,
  normalizeEmail,
  cleanDigits,
  moneyEnv,
  makeMockPixCode
} = require('./_utils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });

  try {
    const body = await readBody(req);
    const email = normalizeEmail(body.email);
    const name = String(body.name || '').trim() || email.split('@')[0] || 'Membro';
    const phone = String(body.phone || '').trim();
    const document = cleanDigits(body.document);
    const referredByCode = String(body.ref || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32) || null;
    if (!/^\S+@\S+\.\S+$/.test(email)) return json(res, 400, { error: 'Informe um e-mail válido.' });
    if (phone && cleanDigits(phone).length < 10) return json(res, 400, { error: 'Informe um WhatsApp valido ou deixe em branco.' });
    if (document && document.length !== 11) return json(res, 400, { error: 'Informe um CPF com 11 digitos ou deixe em branco.' });

    const amount = moneyEnv('TICKET_AMOUNT', 20);
    const commissionAmount = moneyEnv('COMMISSION_AMOUNT', 10);
    const panelToken = randomToken(24);
    const tokenHash = hashToken(panelToken);
    const documentHash = document ? hashDocument(document) : null;
    const documentLast4 = document ? document.slice(-4) : null;

    const existing = await supabase(`members?email=eq.${encodeURIComponent(email)}&limit=1`);
    let member = Array.isArray(existing) ? existing[0] : null;
    let validRefCode = referredByCode;

    if (validRefCode) {
      const refRows = await supabase(`members?ref_code=eq.${encodeURIComponent(validRefCode)}&limit=1`);
      const referrer = Array.isArray(refRows) ? refRows[0] : null;
      if (!referrer || referrer.email === email) validRefCode = null;
    }

    if (member && member.status === 'active') {
      return json(res, 409, { error: 'Este e-mail já possui acesso ativo. Use o painel.' });
    }

    if (member) {
      const updated = await supabase(`members?id=eq.${member.id}`, {
        method: 'PATCH',
        body: {
          name,
          phone,
          document_hash: documentHash,
          document_last4: documentLast4,
          referred_by_code: member.referred_by_code || validRefCode,
          access_token_hash: tokenHash,
          plan: 'ticket_20'
        }
      });
      member = updated[0];
    } else {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const created = await supabase('members', {
            method: 'POST',
            body: {
              name,
              email,
              phone,
              document_hash: documentHash,
              document_last4: documentLast4,
              plan: 'ticket_20',
              status: 'pending',
              ref_code: randomRefCode(),
              referred_by_code: validRefCode,
              access_token_hash: tokenHash
            }
          });
          member = created[0];
          break;
        } catch (error) {
          if (attempt === 3) throw error;
        }
      }
    }

    const paymentMode = env('PAYMENT_MODE', 'mock');
    const externalId = `pay_${Date.now()}_${randomToken(7)}`;

    const paymentRows = await supabase('payments', {
      method: 'POST',
      body: {
        external_id: externalId,
        member_id: member.id,
        amount,
        commission_amount: commissionAmount,
        status: 'pending',
        provider: paymentMode,
        raw_payload: { created_from: 'site' }
      }
    });

    let pixCode = '';
    let qrCodeImage = null;

    if (paymentMode === 'mock') {
      pixCode = makeMockPixCode(externalId, amount);
    } else if (paymentMode === 'manual_pix') {
      pixCode = env('PIX_COPY_PASTE');
      if (!pixCode) return json(res, 500, { error: 'PIX_COPY_PASTE não configurado.' });
    } else if (paymentMode === 'gateway') {
      // Integração real: conecte sua gateway aqui e retorne externalId, pixCode e qrCodeImage.
      // Mantenha qualquer API key somente em variável de ambiente da Vercel.
      return json(res, 501, { error: 'Gateway real ainda não configurada. Use PAYMENT_MODE=mock/manual_pix ou integre sua gateway em api/create-payment.js.' });
    } else {
      return json(res, 500, { error: 'PAYMENT_MODE inválido.' });
    }

    return json(res, 200, {
      paymentId: externalId,
      amount,
      pixCode,
      qrCodeImage,
      panelToken,
      memberEmail: email,
      status: paymentRows[0].status
    });
  } catch (error) {
    console.error('create-payment error', error);
    return json(res, error.status || 500, { error: error.message || 'Erro interno.' });
  }
};
