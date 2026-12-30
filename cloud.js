// Підключення ArtClean до спільної бази Supabase.
(function () {
  const URL_ = 'https://ifkhxzdogiwwhjpcsdji.supabase.co';
  const KEY = 'sb_publishable_eWcjtCDyx02lbjzx3E6BWw_9SsohxBM'; // публічний ключ, доступ обмежують правила бази

  // Прибираємо демо-дані: далі показуємо лише те, що є в базі
  requestsData = [];
  myOrdersData = [];
  localStorage.removeItem('artclean-orders');

  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');
  const TYPES = { general: 'Генеральне', maintenance: 'Підтримуюче', repair: 'Після ремонту', office: 'Офіс' };
  const STATUS = { open: 'Шукаємо виконавця', accepted: 'Прийнято клінером', done: 'Виконано', cancelled: 'Скасовано' };
  let db = null, user = null, profile = null, signup = false, busy = false, roleSetFor = null, myWork = [];
  let applicants = {}, myReviews = {}, gotReviews = [];
  const drafts = {};

  document.body.insertAdjacentHTML('beforeend', `
  <div id="auth-modal" class="hidden" style="position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.6);padding:16px;overflow-y:auto">
    <form id="auth-form" class="max-w-sm mx-auto my-6 p-5 rounded-2xl bg-white dark:bg-slate-800 space-y-3">
      <h2 id="auth-title" class="font-black text-lg"></h2>
      <div id="auth-extra" class="space-y-3">
        <input id="auth-name" placeholder="Ім'я" maxlength="100" class="w-full p-3 rounded-xl border text-sm text-slate-800">
        <input id="auth-phone" type="tel" placeholder="Телефон" maxlength="30" class="w-full p-3 rounded-xl border text-sm text-slate-800">
        <select id="auth-role" class="w-full p-3 rounded-xl border text-sm text-slate-800"><option value="client">Я клієнт</option><option value="cleaner">Я клінер</option></select>
      </div>
      <input id="auth-email" type="text" required autocapitalize="none" autocomplete="username" placeholder="Email або номер телефону" class="w-full p-3 rounded-xl border text-sm text-slate-800">
      <input id="auth-pass" type="password" required minlength="8" placeholder="Пароль (від 8 символів)" class="w-full p-3 rounded-xl border text-sm text-slate-800">
      <p id="auth-error" class="text-xs text-rose-500"></p>
      <button id="auth-submit" class="w-full py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm"></button>
      <button type="button" id="auth-toggle" class="w-full text-xs text-teal-600 font-semibold"></button>
      <button type="button" id="auth-close" class="w-full text-xs text-slate-400">Закрити</button>
    </form>
  </div>`);

  $('theme-icon').closest('button').insertAdjacentHTML('beforebegin',
    '<button id="auth-btn" type="button" class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">Увійти</button>');

  // Перша сторінка для тих, хто ще не увійшов
  const BTN = 'width:100%;padding:15px;border-radius:14px;font-size:16px;font-weight:800;cursor:pointer;';
  document.body.insertAdjacentHTML('beforeend', `
  <div id="welcome" style="display:none;position:fixed;inset:0;z-index:1500;overflow-y:auto;background:linear-gradient(160deg,#ecfdf5,#ccfbf1);color:#0f172a">
    <div style="max-width:380px;margin:0 auto;padding:32px 24px;text-align:center;display:flex;flex-direction:column;gap:14px">
      <img src="logo-artclean.png" alt="Логотип ArtClean" style="width:132px;height:132px;margin:0 auto;border-radius:32px;object-fit:cover;box-shadow:0 12px 30px rgba(13,148,136,.3)">
      <h1 style="font-size:40px;font-weight:900;color:#0f766e;margin:0">ArtClean</h1>
      <p style="font-size:22px;font-weight:800;margin:0">Замовляй або заробляй</p>
      <p style="font-size:15px;line-height:1.5;color:#475569;margin:0 0 8px">Створи замовлення на прибирання або знаходь роботу клінером поруч.</p>
      <button type="button" id="w-client" style="${BTN}border:0;background:#059669;color:#fff">🏠 Хочу замовити прибирання</button>
      <button type="button" id="w-cleaner" style="${BTN}border:2px solid #0d9488;background:#fff;color:#0f766e">🧹 Хочу заробляти</button>
      <button type="button" id="w-login" style="${BTN}border:0;background:none;color:#0f766e;font-size:14px">Вже є акаунт? Увійти</button>
    </div>
  </div>`);
  const welcome = show => { $('welcome').style.display = show ? 'block' : 'none'; document.body.style.overflow = show ? 'hidden' : ''; };
  const register = role => { mode(true); $('auth-role').value = role; $('auth-modal').classList.remove('hidden'); };
  $('w-client').onclick = () => register('client');
  $('w-cleaner').onclick = () => register('cleaner');
  $('w-login').onclick = () => openAuth();
  // Якщо сеанс уже збережений, не показуємо першу сторінку навіть на мить
  welcome(!localStorage.getItem('sb-ifkhxzdogiwwhjpcsdji-auth-token'));

  function mode(isSignup) {
    signup = isSignup;
    $('auth-title').textContent = signup ? 'Реєстрація' : 'Вхід';
    $('auth-submit').textContent = signup ? 'Зареєструватися' : 'Увійти';
    $('auth-toggle').textContent = signup ? 'Вже є акаунт? Увійти' : 'Немає акаунта? Зареєструватися';
    $('auth-extra').classList.toggle('hidden', !signup);
    $('auth-error').textContent = '';
  }
  const openAuth = () => { mode(false); $('auth-modal').classList.remove('hidden'); };
  const closeAuth = () => $('auth-modal').classList.add('hidden');

  // Вхід за номером без SMS: номер перетворюється на технічну адресу. Номер не перевіряється.
  function parseLogin(value) {
    if (value.includes('@')) return { email: value };
    if (!/^\+?[\d\s()-]+$/.test(value)) return null;
    let d = value.replace(/\D/g, '');
    if (d.length === 10 && d.startsWith('0')) d = '38' + d;
    return /^380\d{9}$/.test(d) ? { email: `tel${d}@artclin06-netizen.github.io`, phone: '+' + d } : null;
  }

  $('auth-btn').onclick = async () => {
    if (!user) return openAuth();
    if (confirm('Вийти з акаунта?')) await db.auth.signOut();
  };
  $('auth-toggle').onclick = () => mode(!signup);
  $('auth-close').onclick = closeAuth;
  $('auth-form').onsubmit = async e => {
    e.preventDefault();
    if (!db) return ($('auth-error').textContent = 'Немає з’єднання з базою. Перевірте інтернет.');
    const login = parseLogin($('auth-email').value.trim()), password = $('auth-pass').value;
    if (!login) return ($('auth-error').textContent = 'Введіть email або номер у форматі 0XXXXXXXXX чи +380XXXXXXXXX.');
    const email = login.email;
    const submit = $('auth-submit'), label = submit.textContent;
    submit.disabled = true; submit.textContent = 'Зачекайте…'; $('auth-error').textContent = '';
    const { data, error } = signup
      ? await db.auth.signUp({ email, password, options: { data: { name: $('auth-name').value.trim(), phone: login.phone || $('auth-phone').value.trim(), role: $('auth-role').value } } })
      : await db.auth.signInWithPassword({ email, password });
    submit.disabled = false; submit.textContent = label;
    if (error) return ($('auth-error').textContent = 'Помилка: ' + error.message);
    if (!data.session) return ($('auth-error').textContent = 'Перевірте пошту й підтвердьте реєстрацію, потім увійдіть.');
    closeAuth();
  };

  function toRequest(o, d, names) {
    const comment = d?.comment || '';
    const rooms = o.rooms.match(/(\d+) кімн\., (\d+) м²/) || [];
    const when = o.scheduled_at ? new Date(o.scheduled_at) : null;
    return {
      raw: { o, d }, id: String(o.id), status: o.status, mine: o.client_id === user.id, taken: o.cleaner_id === user.id,
      title: esc(o.kind + ', ' + o.rooms), typeName: esc(o.kind),
      type: Object.keys(TYPES).find(k => TYPES[k] === o.kind) || 'general',
      clientName: esc(names[o.client_id] || 'прихований до прийняття'),
      cleanerName: esc(names[o.cleaner_id] || ''),
      city: esc(o.city), district: '', rooms: esc(rooms[1] || o.rooms), area: esc(rooms[2] || ''),
      budget: Number(o.budget), urgent: comment.includes('Терміново'),
      address: esc(d?.address || 'видно після прийняття'),
      description: esc(comment || 'Деталі видно після прийняття замовлення.'),
      date: when ? when.toLocaleDateString('uk-UA') : '', time: when ? when.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }) : '',
      extras: [], lat: 45 + (o.id * 7) % 11, lng: 45 + (o.id * 3) % 11,
      applied: o.status !== 'open' && o.cleaner_id === user.id
    };
  }

  async function load() {
    let list = [], mine = [];
    if (user) {
      const [o, d, p, a, rv] = await Promise.all([
        db.from('orders').select('*').order('created_at', { ascending: false }),
        db.from('order_details').select('order_id,address,comment'),
        db.from('profiles').select('id,name,phone,role,verified'),
        db.from('applications').select('order_id'),
        db.from('reviews').select('order_id,client_id,cleaner_id,rating,body').order('created_at', { ascending: false })
      ]);
      const error = o.error || d.error || p.error || a.error || rv.error;
      if (error) { showToast('Не вдалося завантажити дані: ' + error.message); return; }
      profile = p.data.find(x => x.id === user.id) || null;
      const names = Object.fromEntries(p.data.map(x => [x.id, [x.name, x.phone].filter(Boolean).join(', ')]));
      const details = Object.fromEntries(d.data.map(x => [x.order_id, x]));
      const all = o.data.map(x => toRequest(x, details[x.id], names));
      mine = all.filter(r => r.mine);
      const appliedIds = new Set(a.data.map(x => String(x.order_id)));
      all.forEach(r => { if (r.status === 'open') r.applied = appliedIds.has(r.id); });
      myReviews = Object.fromEntries(rv.data.filter(x => x.client_id === user.id).map(x => [String(x.order_id), x]));
      gotReviews = rv.data.filter(x => x.cleaner_id === user.id);
      const open = mine.filter(r => r.status === 'open');
      const found = await Promise.all(open.map(r => db.rpc('order_applicants', { p_id: Number(r.id) })));
      applicants = Object.fromEntries(open.map((r, i) => [r.id, found[i].data || []]));
      list = all.filter(r => !r.mine && r.status === 'open');
      myWork = all.filter(r => r.taken && r.status !== 'cancelled');
    } else { profile = null; myWork = []; applicants = {}; myReviews = {}; gotReviews = []; }
    requestsData = list; myOrdersData = mine;
    if (!list.some(r => r.id === selectedRequestId)) {
      selectedRequestId = null;
      $('request-detail-card').innerHTML = '<p class="text-xs text-center text-slate-400 py-8">Оберіть замовлення зі списку або на карті</p>';
    }
    loadNotes(true);
    applyFilters(); updateTabs(); if (!$('my-orders-list').contains(document.activeElement)) renderMyOrders(); renderWork(); renderProfile();
    if (selectedRequestId) selectRequest(selectedRequestId);
  }

  async function call(fn, args, done) {
    if (!user) return openAuth();
    if (busy) return;
    busy = true;
    const { error } = await db.rpc(fn, args);
    busy = false;
    showToast(error ? error.message : done);
    await load();
    return !error;
  }
  window.orderAction = (id, action) => call('set_order', { p_id: Number(id), p_action: action }, 'Готово');
  window.chooseCleaner = (id, cleaner) => {
    if (confirm('Обрати цього клінера? Він побачить адресу та ваші контакти.'))
      call('choose_cleaner', { p_id: Number(id), p_cleaner: cleaner }, 'Клінера обрано');
  };
  window.draftReview = (id, key, value) => { (drafts[id] ||= {})[key] = value; };
  window.sendReview = id => {
    const draft = drafts[id] || {};
    if (!draft.rating) return showToast('Оберіть оцінку');
    call('leave_review', { p_id: Number(id), p_rating: Number(draft.rating), p_body: (draft.body || '').trim() }, 'Дякуємо за відгук!');
  };

  applyToRequest = id => {
    const r = requestsData.find(x => x.id === id);
    if (r && r.status === 'open' && !r.applied) call('apply_order', { p_id: Number(id) }, 'Відгук надіслано. Клієнт обере виконавця.');
  };

  const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);

  function applicantsHtml(r) {
    if (r.status !== 'open') return '';
    const list = applicants[r.id] || [];
    if (!list.length) return '<p class="text-xs text-slate-400">Поки що ніхто не відгукнувся</p>';
    return '<p class="text-xs font-bold">Оберіть клінера:</p>' + list.map(c => `
      <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between items-center gap-2">
        <div class="text-xs"><p class="font-bold">${esc(c.name || 'Клінер')}</p>
          <p class="text-amber-500">${c.reviews_count ? `★ ${Number(c.rating).toFixed(1)} (відгуків: ${Number(c.reviews_count)})` : 'Новий клінер, відгуків ще немає'}</p>
          ${c.last_review ? `<p class="text-slate-500">«${esc(c.last_review)}»</p>` : ''}</div>
        <button onclick="chooseCleaner('${r.id}','${esc(c.cleaner_id)}')" class="px-3 py-2 rounded-xl text-xs font-bold bg-teal-600 text-white">Обрати</button>
      </div>`).join('');
  }

  function reviewHtml(r) {
    if (r.status !== 'done') return '';
    const done = myReviews[r.id];
    if (done) return `<p class="text-xs text-amber-500">Ваша оцінка: ${stars(done.rating)}</p>`;
    const d = drafts[r.id] || {};
    return `<div class="space-y-2">
      <select onchange="draftReview('${r.id}','rating',this.value)" class="w-full p-2 rounded-xl border text-sm text-slate-800"><option value="">Оцініть прибирання</option>
        ${[5, 4, 3, 2, 1].map(n => `<option value="${n}" ${d.rating == n ? 'selected' : ''}>${stars(n)}</option>`).join('')}</select>
      <textarea oninput="draftReview('${r.id}','body',this.value)" maxlength="1000" rows="2" placeholder="Ваш відгук (за бажанням)" class="w-full p-2 rounded-xl border text-sm text-slate-800">${esc(d.body)}</textarea>
      <button onclick="sendReview('${r.id}')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500 text-white">Надіслати відгук</button>
    </div>`;
  }

  handleWizardSubmit = async function (e) {
    e.preventDefault();
    if (!user) return openAuth();
    if (busy) return;
    const v = id => $(id).value.trim();
    const extras = [...document.querySelectorAll('.wiz-extra-check:checked')].map(x => x.value);
    const comment = [v('wiz-title'), $('wiz-urgent').checked && 'Терміново', v('wiz-district') && 'Район: ' + v('wiz-district'),
      extras.length && 'Послуги: ' + extras.join(', '), $('wiz-pets').checked && 'Є тварини',
      'Оплата: ' + (v('wiz-payment') === 'card' ? 'карткою' : 'готівкою'), v('wiz-desc')].filter(Boolean).join('. ').slice(0, 2000);
    busy = true;
    const { data: newId, error } = await db.rpc('create_order', {
      p_kind: TYPES[wizardSelectedType], p_city: v('wiz-city'), p_rooms: `${parseInt(v('wiz-rooms'), 10)} кімн., ${parseInt(v('wiz-area'), 10)} м²`,
      p_budget: Math.round(Number(v('wiz-budget'))), p_at: new Date(v('wiz-date') + 'T' + v('wiz-time')).toISOString(),
      p_lat: null, p_lng: null, p_address: v('wiz-address'), p_comment: comment
    });
    busy = false;
    if (error) return showToast('Не вдалося: ' + error.message);
    showToast('Замовлення опубліковано!');
    const files = [...$('wiz-photos').files];
    $('wiz-photos').value = '';
    if (files.length) uploadPhotos(String(newId), 'room', files);
    await load(); switchTab('my-orders'); goToStep(1);
  };

  renderMyOrders = function () {
    const btn = (r, a, label) => `<button onclick="orderAction('${r.id}','${a}')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700">${label}</button>`;
    $('my-orders-list').innerHTML = myOrdersData.length ? myOrdersData.map(r => `
      <div class="p-5 rounded-2xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 space-y-2">
        <div class="flex justify-between gap-2"><span class="text-xs font-bold text-emerald-600">${STATUS[r.status]}</span><span class="font-black">${r.budget} ₴</span></div>
        <h3 class="font-bold">${r.title}</h3>
        <p class="text-xs text-slate-500">№${r.id} · 📍 ${r.city}, ${r.address}<br>📅 ${r.date} ${r.time}</p>
        ${r.cleanerName ? `<p class="text-xs">Клінер: ${r.cleanerName}</p>` : ''}
        ${r.status === 'cancelled' ? '' : photoBox(r, ['open', 'accepted'].includes(r.status) ? ['room'] : [])}
        ${applicantsHtml(r)}${reviewHtml(r)}
        <div class="flex flex-wrap gap-2">${chatButton(r)}<button onclick="repeatOrder('${r.id}')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white">Замовити ще раз</button>${r.status === 'accepted' ? btn(r, 'done', 'Виконано') : ''}${['open', 'accepted'].includes(r.status) ? btn(r, 'cancel', 'Скасувати') : ''}</div>
      </div>`).join('')
      : `<p class="text-center py-12 text-slate-400">${user ? 'У вас поки немає замовлень' : 'Увійдіть, щоб бачити свої замовлення'}</p>`;
    if (user) fillPhotos();
  };

  // --- Чат між клієнтом і обраним клінером ---
  let chatOrder = null, chatTimer = null, chatShown = '';
  openChat = () => showToast('Чат доступний після того, як клієнт обере клінера.');

  async function loadChat() {
    const id = chatOrder;
    if (!id || !user) return;
    const { data, error } = await db.from('messages').select('id,sender_id,body,created_at').eq('order_id', Number(id)).order('id', { ascending: false }).limit(100);
    if (id !== chatOrder || error) return;
    const stamp = id + ':' + (data[0]?.id || 0);
    if (stamp === chatShown) return;
    chatShown = stamp;
    const box = $('chat-messages');
    box.innerHTML = data.length ? data.reverse().map(m => {
      const own = m.sender_id === user.id;
      return `<div class="flex ${own ? 'justify-end' : 'justify-start'}"><div class="max-w-[80%] p-2.5 rounded-xl ${own ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-700'}">
        <p style="overflow-wrap:anywhere">${esc(m.body)}</p><span class="text-[9px] opacity-70 block text-right">${new Date(m.created_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}</span></div></div>`;
    }).join('') : '<p class="text-center text-slate-400 py-8">Напишіть перше повідомлення</p>';
    box.scrollTop = box.scrollHeight;
  }

  window.openOrderChat = id => {
    closeChat();
    chatOrder = id;
    $('chat-messages').innerHTML = '';
    $('chat-target-name').textContent = 'Чат замовлення';
    $('chat-modal').classList.remove('hidden');
    loadChat();
    chatTimer = setInterval(() => { if (!document.hidden) loadChat(); }, 5000);
  };
  closeChat = () => {
    clearInterval(chatTimer);
    chatOrder = null; chatShown = '';
    $('chat-input').value = '';
    $('chat-modal').classList.add('hidden');
  };
  sendChatMessage = async () => {
    const body = $('chat-input').value.trim();
    if (!body || !chatOrder) return;
    $('chat-input').value = '';
    const { error } = await db.from('messages').insert({ order_id: Number(chatOrder), body: body.slice(0, 2000) });
    if (error) { $('chat-input').value = body; return showToast('Не вдалося надіслати'); }
    loadChat();
  };
  const chatButton = r => ['accepted', 'done'].includes(r.status)
    ? `<button onclick="openOrderChat('${r.id}')" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-600 text-white">💬 Чат</button>` : '';

  // --- Сповіщення ---
  let notes = [];
  $('auth-btn').insertAdjacentHTML('beforebegin', '<button id="bell" type="button" class="relative p-2 text-lg" style="display:none" aria-label="Сповіщення">🔔<span id="bell-count" style="position:absolute;top:0;right:0;min-width:16px;border-radius:8px;background:#e11d48;color:#fff;font-size:10px;font-weight:700"></span></button>');
  document.body.insertAdjacentHTML('beforeend', `<div id="notes" style="display:none;position:fixed;top:70px;left:12px;right:12px;max-width:420px;margin-left:auto;max-height:60vh;overflow-y:auto;z-index:1000" class="p-3 rounded-2xl shadow-2xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700"></div>`);

  async function loadNotes(announce) {
    $('bell').style.display = user ? '' : 'none';
    if (!user) { notes = []; $('notes').style.display = 'none'; return; }
    const { data, error } = await db.from('notifications').select('id,order_id,body,read,created_at').order('id', { ascending: false }).limit(30);
    if (error) return;
    if (announce && notes.length && data[0] && data[0].id > notes[0].id) showToast(data[0].body);
    notes = data;
    $('bell-count').textContent = notes.filter(n => !n.read).length || '';
  }

  $('bell').onclick = async () => {
    const panel = $('notes');
    if (panel.style.display !== 'none') { panel.style.display = 'none'; return; }
    await loadNotes();
    panel.innerHTML = notes.length ? notes.map(n => `<div class="py-2 border-b border-slate-100 text-xs ${n.read ? 'text-slate-400' : 'font-bold'}">${esc(n.body)}<br><span class="font-normal text-slate-400">Замовлення №${Number(n.order_id)} · ${new Date(n.created_at).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></div>`).join('')
      : '<p class="text-xs text-slate-400 text-center py-4">Сповіщень поки немає</p>';
    panel.style.display = 'block';
    if (notes.some(n => !n.read)) {
      await db.from('notifications').update({ read: true }).eq('read', false).lte('id', notes[0].id);
      $('bell-count').textContent = '';
    }
  };

  // --- Окремі сторінки клієнта та клінера ---
  const roleSwitch = $('role-cleaner-btn').parentElement;
  const showRoleSwitch = show => { roleSwitch.style.display = show ? '' : 'none'; };
  document.querySelector('main').insertAdjacentHTML('beforeend',
    '<section id="tab-my-work" class="tab-content hidden max-w-4xl mx-auto space-y-4"><h2 class="text-2xl font-black">Моя робота</h2><div id="my-work-list" class="space-y-4"></div></section>');

  updateTabs = function () {
    const tabs = currentRole === 'cleaner'
      ? [['requests', 'search', 'Замовлення'], ['my-work', 'briefcase', `Моя робота (${myWork.length})`], ['calculator', 'calculator', 'Калькулятор'], ['profile', 'user', 'Профіль']]
      : [['create', 'plus-circle', 'Замовити'], ['my-orders', 'clipboard-list', `Мої замовлення (${myOrdersData.length})`], ['calculator', 'calculator', 'Калькулятор']];
    $('tabs-container').innerHTML = tabs.map(([id, icon, label]) => `
      <button onclick="switchTab('${id}')" class="py-3 px-2 border-b-2 flex items-center gap-2 whitespace-nowrap ${currentTab === id ? 'border-teal-500 text-teal-600 font-bold' : 'border-transparent text-slate-500'}">
        <i data-lucide="${icon}" class="w-4 h-4"></i> ${label}</button>`).join('');
    lucide.createIcons();
  };

  function renderWork() {
    $('my-work-list').innerHTML = myWork.length ? myWork.map(r => `
      <div class="p-5 rounded-2xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 space-y-2">
        <div class="flex justify-between"><span class="text-xs font-bold text-emerald-600">${r.status === 'done' ? 'Виконано' : 'У роботі'}</span><span class="font-black">${r.budget} ₴</span></div>
        <h3 class="font-bold">${r.title}</h3>
        <p class="text-xs text-slate-500">📍 ${r.city}, ${r.address}<br>📅 ${r.date} ${r.time}<br>👤 ${r.clientName}</p>
        <p class="text-xs">${r.description}</p>
        ${photoBox(r, ['before', 'after'])}
        <p class="text-xs text-slate-400">Замовлення №${r.id}</p>
        ${chatButton(r)}
      </div>`).join('') : '<p class="text-center py-12 text-slate-400">Прийнятих замовлень поки немає</p>';
    fillPhotos();
  }

  function renderProfile() {
    if (!profile) return;
    $('tab-profile').innerHTML = `
      <div class="p-6 rounded-2xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 space-y-2">
        <h2 class="text-xl font-bold">${esc(profile.name || 'Без імені')}</h2>
        <p class="text-sm text-slate-500">${esc(profile.phone || 'Телефон не вказано')}</p>
        <p class="text-sm font-semibold ${profile.verified ? 'text-emerald-600' : 'text-amber-500'}">${profile.verified ? '✓ Перевірений клінер' : 'Очікує перевірки: замовлення поки недоступні'}</p>
        <p class="text-amber-500 font-bold">${gotReviews.length ? `★ ${(gotReviews.reduce((s, x) => s + x.rating, 0) / gotReviews.length).toFixed(1)} (відгуків: ${gotReviews.length})` : 'Відгуків ще немає'}</p>
        ${gotReviews.filter(x => x.body).map(x => `<p class="text-xs border-t border-slate-100 pt-2">${stars(x.rating)} ${esc(x.body)}</p>`).join('')}
      </div>`;
  }

  // --- Чек-лист прибирання ---
  const CHECKLIST = {
    general: ['Пил з усіх поверхонь, включно з важкодоступними', 'Кухня: фасади, плита, витяжка зовні', 'Санвузол: сантехніка, плитка, дзеркала', 'Підлога та плінтуси', 'Двері, вимикачі, ручки', 'Винесення сміття'],
    maintenance: ['Пил з відкритих поверхонь', 'Пилосос і вологе прибирання підлоги', 'Кухня: стільниця, плита, мийка', 'Санвузол: унітаз, раковина, дзеркало', 'Винесення сміття'],
    repair: ['Видалення будівельного пилу', 'Сліди фарби та затирки, де це безпечно для поверхні', 'Вікна, рами, підвіконня', 'Сантехніка та плитка', 'Підлога та плінтуси'],
    office: ['Столи та відкриті поверхні', 'Підлога', 'Кухонна зона', 'Санвузли', 'Винесення сміття']
  };
  $('wizard-step-1').querySelector('button[onclick="goToStep(2)"]').insertAdjacentHTML('beforebegin',
    '<div id="checklist" class="p-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-slate-900 text-xs"></div>');
  function renderChecklist() {
    $('checklist').innerHTML = '<p class="font-bold mb-1">Що входить у прибирання:</p>' + CHECKLIST[wizardSelectedType].map(x => `<p>✓ ${x}</p>`).join('');
  }
  const baseSetType = setWizardType;
  setWizardType = type => { baseSetType(type); renderChecklist(); };
  renderChecklist();

  // Ціна в замовленні рахується за тими ж ставками, що й у калькуляторі
  const baseRecalc = recalcWizardPrice;
  recalcWizardPrice = () => {
    baseRecalc();
    const rate = { general: 50, maintenance: 30, repair: 75, office: 25 }[wizardSelectedType];
    const extras = document.querySelectorAll('.wiz-extra-check:checked').length;
    $('wiz-budget').value = (Number($('wiz-area').value) || 50) * rate + extras * 350;
  };

  window.repeatOrder = id => {
    const r = myOrdersData.find(x => x.id === id);
    if (!r) return;
    const { o, d } = r.raw;
    const size = o.rooms.match(/(\d+) кімн\., (\d+) м²/);
    setWizardType(r.type);
    $('wiz-title').value = o.kind;
    if (size) { $('wiz-rooms').value = size[1]; $('wiz-area').value = size[2]; }
    $('wiz-city').value = o.city;
    $('wiz-address').value = d?.address || '';
    $('wiz-date').value = '';
    switchTab('create');
    goToStep(3);
    showToast('Оберіть нову дату й перевірте деталі');
  };

  // --- Фото приміщення та «до і після» ---
  const KINDS = { room: 'Приміщення', before: 'До', after: 'Після' };
  const photoCache = {};
  let photoTarget = null;
  document.body.insertAdjacentHTML('beforeend', '<input id="photo-input" type="file" accept="image/*" multiple style="display:none">');
  $('wiz-desc').parentElement.insertAdjacentHTML('afterend',
    '<div><label class="block text-xs font-bold text-slate-500 mb-1">Фото приміщення (до 5)</label><input id="wiz-photos" type="file" accept="image/*" multiple class="w-full text-xs"><p class="text-[11px] text-slate-500 mt-1">Їх бачать перевірені клінери. Не фотографуйте людей, документи та цінні речі.</p></div>');

  // Зменшуємо фото перед відправкою; заодно прибираються дані про місце зйомки
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error('Не вдалося обробити фото')), 'image/jpeg', 0.8));
  }

  async function uploadPhotos(orderId, kind, files) {
    let failed = 0;
    for (const file of [...files].slice(0, 5)) {
      try {
        const name = `${orderId}/${kind}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
        const { error } = await db.storage.from('order-photos').upload(name, await shrink(file), { contentType: 'image/jpeg' });
        if (error) failed++;
      } catch (e) { failed++; }
    }
    delete photoCache[orderId];
    showToast(failed ? `Не вдалося завантажити фото: ${failed}` : 'Фото додано');
    fillPhotos();
  }

  window.addPhotos = (id, kind) => { photoTarget = { id, kind }; $('photo-input').value = ''; $('photo-input').click(); };
  $('photo-input').onchange = e => {
    if (!photoTarget || !e.target.files.length) return;
    showToast('Завантажуємо фото…');
    uploadPhotos(photoTarget.id, photoTarget.kind, e.target.files);
  };

  async function getPhotos(id) {
    if (photoCache[id] && Date.now() - photoCache[id].at < 600000) return photoCache[id].items;
    const items = [];
    for (const kind of Object.keys(KINDS)) {
      const { data, error } = await db.storage.from('order-photos').list(`${id}/${kind}`);
      if (error) throw error;
      if (!data?.length) continue;
      const signed = await db.storage.from('order-photos').createSignedUrls(data.map(f => `${id}/${kind}/${f.name}`), 3600);
      if (signed.error) throw signed.error;
      signed.data.forEach(x => x.signedUrl && items.push({ kind, url: x.signedUrl }));
    }
    photoCache[id] = { at: Date.now(), items };
    return items;
  }

  const photoBox = (r, kinds) => `<div class="photos space-y-2" data-order="${r.id}" data-add="${kinds.join(',')}"></div>`;

  async function fillPhotos() {
    for (const box of document.querySelectorAll('.photos')) {
      let items;
      try { items = await getPhotos(box.dataset.order); } catch (e) { continue; }
      const add = box.dataset.add.split(',').filter(Boolean);
      box.innerHTML = Object.keys(KINDS).map(kind => {
        const list = items.filter(x => x.kind === kind);
        if (!list.length) return '';
        return `<p class="text-[11px] font-bold text-slate-400">${KINDS[kind]}</p><div class="flex gap-2 overflow-x-auto">${list.map(x =>
          `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="shrink-0"><img src="${esc(x.url)}" alt="${KINDS[kind]}" style="width:80px;height:80px;object-fit:cover;border-radius:12px"></a>`).join('')}</div>`;
      }).join('') + (add.length ? `<div class="flex flex-wrap gap-2">${add.map(kind =>
        `<button onclick="event.stopPropagation();addPhotos('${box.dataset.order}','${kind}')" class="px-3 py-1.5 rounded-xl text-xs font-bold border border-teal-500 text-teal-600">📷 ${kind === 'room' ? 'Додати фото' : 'Фото «' + KINDS[kind] + '»'}</button>`).join('')}</div>` : '');
    }
  }

  const baseSelect = selectRequest;
  selectRequest = id => {
    baseSelect(id);
    const r = requestsData.find(x => x.id === id);
    if (r) { $('request-detail-card').insertAdjacentHTML('beforeend', photoBox(r, [])); fillPhotos(); }
  };

  window.addEventListener('load', () => {
    applyFilters();
    if (!window.supabase) { welcome(false); showToast('База недоступна. Перевірте інтернет.'); return; }
    db = window.supabase.createClient(URL_, KEY);
    db.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      const next = session?.user || null;
      if (user?.id !== next?.id) { closeChat(); notes = []; $('notes').style.display = 'none'; $('bell-count').textContent = ''; }
      user = next;
      $('bell').style.display = user ? '' : 'none';
      $('auth-btn').textContent = user ? 'Вийти' : 'Увійти';
      welcome(!user);
      setTimeout(async () => {
        await load();
        showRoleSwitch(!user);
        if (profile && roleSetFor !== profile.id) {
          roleSetFor = profile.id;
          setRole(profile.role);
          if (profile.role === 'cleaner' && !profile.verified) showToast('Акаунт клінера ще не перевірений.');
        }
      }, 0);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && user) load(); });
    setInterval(() => { if (!document.hidden && user) load(); }, 30000);
  });
})();
