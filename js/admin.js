const adminLogin = document.getElementById('admin-login');
const adminDashboard = document.getElementById('admin-dashboard');
const adminSecretInput = document.getElementById('admin-secret');
const adminLoginBtn = document.getElementById('admin-login-btn');
const adminLogout = document.getElementById('admin-logout');
const adminList = document.getElementById('admin-list');
const adminListTitle = document.getElementById('admin-list-title');
const refreshBtn = document.getElementById('admin-refresh');
let adminSecret = localStorage.getItem('indika_admin_secret') || '';
let overview = null;
let activeTab = 'events';

window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (adminSecret) loadAdmin();
});

adminLoginBtn.addEventListener('click', () => {
  adminSecret = adminSecretInput.value.trim();
  if (!adminSecret) return showToast('Informe o ADMIN_SECRET.', true);
  localStorage.setItem('indika_admin_secret', adminSecret);
  loadAdmin();
});

adminLogout.addEventListener('click', () => {
  localStorage.removeItem('indika_admin_secret');
  adminSecret = '';
  adminDashboard.classList.add('hidden');
  adminLogout.classList.add('hidden');
  adminLogin.classList.remove('hidden');
});

refreshBtn.addEventListener('click', loadAdmin);

document.querySelectorAll('[data-tab]').forEach((button) => {
  button.addEventListener('click', () => {
    activeTab = button.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((item) => item.classList.toggle('active', item === button));
    renderTab();
  });
});

async function loadAdmin() {
  try {
    const res = await fetch('/api/admin-overview', {
      headers: { Authorization: `Bearer ${adminSecret}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Nao foi possivel carregar admin.');
    overview = data;
    renderStats(data.stats);
    renderTab();
    adminLogin.classList.add('hidden');
    adminDashboard.classList.remove('hidden');
    adminLogout.classList.remove('hidden');
  } catch (error) {
    showToast(error.message, true);
    adminLogin.classList.remove('hidden');
    adminDashboard.classList.add('hidden');
  }
}

function renderStats(stats) {
  document.getElementById('admin-members').textContent = stats.members;
  document.getElementById('admin-paid').textContent = stats.paidPayments;
  document.getElementById('admin-withdrawals').textContent = stats.requestedWithdrawals;
  document.getElementById('admin-today').textContent = `${stats.paidPayments + stats.requestedWithdrawals} eventos`;
}

function renderTab() {
  if (!overview) return;
  if (activeTab === 'events') return renderEvents();
  if (activeTab === 'withdrawals') return renderWithdrawals();
  return renderMembers();
}

function renderEvents() {
  adminListTitle.textContent = 'Eventos recentes';
  adminList.innerHTML = overview.events.map((event) => `
    <article class="admin-item ${event.type === 'withdrawal' ? 'warn' : ''}">
      <i></i>
      <div>
        <b>${escapeHtml(event.title)}</b>
        <span>${escapeHtml(event.detail)}</span>
      </div>
      <em>${formatDate(event.at)}</em>
    </article>
  `).join('') || `<p class="muted-text">Nenhum evento encontrado.</p>`;
}

function renderWithdrawals() {
  adminListTitle.textContent = 'Saques';
  adminList.innerHTML = overview.withdrawals.map((withdrawal) => `
    <article class="admin-item ${withdrawal.status === 'requested' ? 'warn' : ''}">
      <i></i>
      <div>
        <b>${escapeHtml(withdrawal.members?.name || 'Membro')} - ${formatMoney(withdrawal.amount)}</b>
        <span>${escapeHtml(withdrawal.pix_type)}: ${escapeHtml(maskPix(withdrawal.pix_key))} - ${escapeHtml(withdrawal.status)}</span>
      </div>
      <em>${formatDate(withdrawal.requested_at)}</em>
    </article>
  `).join('') || `<p class="muted-text">Nenhum saque encontrado.</p>`;
}

function renderMembers() {
  adminListTitle.textContent = 'Membros';
  adminList.innerHTML = overview.members.map((member) => `
    <article class="admin-item ${member.status !== 'active' ? 'warn' : ''}">
      <i></i>
      <div>
        <b>${escapeHtml(member.name || 'Membro')}</b>
        <span>${escapeHtml(member.email)} - ${escapeHtml(member.ref_code)} - ${escapeHtml(member.status)}</span>
      </div>
      <em>${formatDate(member.created_at)}</em>
    </article>
  `).join('') || `<p class="muted-text">Nenhum membro encontrado.</p>`;
}

function maskPix(value) {
  const text = String(value || '');
  if (text.length <= 7) return text;
  return `${text.slice(0, 3)}***${text.slice(-4)}`;
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(value) {
  if (!value) return '--';
  return new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.toggle('error', Boolean(isError));
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
