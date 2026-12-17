/* ==================== 包裹管家 · 核心逻辑 ==================== */
(() => {
  'use strict';

  const API_BASE = 'https://api.qsxfr.top/API/kdcx.php';
  const STORAGE_KEY = 'parcelhub_packages_v1';
  const THEME_KEY = 'parcelhub_theme';

  // 快递公司元数据
  const COMPANIES = {
    shunfeng:       { name: '顺丰速运',   short: 'SF',   color: '#111827' },
    zhongtong:      { name: '中通快递',   short: '中通', color: '#0b67cd' },
    yuantong:       { name: '圆通速递',   short: 'YT',   color: '#e60012' },
    shentong:       { name: '申通快递',   short: 'STO',  color: '#2f80ed' },
    yunda:          { name: '韵达快递',   short: 'YD',   color: '#e4002b' },
    jtexpress:      { name: '极兔速递',   short: 'JT',   color: '#d6001c' },
    jd:             { name: '京东物流',   short: 'JD',   color: '#e1251b' },
    ems:            { name: 'EMS',        short: 'EMS',  color: '#00843d' },
    youzhengguonei: { name: '中国邮政',   short: '邮政', color: '#00843d' },
    debang:         { name: '德邦快递',   short: '德邦', color: '#ff7300' },
    kuayue:         { name: '跨越速运',   short: '跨越', color: '#0b4ea2' },
  };

  // 状态元数据
  const STATUS = {
    transit:    { label: '运输中', color: 'var(--transit)',    icon: 'i-truck'  },
    delivering: { label: '派送中', color: 'var(--delivering)', icon: 'i-truck'  },
    signed:     { label: '已签收', color: 'var(--signed)',     icon: 'i-check'  },
    exception:  { label: '异常',   color: 'var(--exception)',  icon: 'i-alert'  },
    archived:   { label: '已归档', color: 'var(--archived)',   icon: 'i-archive'},
  };
  const STATUS_ORDER = ['transit', 'delivering', 'signed', 'exception', 'archived'];

  // ---------- 工具 ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function toast(msg, ms = 2400) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  function companyMeta(code, name) {
    if (COMPANIES[code]) return COMPANIES[code];
    if (name) {
      for (const k in COMPANIES) {
        if (name.includes(COMPANIES[k].name.slice(0, 2)) || COMPANIES[k].name.includes(name.slice(0, 2))) return COMPANIES[k];
      }
      return { name, short: name.slice(0, 2), color: '#6366f1' };
    }
    return { name: '其他快递', short: '快', color: '#6366f1' };
  }

  function classifyStatus(text = '') {
    // “派送异常”等描述同时包含派送与异常，异常应优先于其他状态。
    if (/异常|疑难|退回|拒签|丢失|破损|问题|滞留|失败/.test(text)) return 'exception';
    if (/签收|已取件|已领取|完成/.test(text)) return 'signed';
    if (/派送|派件|投递|配送|快递员/.test(text)) return 'delivering';
    return 'transit';
  }

  function formatDate(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function shiftHours(h) { const d = new Date(); d.setHours(d.getHours() + h); return formatDate(d); }
  function shortTime(full) {
    if (!full) return '';
    const text = String(full).trim();
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(5, 16) : text.slice(0, 11);
  }

  // ---------- 数据层 ----------
  let packages = [];
  let filterStatus = 'all';
  let searchKey = '';
  let currentDetailId = null;
  let currentEditId = null;

  function loadPackages() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const stored = JSON.parse(raw);
        if (!Array.isArray(stored)) throw new Error('本地数据格式无效');
        packages = stored.filter(p => p && typeof p === 'object').map(p => ({
          ...p,
          traces: Array.isArray(p.traces) ? p.traces.filter(t => t && typeof t === 'object') : [],
        }));
        return;
      }
    } catch (e) {
      console.warn('读取本地数据失败', e);
      // 不覆盖损坏的原始数据，避免用户失去手动恢复的可能。
      packages = [];
      return;
    }
    packages = demoPackages();
    savePackages();
  }
  function savePackages() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(packages)); }
    catch (e) { toast('保存失败：浏览器无法写入本地存储'); }
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function demoPackages() {
    const mk = (code, number, status, statusText, traces, note) => ({
      id: uid(), number, company: code, companyName: COMPANIES[code]?.name || '快递',
      status, statusText,
      updateTime: traces[0]?.time || shiftHours(-2),
      traces: traces.map(t => ({ time: t[0], text: t[1] })),
      note: note || '', phone: '', notify: false, archived: false, demo: true,
      addedAt: Date.now(), lastCheck: Date.now(),
    });
    return [
      mk('shunfeng', 'SF0000000000', 'delivering', '派送中', [
        [shiftHours(-1),  '快件正在派送中，快递员【示例快递员 138****0000】正在为您配送，请保持电话畅通'],
        [shiftHours(-4),  '快件到达【示例市示例区营业部】'],
        [shiftHours(-9),  '快件离开【示例市集散点】，正在发往下一站'],
        [shiftHours(-20), '【示例市】揽收成功，顺丰速运已收取快件'],
      ], '示例包裹'),
      mk('zhongtong', '773000000000000', 'signed', '已签收', [
        [shiftHours(-30), '您的快件已派送至【示例驿站】，凭取件码领取'],
        [shiftHours(-34), '快件正在派送中，请准备签收'],
        [shiftHours(-38), '快件到达【示例县邮政支局】'],
        [shiftHours(-52), '【示例市】快件已发出，下一站【示例县集散点】'],
      ], ''),
      mk('jtexpress', 'JT0000000000000', 'transit', '运输中', [
        [shiftHours(-6),  '快件离开【示例市中转场】，发往【示例市中转场】'],
        [shiftHours(-12), '快件到达【示例市中转场】'],
        [shiftHours(-26), '【示例市】揽收成功'],
      ], '网购'),
      mk('yuantong', 'YT0000000000000', 'exception', '派送异常', [
        [shiftHours(-3),  '派送失败：收件人电话无法接通，请尽快联系快递员'],
        [shiftHours(-8),  '快件到达【示例市网点】'],
        [shiftHours(-22), '【示例市】揽收成功'],
      ], ''),
      mk('jd', 'JDVA000000000000', 'transit', '运输中', [
        [shiftHours(-5),  '商品已出库，等待揽收'],
        [shiftHours(-14), '订单已发货，京东物流已接单'],
      ], '京东自营'),
    ];
  }

  // ---------- API 解析 ----------
  function parseApiResponse(text, fallbackNumber = '') {
    if (!text || !text.trim()) return { ok: false, msg: '接口返回为空' };
    if (/未查询到|查询不到|暂无物流|未收录/.test(text)) return { ok: false, msg: '未查询到物流信息，请检查单号或补充手机号后四位' };

    const grab = (re) => { const m = text.match(re); return m ? m[1].trim() : ''; };
    const number = grab(/运单号[：:]\s*([^\n]+)/);
    const companyFull = grab(/快\s*递[：:]\s*([^\n（]+)/) || grab(/快递查询\s*·\s*([^\n━]+)/);
    const code = grab(/快\s*递[：:][^\n（]*（([^）]+)）/) || '';
    let statusText = grab(/状\s*态[：:]\s*([^\n]+)/);
    const updateTime = grab(/更新时间[：:]\s*([^\n]+)/);

    const traces = [];
    let inTrace = false;
    text.split('\n').forEach((line) => {
      if (line.includes('【物流轨迹】')) { inTrace = true; return; }
      if (!inTrace) return;
      const m = line.match(/^(\d{2}-\d{2}\s+\d{2}:\d{2})[\u3000\s]+(.+)$/);
      if (m) traces.push({ time: m[1].trim(), text: m[2].trim() });
      else if (/^\d{2}-\d{2}/.test(line.trim())) {
        const parts = line.trim().split(/[\u3000\s]{2,}/);
        if (parts.length >= 2) traces.push({ time: parts[0], text: parts.slice(1).join(' ') });
      }
    });

    if (!statusText) statusText = traces[0]?.text || '运输中';
    if (!traces.length) return { ok: false, msg: '查到单号但暂无轨迹，请稍后再试' };

    const meta = companyMeta(code, companyFull);
    return { ok: true, number: number || fallbackNumber, company: code || '', companyName: meta.name, statusText, updateTime: updateTime || traces[0].time, traces };
  }

  async function queryApi(number, company, phone) {
    const normalizedNumber = number.trim();
    const params = new URLSearchParams({ num: normalizedNumber });
    if (company) params.set('com', company);
    if (phone) params.set('phone', phone.trim());
    const res = await fetch(`${API_BASE}?${params.toString()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`网络异常 (${res.status})`);
    return parseApiResponse(await res.text(), normalizedNumber);
  }

  // ---------- 渲染 ----------
  function renderSummary() {
    const counts = { all: packages.filter(p => !p.archived).length };
    STATUS_ORDER.slice(0, 4).forEach(s => { counts[s] = packages.filter(p => !p.archived && p.status === s).length; });
    $('#summary').innerHTML = `
      <div class="stat s-all"><div class="stat-num">${counts.all}</div><div class="stat-label">在管快递</div></div>
      <div class="stat s-transit"><div class="stat-num">${counts.transit}</div><div class="stat-label">运输中</div></div>
      <div class="stat s-delivering"><div class="stat-num">${counts.delivering}</div><div class="stat-label">派送中</div></div>
      <div class="stat s-signed"><div class="stat-num">${counts.signed}</div><div class="stat-label">已签收</div></div>`;
  }

  function visiblePackages() {
    let list = packages.slice();
    if (filterStatus === 'archived') list = list.filter(p => p.archived);
    else list = list.filter(p => !p.archived && (filterStatus === 'all' || p.status === filterStatus));
    if (searchKey) {
      const k = searchKey.toLowerCase();
      list = list.filter(p => [p.number, p.companyName, p.note, p.statusText].some(v => String(v || '').toLowerCase().includes(k)));
    }
    return list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }

  function renderPackageCard(p) {
    const st = STATUS[p.status] || STATUS.transit;
    const cm = companyMeta(p.company, p.companyName);
    const latest = p.traces?.[0];
    return `
      <article class="pkg-card" style="--status-color:${st.color}" data-id="${p.id}">
        <div class="pkg-top">
          <div class="cargo-badge" style="background:${cm.color}">${esc(cm.short)}</div>
          <div class="pkg-meta">
            <div class="pkg-company">${esc(cm.name)}</div>
            <div class="pkg-number">${esc(p.number)}</div>
          </div>
          <span class="status-badge">${esc(p.statusText || st.label)}</span>
        </div>
        <div class="pkg-bottom">
          <svg class="ic"><use href="#${st.icon}"/></svg>
          <div class="pkg-latest">${esc(latest?.text || '暂无物流轨迹')}</div>
          <div class="pkg-time">${esc(shortTime(p.updateTime) || (latest ? latest.time : ''))}</div>
        </div>
        ${p.note ? `<div class="pkg-note"><svg class="ic"><use href="#i-edit"/></svg>${esc(p.note)}</div>` : ''}
      </article>`;
  }

  function renderList() {
    renderSummary();
    const list = visiblePackages();
    const box = $('#packageList');
    if (!list.length) {
      box.innerHTML = `<div class="empty"><div class="empty-icon"><svg class="ic"><use href="#i-box"/></svg></div><h3>${searchKey ? '没有匹配的快递' : '这里还没有快递'}</h3><p>${searchKey ? '换个关键词试试' : '点击右下角 + 或前往「查询」添加你的第一个快递'}</p></div>`;
      return;
    }
    if (filterStatus === 'all' && !searchKey) {
      let html = '';
      STATUS_ORDER.forEach(s => {
        const group = list.filter(p => p.status === s);
        if (!group.length) return;
        html += `<div class="group-title">${STATUS[s].label} · ${group.length}</div>`;
        html += group.map(renderPackageCard).join('');
      });
      box.innerHTML = html;
    } else {
      box.innerHTML = list.map(renderPackageCard).join('');
    }
  }

  function renderDetail() {
    const p = packages.find(x => x.id === currentDetailId);
    if (!p) return;
    const st = STATUS[p.status] || STATUS.transit;
    const cm = companyMeta(p.company, p.companyName);
    $('#detailCompany').textContent = cm.name;
    $('#detailNumber').textContent = p.number;
    $('#detailBody').style.setProperty('--status-color', st.color);
    $('#detailBody').innerHTML = `
      <div class="detail-status" style="--status-color:${st.color}">
        <div class="detail-status-top">
          <div class="detail-status-icon" style="background:${st.color}"><svg class="ic"><use href="#${st.icon}"/></svg></div>
          <div class="detail-status-text"><strong>${esc(p.statusText || st.label)}</strong><span>更新于 ${esc(p.updateTime || '')}</span></div>
        </div>
        ${p.note ? `<div class="detail-note">📌 ${esc(p.note)}</div>` : ''}
      </div>
      <div class="detail-section-title"><svg class="ic"><use href="#i-clock"/></svg>物流轨迹</div>
      <div class="timeline" style="--status-color:${st.color}">
        ${(p.traces || []).map((t, i) => `
          <div class="tl-item ${i === 0 ? 'latest' : ''}">
            <div class="tl-dot"></div>
            <div class="tl-time">${esc(t.time)}</div>
            <div class="tl-text">${esc(t.text)}</div>
          </div>`).join('') || '<p style="color:var(--text-3);font-size:13px">暂无轨迹</p>'}
      </div>`;
    $('#detailArchive').innerHTML = p.archived ? '<svg class="ic"><use href="#i-box"/></svg>取消归档' : '<svg class="ic"><use href="#i-archive"/></svg>归档';
  }

  // ---------- 视图交互 ----------
  function switchView(name) {
    $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === name));
    $('#main').scrollTop = 0;
    $('#fabBtn').style.display = name === 'home' ? 'grid' : 'none';
    if (name === 'query') setTimeout(() => $('#qNumber').focus(), 120);
  }

  function openDetail(id) { currentDetailId = id; renderDetail(); $('#detailOverlay').classList.add('show'); }
  function closeDetail() { $('#detailOverlay').classList.remove('show'); currentDetailId = null; }

  function openEdit(id) {
    const p = packages.find(x => x.id === id);
    if (!p) return;
    currentEditId = id;
    $('#editTitle').textContent = '编辑快递';
    $('#eNote').value = p.note || '';
    $('#ePhone').value = p.phone || '';
    $('#eNotify').checked = !!p.notify;
    $('#detailOverlay').classList.remove('show');
    $('#editOverlay').classList.add('show');
  }
  function closeEdit() { currentEditId = null; $('#editOverlay').classList.remove('show'); }

  // ---------- 通知 ----------
  function notify(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification(title, { body, icon: 'icon.svg', badge: 'icon.svg' }); } catch (e) { console.warn(e); }
  }
  async function requestNotify() {
    if (!('Notification' in window)) { toast('当前浏览器不支持通知'); return; }
    const perm = await Notification.requestPermission();
    toast(perm === 'granted' ? '通知权限已开启' : '未获得通知权限');
  }

  // ---------- 查询业务 ----------
  async function handleQuery(e) {
    e.preventDefault();
    const number = $('#qNumber').value.trim();
    const company = $('#qCompany').value;
    const phone = $('#qPhone').value.trim();
    const wantNotify = $('#qNotify').checked;
    if (!number) { toast('请输入快递单号'); return; }
    if (phone && !/^\d{4}$/.test(phone)) { toast('手机号后四位应为 4 位数字'); return; }

    const btn = $('#queryBtn');
    btn.disabled = true; btn.classList.add('spin'); btn.querySelector('span').textContent = '正在查询…';
    $('#queryResult').innerHTML = '';

    try {
      const res = await queryApi(number, company, phone);
      if (!res.ok) {
        $('#queryResult').innerHTML = `<div class="tip-card" style="background:var(--surface);border-color:var(--border)"><svg class="ic" style="color:var(--danger)"><use href="#i-alert"/></svg><div><strong>查询失败</strong><p>${esc(res.msg)}</p></div></div>`;
        toast('查询失败，请检查信息');
        return;
      }
      const st = classifyStatus(res.statusText);
      const exists = packages.find(p => p.number === res.number);
      if (exists) {
        const changed = exists.status !== st;
        Object.assign(exists, { company: res.company || exists.company, companyName: res.companyName, status: st, statusText: res.statusText, updateTime: res.updateTime, traces: res.traces, phone: phone || exists.phone, lastCheck: Date.now() });
        savePackages(); renderList();
        showResultPreview(res, st, true);
        toast(changed ? `状态已更新：${res.statusText}` : '该快递已存在，已刷新轨迹');
        if (changed && exists.notify) notify('快递状态更新', `${exists.companyName} ${exists.number}：${res.statusText}`);
      } else {
        const pkg = {
          id: uid(), number: res.number, company: res.company, companyName: res.companyName,
          status: st, statusText: res.statusText, updateTime: res.updateTime,
          traces: res.traces, note: '', phone, notify: wantNotify, archived: false,
          demo: false, addedAt: Date.now(), lastCheck: Date.now(),
        };
        packages.unshift(pkg); savePackages(); renderList();
        showResultPreview(res, st, false);
        toast('已添加到快递列表');
        if (wantNotify) notify('快递已添加', `${pkg.companyName} 当前：${pkg.statusText}`);
      }
      $('#qNumber').value = '';
    } catch (err) {
      $('#queryResult').innerHTML = `<div class="tip-card" style="background:var(--surface);border-color:var(--border)"><svg class="ic" style="color:var(--danger)"><use href="#i-alert"/></svg><div><strong>网络错误</strong><p>${esc(err.message)}。请检查网络后重试。</p></div></div>`;
      toast('网络异常');
    } finally {
      btn.disabled = false; btn.classList.remove('spin'); btn.querySelector('span').textContent = '查询并添加';
    }
  }

  function showResultPreview(res, st, isUpdate) {
    const cm = companyMeta(res.company, res.companyName);
    $('#queryResult').innerHTML = `
      <div class="result-card">
        <div style="font-size:12px;color:var(--success);font-weight:600;margin-bottom:10px">✓ ${isUpdate ? '已更新' : '已添加'} · ${esc(res.companyName)} · ${esc(res.statusText)}</div>
        <div class="result-head">
          <div class="cargo-badge" style="background:${cm.color}">${esc(cm.short)}</div>
          <div class="result-head-text"><strong>${esc(res.number)}</strong><span>更新于 ${esc(res.updateTime)}</span></div>
        </div>
        <div class="result-timeline timeline" style="--status-color:${STATUS[st].color}">
          ${res.traces.slice(0, 6).map((t, i) => `<div class="tl-item ${i===0?'latest':''}"><div class="tl-dot"></div><div class="tl-time">${esc(t.time)}</div><div class="tl-text">${esc(t.text)}</div></div>`).join('')}
        </div>
      </div>`;
  }

  async function refreshOne(id, silent = false) {
    const p = packages.find(x => x.id === id);
    if (!p) return null;
    try {
      const res = await queryApi(p.number, p.company, p.phone);
      if (!res.ok) { if (!silent) toast('刷新失败：' + res.msg); return null; }
      const st = classifyStatus(res.statusText);
      const changed = p.status !== st || p.statusText !== res.statusText;
      Object.assign(p, {
        company: res.company || p.company,
        companyName: res.companyName || p.companyName,
        status: st,
        statusText: res.statusText,
        updateTime: res.updateTime,
        traces: res.traces,
        lastCheck: Date.now(),
      });
      savePackages();
      if (changed && p.notify) notify('快递状态更新', `${p.companyName} ${p.number}：${res.statusText}`);
      return changed;
    } catch (e) { if (!silent) toast('刷新失败：网络异常'); return null; }
  }

  async function refreshAll() {
    const active = packages.filter(p => !p.archived);
    if (!active.length) { toast('没有需要刷新的快递'); return; }
    toast(`正在刷新 ${active.length} 个快递…`);
    const results = await Promise.all(active.map(p => refreshOne(p.id, true)));
    renderList();
    if (currentDetailId) renderDetail();
    const changed = results.filter(result => result === true).length;
    const failed = results.filter(result => result === null).length;
    if (failed) toast(`刷新完成，${changed} 个状态有更新，${failed} 个失败`);
    else toast(changed ? `刷新完成，${changed} 个状态有更新` : '刷新完成，状态无变化');
  }

  // ---------- 主题 ----------
  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); }
    catch (e) { console.warn('读取主题设置失败', e); }
    const dark = saved === 'dark' || (!saved && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    updateThemeBtn();
  }
  function updateThemeBtn() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#themeBtn').innerHTML = `<svg class="ic"><use href="#i-${dark ? 'sun' : 'moon'}"/></svg>`;
    document.querySelector('meta[name="theme-color"]').content = dark ? '#0d1220' : '#2563eb';
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); }
    catch (e) { toast('主题已切换，但浏览器无法保存设置'); }
    updateThemeBtn();
  }

  // ---------- 事件绑定 ----------
  function bindEvents() {
    // Tab
    $$('.tab').forEach(t => t.addEventListener('click', () => switchView(t.dataset.view)));
    $('#fabBtn').addEventListener('click', () => switchView('query'));

    // 筛选
    $$('#filterChips .chip').forEach(c => c.addEventListener('click', () => {
      $$('#filterChips .chip').forEach(x => x.classList.remove('active'));
      c.classList.add('active');
      filterStatus = c.dataset.filter;
      renderList();
    }));
    $('#filterBtn').addEventListener('click', () => {
      const order = ['all', 'transit', 'delivering', 'signed', 'exception', 'archived'];
      const idx = order.indexOf(filterStatus);
      const next = order[(idx + 1) % order.length];
      const chip = $(`#filterChips .chip[data-filter="${next}"]`);
      if (chip) chip.click();
    });

    // 搜索
    $('#searchInput').addEventListener('input', (e) => { searchKey = e.target.value.trim(); renderList(); });

    // 卡片点击
    $('#packageList').addEventListener('click', (e) => {
      const card = e.target.closest('.pkg-card');
      if (card) openDetail(card.dataset.id);
    });

    // 详情抽屉
    $('#detailBack').addEventListener('click', closeDetail);
    $('#detailOverlay').addEventListener('click', (e) => { if (e.target.id === 'detailOverlay') closeDetail(); });
    $('#detailCopy').addEventListener('click', async () => {
      const p = packages.find(x => x.id === currentDetailId);
      if (!p) return;
      try { await navigator.clipboard.writeText(p.number); toast('单号已复制'); }
      catch (e) { toast('复制失败，请手动复制'); }
    });
    $('#detailRefresh').addEventListener('click', async () => {
      const btn = $('#detailRefresh');
      const originalContent = btn.innerHTML;
      const id = currentDetailId;
      btn.disabled = true;
      btn.textContent = '刷新中…';
      try {
        const result = await refreshOne(id);
        renderDetail(); renderList();
        if (result !== null) toast(result ? '状态已更新' : '暂无变化');
      } finally {
        btn.disabled = false;
        btn.innerHTML = originalContent;
      }
    });
    $('#detailEdit').addEventListener('click', () => openEdit(currentDetailId));
    $('#detailArchive').addEventListener('click', () => {
      const p = packages.find(x => x.id === currentDetailId);
      if (!p) return;
      p.archived = !p.archived; savePackages();
      toast(p.archived ? '已归档' : '已取消归档');
      closeDetail(); renderList();
    });
    $('#detailDelete').addEventListener('click', () => {
      const p = packages.find(x => x.id === currentDetailId);
      if (!p || !confirm(`确定删除快递 ${p.number} 吗？`)) return;
      packages = packages.filter(x => x.id !== currentDetailId);
      savePackages(); closeDetail(); renderList(); toast('已删除');
    });

    // 编辑弹窗
    $('#editClose').addEventListener('click', closeEdit);
    $('#editOverlay').addEventListener('click', (e) => { if (e.target.id === 'editOverlay') closeEdit(); });
    $('#editForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const p = packages.find(x => x.id === currentEditId);
      if (!p) return;
      const phone = $('#ePhone').value.trim();
      if (phone && !/^\d{4}$/.test(phone)) { toast('手机号后四位应为 4 位数字'); return; }
      p.note = $('#eNote').value.trim();
      p.phone = phone;
      p.notify = $('#eNotify').checked;
      p.demo = false;
      savePackages(); closeEdit(); renderList(); toast('已保存');
    });

    // 查询
    $('#queryForm').addEventListener('submit', handleQuery);

    // 设置
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#notifyBtn').addEventListener('click', () => switchView('settings'));
    $('#enableNotifyBtn').addEventListener('click', requestNotify);
    $('#refreshAllBtn').addEventListener('click', refreshAll);
    $('#exportBtn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(packages, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `快递数据_${new Date().toISOString().slice(0,10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      toast('数据已导出');
    });
    $('#clearBtn').addEventListener('click', () => {
      if (!confirm('确定清空所有快递数据吗？此操作不可恢复。')) return;
      packages = []; savePackages(); renderList(); toast('已清空');
    });

    // 键盘
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeDetail(); closeEdit(); }
    });
  }

  // ---------- 启动 ----------
  function init() {
    initTheme();
    loadPackages();
    renderList();
    bindEvents();
    $('#fabBtn').style.display = 'grid';
    // 注册 Service Worker（PWA 离线）
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
