const params = new URLSearchParams(window.location.search);
const refCode = cleanInvite(params.get('ref') || '');
const form = document.getElementById('signup-form');
const submitBtn = document.getElementById('submit-btn');
const modal = document.getElementById('payment-modal');
const qr = document.getElementById('qr');
const pixCodeEl = document.getElementById('pix-code');
const copyPixBtn = document.getElementById('copy-pix');
const closeModalBtn = document.getElementById('close-modal');
const statusText = document.getElementById('payment-status-text');
const inviteInput = document.getElementById('invite-code');
let pollTimer = null;

init();

function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  document.querySelectorAll('[data-scroll]').forEach((button) => {
    button.addEventListener('click', () => document.querySelector(button.dataset.scroll)?.scrollIntoView({ behavior: 'smooth' }));
  });

  if (refCode) {
    inviteInput.value = refCode;
    document.getElementById('ref-code-label').textContent = refCode;
    document.getElementById('ref-box').classList.remove('hidden');
  }

  document.getElementById('phone').addEventListener('input', maskPhone);
  document.getElementById('document').addEventListener('input', maskCPF);
  inviteInput.addEventListener('input', () => { inviteInput.value = cleanInvite(inviteInput.value); });

  form.addEventListener('submit', submitSignup);
  copyPixBtn.addEventListener('click', copyPix);
  closeModalBtn.addEventListener('click', closeModal);
  loadConfig();
}

async function loadConfig() {
  try {
    const res = await fetch('/api/public-config');
    if (!res.ok) return;
    const config = await res.json();
    document.querySelectorAll('[data-config="appName"]').forEach((el) => { el.textContent = config.appName; });
    document.getElementById('ticket-price').textContent = formatMoney(config.ticketAmount || 20).replace(',00', '');
    document.getElementById('modal-amount').textContent = formatMoney(config.ticketAmount || 20);
  } catch (_) {}
}

async function submitSignup(event) {
  event.preventDefault();

  const payload = {
    name: document.getElementById('name').value.trim(),
    phone: document.getElementById('phone').value.trim(),
    email: document.getElementById('email').value.trim().toLowerCase(),
    document: document.getElementById('document').value.replace(/\D/g, ''),
    ref: cleanInvite(inviteInput.value)
  };

  const validation = validatePayload(payload);
  if (!validation.ok) return showToast(validation.message, true);

  submitBtn.disabled = true;
  submitBtn.textContent = 'Preparando Pix...';

  try {
    const res = await fetch('/api/create-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Nao foi possivel gerar o pagamento.');

    localStorage.setItem('indika_email', payload.email);
    localStorage.setItem('indika_token', data.panelToken);
    localStorage.setItem('indika_payment', data.paymentId);

    openPaymentModal(data);
    startPolling(data.paymentId);
  } catch (error) {
    showToast(error.message || 'Erro ao gerar Pix.', true);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Continuar para pagamento';
  }
}

function validatePayload(payload) {
  if (payload.name.length < 3) return { ok: false, message: 'Informe seu nome completo.' };
  if (payload.phone.replace(/\D/g, '').length < 10) return { ok: false, message: 'Informe um WhatsApp valido.' };
  if (!/^\S+@\S+\.\S+$/.test(payload.email)) return { ok: false, message: 'Informe um e-mail valido.' };
  if (payload.document.length !== 11) return { ok: false, message: 'Informe um CPF com 11 digitos.' };
  return { ok: true };
}

function openPaymentModal(data) {
  statusText.textContent = 'Aguardando pagamento...';
  pixCodeEl.textContent = data.pixCode || 'Codigo Pix indisponivel.';
  document.getElementById('modal-amount').textContent = formatMoney(data.amount || 20);

  if (data.qrCodeImage) {
    qr.innerHTML = `<img src="${escapeHtml(data.qrCodeImage)}" alt="QR Code Pix" />`;
  } else {
    qr.textContent = 'PIX';
  }
  modal.classList.add('open');
}

function startPolling(paymentId) {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const res = await fetch(`/api/payment-status?paymentId=${encodeURIComponent(paymentId)}`);
      const data = await res.json();
      if (!res.ok) return;

      if (data.status === 'paid') {
        clearInterval(pollTimer);
        statusText.textContent = 'Pagamento confirmado.';
        showToast('Acesso liberado.');
        setTimeout(() => window.location.href = '/dashboard.html', 900);
      }
    } catch (_) {}
  }, 3500);
}

async function copyPix() {
  await navigator.clipboard.writeText(pixCodeEl.textContent.trim());
  showToast('Codigo Pix copiado.');
}

function closeModal() {
  modal.classList.remove('open');
  if (pollTimer) clearInterval(pollTimer);
}

function maskPhone(event) {
  let v = event.target.value.replace(/\D/g, '').slice(0, 11);
  if (v.length > 6) v = `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  else if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
  event.target.value = v;
}

function maskCPF(event) {
  let v = event.target.value.replace(/\D/g, '').slice(0, 11);
  if (v.length > 9) v = `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}`;
  else if (v.length > 6) v = `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6)}`;
  else if (v.length > 3) v = `${v.slice(0, 3)}.${v.slice(3)}`;
  event.target.value = v;
}

function cleanInvite(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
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
