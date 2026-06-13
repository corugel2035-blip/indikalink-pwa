const loginGate = document.getElementById('login-gate');
const dashboard = document.getElementById('dashboard');
const loginEmail = document.getElementById('login-email');
const loginToken = document.getElementById('login-token');
const loginBtn = document.getElementById('login-btn');
const logoutBtn = document.getElementById('logout-btn');
const MIN_PAID_REFERRALS_DEFAULT = 10;

let session = {
  email: localStorage.getItem('indika_email') || localStorage.getItem('indica_email') || '',
  token: localStorage.getItem('indika_token') || localStorage.getItem('indica_token') || ''
};

window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (session.email && session.token) return loadDashboard();
  loginGate.classList.remove('hidden');
});

loginBtn.addEventListener('click', () => {
  session.email = loginEmail.value.trim().toLowerCase();
  session.token = loginToken.value.trim();
  if (!session.email || !session.token) return showToast('Informe e-mail e codigo de acesso.', true);
  localStorage.setItem('indika_email', session.email);
  localStorage.setItem('indika_token', session.token);
  loadDashboard();
});

logoutBtn.addEventListener('click', () => {
  localStorage.removeItem('indika_email');
  localStorage.removeItem('indika_token');
  localStorage.removeItem('indica_email');
  localStorage.removeItem('indica_token');
  location.reload();
});

document.getElementById('copy-link').addEventListener('click', async () => {
  await navigator.clipboard.writeText(document.getElementById('ref-link').value);
  showToast('Link copiado.');
});

document.getElementById('share-link').addEventListener('click', () => {
  const link = document.getElementById('ref-link').value;
  const text = `Meu convite IndikaLink: ${link}`;
  if (navigator.share) return navigator.share({ title: 'IndikaLink', text, url: link });
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
});

document.getElementById('withdraw-btn').addEventListener('click', requestWithdraw);
document.getElementById('save-profile-btn').addEventListener('click', saveProfile);
document.getElementById('profile-phone').addEventListener('input', maskPhone);

async function loadDashboard() {
  try {
    const res = await fetch(`/api/member?email=${encodeURIComponent(session.email)}`, {
      headers: { Authorization: `Bearer ${session.token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Nao foi possivel acessar o painel.');

    render(data);
    loginGate.classList.add('hidden');
    dashboard.classList.remove('hidden');
  } catch (error) {
    localStorage.removeItem('indika_email');
    localStorage.removeItem('indika_token');
    loginGate.classList.remove('hidden');
    dashboard.classList.add('hidden');
    showToast(error.message || 'Acesso invalido.', true);
  }
}

function render(data) {
  const member = data.member;
  const refs = data.referrals || [];
  const first = (member.name || 'membro').split(' ')[0];
  document.getElementById('first-name').textContent = first;
  document.getElementById('stat-total').textContent = data.stats.totalReferrals;
  document.getElementById('stat-paid').textContent = data.stats.paidReferrals;
  document.getElementById('stat-balance').textContent = formatMoney(member.balance || 0).replace(',00', '');
  document.getElementById('ref-code').textContent = member.ref_code;
  renderProfilePrompt(member);

  const minPaid = Number(data.stats.minPaidReferrals || MIN_PAID_REFERRALS_DEFAULT);
  const paidRefs = Number(data.stats.paidReferrals || 0);
  const remaining = Math.max(0, minPaid - paidRefs);
  const canWithdraw = Boolean(data.stats.canWithdraw);
  const progress = Math.min(100, Math.round((paidRefs / minPaid) * 100));

  document.getElementById('withdraw-progress-text').textContent = `${paidRefs}/${minPaid}`;
  document.getElementById('withdraw-progress-bar').style.width = `${progress}%`;
  document.getElementById('withdraw-rule-message').textContent = canWithdraw
    ? 'Saque liberado. Informe sua chave Pix para registrar a solicitacao.'
    : `Saque bloqueado. Faltam ${remaining} indicacoes confirmadas para liberar.`;

  const withdrawBtn = document.getElementById('withdraw-btn');
  withdrawBtn.disabled = !canWithdraw;
  withdrawBtn.textContent = canWithdraw ? 'Solicitar saque' : 'Saque bloqueado';

  document.getElementById('ref-link').value = `${location.origin}/?ref=${member.ref_code}`;
  renderHistory(refs, data.stats.commissionAmount);
}

function renderProfilePrompt(member) {
  const panel = document.getElementById('profile-panel');
  const nameInput = document.getElementById('profile-name');
  const phoneInput = document.getElementById('profile-phone');
  const looksTemporary = !member.name || member.name === member.email?.split('@')[0] || member.name.toLowerCase() === 'membro';

  nameInput.value = looksTemporary ? '' : member.name;
  phoneInput.value = member.phone || '';
  panel.classList.toggle('hidden', !looksTemporary && Boolean(member.phone));
}

function renderHistory(refs, commissionAmount) {
  const list = document.getElementById('history-list');
  if (!refs.length) {
    list.innerHTML = `<p class="muted-text">Nenhuma indicacao encontrada.</p>`;
    return;
  }

  list.innerHTML = refs.map((ref) => {
    const paid = ref.status === 'active';
    const commission = paid ? formatMoney(commissionAmount) : 'Pendente';
    const date = ref.created_at ? new Date(ref.created_at).toLocaleDateString('pt-BR') : '--';
    return `
      <article class="history-item ${paid ? '' : 'pending'}">
        <i></i>
        <div>
          <b>${escapeHtml(ref.name || 'Membro')}</b>
          <span>${paid ? 'Confirmada' : 'Aguardando'} - ${date}</span>
        </div>
        <em>${commission}</em>
      </article>
    `;
  }).join('');
}

async function requestWithdraw() {
  const pixKey = document.getElementById('pix-key').value.trim();
  const pixType = document.getElementById('pix-type').value;
  const btn = document.getElementById('withdraw-btn');
  if (btn.disabled) return showToast('Saque ainda bloqueado.', true);
  if (!pixKey) return showToast('Informe sua chave Pix.', true);

  btn.disabled = true;
  btn.textContent = 'Enviando...';

  try {
    const res = await fetch('/api/withdraw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`
      },
      body: JSON.stringify({ email: session.email, pixKey, pixType })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Nao foi possivel solicitar saque.');
    showToast('Saque solicitado.');
    document.getElementById('pix-key').value = '';
    await loadDashboard();
  } catch (error) {
    showToast(error.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Solicitar saque';
  }
}

async function saveProfile() {
  const name = document.getElementById('profile-name').value.trim();
  const phone = document.getElementById('profile-phone').value.trim();
  if (name && name.length < 2) return showToast('Informe um nome valido.', true);
  if (phone && phone.replace(/\D/g, '').length < 10) return showToast('Informe um WhatsApp valido ou deixe em branco.', true);

  const btn = document.getElementById('save-profile-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';

  try {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`
      },
      body: JSON.stringify({ email: session.email, name, phone })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Nao foi possivel salvar perfil.');
    showToast('Perfil salvo.');
    await loadDashboard();
  } catch (error) {
    showToast(error.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar perfil';
  }
}

function maskPhone(event) {
  let v = event.target.value.replace(/\D/g, '').slice(0, 11);
  if (v.length > 6) v = `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  else if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
  event.target.value = v;
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.toggle('error', Boolean(isError));
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
