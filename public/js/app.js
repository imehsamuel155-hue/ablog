const App = (function () {
    function token() {
        return localStorage.getItem('ablogs_token') || '';
    }
    function requireAuth() {
        if (!token()) {
            location.href = '/login';
            return false;
        }
        return true;
    }
    function apiBase() {
        const b = typeof window.ABLOGS_API === 'string' ? window.ABLOGS_API.replace(/\/$/, '') : '';
        return b;
    }
    async function api(path, opts = {}) {
        const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
        if (token()) headers.Authorization = 'Bearer ' + token();
        const url = path.startsWith('http') ? path : apiBase() + path;
        const res = await fetch(url, Object.assign({}, opts, { headers }));
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const msg =
                data.error ||
                data.message ||
                (data.detail && (data.detail.message || data.detail.error)) ||
                'Request failed (' + res.status + ')';
            throw new Error(String(msg));
        }
        return data;
    }
    function randomPurchaseLabel() {
        return 'Purchase randomly';
    }

    const PREFERRED_CAT_ORDER = [
        'facebook accounts', 'facebook', 'tiktok', 'twitter (x)', 'instagram',
        'premium vpn 1 month', 'premium vpn 7 days', 'vpn', 'texting app',
        'usa logs', 'usa real facebook', 'usa real followers', 'google voice logs',
        'snapchat', 'formats', '0 follower tiktok', 'usa number'
    ];
    function sortCategories(cats) {
        return [...cats].sort((a, b) => {
            const ia = PREFERRED_CAT_ORDER.indexOf(String(a).toLowerCase());
            const ib = PREFERRED_CAT_ORDER.indexOf(String(b).toLowerCase());
            if (ia === -1 && ib === -1) return String(a).localeCompare(String(b));
            if (ia === -1) return 1;
            if (ib === -1) return -1;
            return ia - ib;
        });
    }

    function openBuyModal({ id, title, price, stock, image, category }) {
        return new Promise((resolve) => {
            let qty = 1;
            const max = Math.max(1, Number(stock) || 1);
            const unit = Number(price) || 0;
            let overlay = document.getElementById('buyModal');
            if (overlay) overlay.remove();
            overlay = document.createElement('div');
            overlay.id = 'buyModal';
            overlay.className = 'buy-modal-bg';
            const ico = image
                ? '<img class="buy-modal-ico" src="' + escape(image) + '" alt="" />'
                : '<div class="buy-modal-ico emoji">' + escape((category || '📦').slice(0, 2)) + '</div>';
            overlay.innerHTML = `
        <div class="buy-modal" role="dialog" aria-modal="true">
          <button type="button" class="buy-modal-x" id="buyModalClose" aria-label="Close">✕</button>
          <h2>Review your order</h2>
          <p class="muted">Confirm the details below before your wallet is charged.</p>
          <div class="buy-modal-card">
            <div class="buy-modal-top">
              ${ico}
              <div>
                <strong id="buyModalTitle">${escape(title || 'Account')}</strong>
                <div class="muted" id="buyModalCat">${escape(category || '')}</div>
              </div>
            </div>
            <div class="buy-modal-row"><span>Unit price</span><strong id="buyUnit">${money(unit)}</strong></div>
            <div class="buy-modal-qty">
              <span>Quantity</span>
              <div class="qty-ctrl">
                <button type="button" id="buyQtyMinus">−</button>
                <input id="buyQty" type="number" min="1" max="${max}" value="1" />
                <button type="button" id="buyQtyPlus">+</button>
              </div>
              <div class="muted" id="buyAvail">${max} available</div>
            </div>
            <div class="buy-modal-row total"><span>Total</span><strong id="buyTotal">${money(unit)}</strong></div>
          </div>
          <div class="buy-modal-actions">
            <button type="button" class="btn-out" id="buyCancel">Cancel</button>
            <button type="button" class="btn" id="buyConfirm">Complete order</button>
          </div>
        </div>`;
            document.body.appendChild(overlay);
            const qtyInp = overlay.querySelector('#buyQty');
            const totalEl = overlay.querySelector('#buyTotal');
            function sync() {
                qty = Math.max(1, Math.min(max, Number(qtyInp.value) || 1));
                qtyInp.value = String(qty);
                totalEl.textContent = money(unit * qty);
            }
            overlay.querySelector('#buyQtyMinus').onclick = () => { qtyInp.value = String(qty - 1); sync(); };
            overlay.querySelector('#buyQtyPlus').onclick = () => { qtyInp.value = String(qty + 1); sync(); };
            qtyInp.oninput = sync;
            function close(result) {
                overlay.remove();
                resolve(result);
            }
            overlay.querySelector('#buyCancel').onclick = () => close(null);
            overlay.querySelector('#buyModalClose').onclick = () => close(null);
            overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
            overlay.querySelector('#buyConfirm').onclick = () => {
                sync();
                close({ quantity: qty, total: unit * qty });
            };
        });
    }
    let _loaderTimer = null;
    function showPageLoader(label) {
        let el = document.getElementById('pageLoader');
        if (!el) {
            el = document.createElement('div');
            el.id = 'pageLoader';
            el.className = 'page-loader';
            el.innerHTML = '<img src="/images/agblogs-logo.jpg" alt="Ablogs" /><p>' + (label || 'Please wait…') + '</p>';
            document.body.appendChild(el);
        } else {
            el.style.display = 'flex';
            const p = el.querySelector('p');
            if (p) p.textContent = label || 'Please wait…';
        }
        if (_loaderTimer) clearTimeout(_loaderTimer);
        // never stick forever — max 6 seconds
        _loaderTimer = setTimeout(() => hidePageLoader(), 6000);
    }
    function hidePageLoader() {
        if (_loaderTimer) {
            clearTimeout(_loaderTimer);
            _loaderTimer = null;
        }
        const el = document.getElementById('pageLoader');
        if (el) el.remove();
    }
    function money(n) {
        return '₦' + Number(n || 0).toLocaleString();
    }
    function escape(s) {
        return String(s || '').replace(/[&<>"']/g, (c) =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
        );
    }
    function toast(msg) {
        let t = document.getElementById('toast');
        if (!t) {
            t = document.createElement('div');
            t.id = 'toast';
            t.className = 'toast';
            document.body.appendChild(t);
        }
        t.textContent = msg;
        t.classList.add('show');
        setTimeout(() => t.classList.remove('show'), 2800);
    }
    function wireDrawer() {
        const drawer = document.getElementById('drawer');
        document.getElementById('btnMenu')?.addEventListener('click', () => drawer?.classList.add('open'));
        document.getElementById('drawerDim')?.addEventListener('click', () => drawer?.classList.remove('open'));
        document.getElementById('navLogout')?.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.clear();
            location.href = '/login';
        });
    }

    async function initLogin() {
        if (token()) return (location.href = '/dashboard');
        const form = document.getElementById('loginForm');
        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = form.querySelector('button[type=submit]');
            const email = document.getElementById('email').value.trim();
            const password = document.getElementById('password').value;
            if (btn) {
                btn.disabled = true;
                btn.textContent = '......';
            }
            try {
                const d = await api('/api/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ email, password })
                });
                localStorage.setItem('ablogs_token', d.token);
                localStorage.setItem('ablogs_user', JSON.stringify(d.user));
                location.href = '/dashboard';
            } catch (err) {
                toast(err.message || 'Login failed');
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Login';
                }
            }
        });
    }

    async function initSignup() {
        if (token()) return (location.href = '/dashboard');
        const form = document.getElementById('signupForm');
        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = form.querySelector('button[type=submit]');
            const body = {
                name: document.getElementById('name').value.trim(),
                email: document.getElementById('email').value.trim(),
                phone: document.getElementById('phone').value.trim(),
                password: document.getElementById('password').value
            };
            if (btn) {
                btn.disabled = true;
                btn.textContent = '......';
            }
            try {
                const d = await api('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) });
                localStorage.setItem('ablogs_token', d.token);
                localStorage.setItem('ablogs_user', JSON.stringify(d.user));
                location.href = '/dashboard';
            } catch (err) {
                toast(err.message || 'Signup failed');
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Create account';
                }
            }
        });
    }


    async function showWelcomeModal() {
        if (document.getElementById('welcomeModal')) return;
        let community = '';
        let number = '';
        try {
            const base = (window.ABLOGS_API || '').replace(/\/$/, '');
            const pub = await fetch(base + '/api/admin/site-public').then((r) => r.json());
            community = pub.whatsappCommunity || '';
            number = (pub.whatsappNumber || '').replace(/\D/g, '');
        } catch (_) { }
        if (!community) community = 'https://chat.whatsapp.com/JdTW56VIf5GFo0Rzr5GQoE';
        const waMsg = number ? ('https://wa.me/' + number) : community;
        const overlay = document.createElement('div');
        overlay.id = 'welcomeModal';
        overlay.className = 'welcome-overlay';
        overlay.innerHTML = `
      <div class="welcome-card">
        <button type="button" class="welcome-close" id="welcomeClose">×</button>
        <img src="/images/agblogs-logo.jpg" alt="Ablogs" class="welcome-logo" />
        <h2>Welcome to Ablogs Marketplace</h2>
        <p><strong>Your Trusted Logs Store</strong></p>
        <p class="muted" style="text-align:left;">Stay Connected:<br/>
        - Need help? Reach us on WhatsApp for fast support<br/>
        - Join our community for updates, offers, and deals<br/>
        - We're here to make your log purchases quick and hassle-free</p>
        <p class="muted" style="font-size:.8rem;word-break:break-all;">Join community:<br/>${community}</p>
        <a class="btn" href="${community}" target="_blank" rel="noopener" style="display:block;text-align:center;margin-bottom:8px;background:#0d9488!important;">Join community</a>
        <a class="btn" href="${waMsg}" target="_blank" rel="noopener" style="display:block;text-align:center;background:#22c55e!important;">Message us on WhatsApp</a>
      </div>`;
        document.body.appendChild(overlay);
        document.getElementById('welcomeClose').onclick = () => overlay.remove();
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
    }


    async function mountWhatsAppFab() {
        if (document.getElementById('waFab')) return;
        let number = '08022313937';
        let community = '';
        try {
            const base = (window.ABLOGS_API || '').replace(/\/$/, '');
            const pub = await fetch(base + '/api/admin/site-public').then((r) => r.json());
            if (pub.whatsappNumber) number = String(pub.whatsappNumber).trim();
            if (pub.whatsappCommunity) community = String(pub.whatsappCommunity).trim();
        } catch (_) { }
        let digits = String(number).replace(/\D/g, '');
        // Nigeria: 080... -> 23480...
        if (digits.startsWith('0') && digits.length === 11) digits = '234' + digits.slice(1);
        if (!digits) digits = '2348022313937';
        const href = 'https://wa.me/' + digits;
        const a = document.createElement('a');
        a.id = 'waFab';
        a.className = 'wa-fab';
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener';
        a.title = 'Chat on WhatsApp';
        a.setAttribute('aria-label', 'WhatsApp');
        a.innerHTML = `<svg viewBox="0 0 32 32" width="28" height="28" fill="#fff" aria-hidden="true"><path d="M16.1 3C9.4 3 4 8.3 4 14.9c0 2.1.6 4.2 1.6 6L4 29l8.3-1.6c1.7.9 3.7 1.4 5.7 1.4 6.7 0 12.1-5.3 12.1-11.9S22.8 3 16.1 3zm0 21.7c-1.8 0-3.5-.5-5-1.3l-.4-.2-4.9 1 1-4.7-.2-.4c-1-1.5-1.5-3.3-1.5-5.1 0-5.3 4.4-9.6 9.9-9.6s9.9 4.3 9.9 9.6-4.4 9.7-9.8 9.7zm5.4-7.2c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-1.7-.8-2.8-1.5-3.9-3.3-.3-.5.3-.5.8-1.6.1-.2 0-.4 0-.5-.1-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3 1.7.7 2.4.8 3.2.7.5-.1 1.7-.7 1.9-1.3.2-.6.2-1.2.2-1.3 0-.1-.3-.2-.6-.3z"/></svg>`;
        document.body.appendChild(a);
    }

    async function initDashboard() {
        if (!requireAuth()) return;
        document.getElementById('btnLogout')?.addEventListener('click', () => {
            localStorage.clear();
            location.href = '/login';
        });
        try {
            const d = await api('/api/user/dashboard');
            const u = d.user;
            localStorage.setItem('ablogs_user', JSON.stringify(u));
            const first = (u.name || 'User').split(' ')[0];
            const el = document.getElementById('userFirst');
            if (el) el.textContent = first;
            const bal = document.getElementById('walletBal');
            if (bal) bal.textContent = money(u.balance);
            try {
                localStorage.setItem('ablogs_user_cache', JSON.stringify({ first: first, balance: u.balance }));
            } catch (_) { }
            const oc = document.getElementById('orderCount');
            if (oc) oc.textContent = d.orderCount || 0;
            const stLife = document.getElementById('stLife');
            if (stLife) stLife.textContent = money(d.lifetimeDeposit || d.totalFunded || 0);
            const stOrders = document.getElementById('stOrders');
            if (stOrders) stOrders.textContent = String(d.orderCount || 0);
            const stFunded = document.getElementById('stFunded');
            if (stFunded) stFunded.textContent = money(d.totalFunded || d.lifetimeDeposit || 0);
            // whatsapp community link
            try {
                const pub = await fetch((window.ABLOGS_API || '').replace(/\/$/, '') + '/api/admin/site-public').then((r) => r.json());
                const wa = document.getElementById('waCommunityLink');
                if (wa && pub.whatsappCommunity) {
                    wa.href = pub.whatsappCommunity;
                    wa.style.display = '';
                    wa.target = '_blank';
                }
            } catch (_) { }
            if (oc) oc.textContent = d.orderCount || 0;
        } catch (e) {
            if (/Login|session/i.test(e.message)) {
                localStorage.clear();
                location.href = '/login';
            }
        }
    }

    async function initAccounts() {
        if (!requireAuth()) return;
        mountWhatsAppFab();
        showPageLoader('Loading accounts…');
        const market = document.getElementById('acctMarket');
        let balance = 0;
        let all = [];

        const ICONS = {
            tiktok: '🎵', facebook: '📘', instagram: '📸', vpn: '🔒',
            gmail: '📧', hotmail: '✉️', reddit: '🤖', icloud: '☁️',
            proxy: '🌐', mail: '📧', textplus: '💬', chatgpt: '🤖', other: '📦'
        };
        function iconFor(cat, title) {
            const t = ((cat || '') + ' ' + (title || '')).toLowerCase();
            for (const k of Object.keys(ICONS)) if (t.includes(k)) return ICONS[k];
            return '📦';
        }
        function sectionLabel(cat) {
            const c = String(cat || 'other').trim();
            return (c.toUpperCase() + (c.toLowerCase().includes('account') ? '' : ' ACCOUNTS')).replace(/\s+/g, ' ');
        }

        function render(list) {
            if (!market) return;
            if (!list.length) {
                hidePageLoader();
                market.innerHTML = '<p class="muted">No logs yet</p>';
                return;
            }
            const groups = {};
            list.forEach((p) => {
                const cat = (p.category || 'other').toLowerCase();
                if (!groups[cat]) groups[cat] = [];
                groups[cat].push(p);
            });
            const order = sortCategories(Object.keys(groups));
            market.innerHTML = order
                .map((cat) => {
                    const cards = groups[cat]
                        .map((p) => {
                            const left = Number(p.piecesLeft != null ? p.piecesLeft : p.stock) || 0;
                            const sold = left <= 0;
                            const ico = p.image
                                ? '<img src="' + escape(p.image) + '" alt="" />'
                                : iconFor(p.category, p.title);
                            return `
            <div class="prod-card">
              <div class="prod-top">
                <div class="prod-ico">${ico}</div>
                <div class="prod-body">
                  <h3>${escape(p.title)}</h3>
                  <div class="prod-meta">
                    <span class="prod-price">${money(p.price)}</span>
                    <span class="prod-pcs">${left}pcs</span>
                  </div>
                </div>
              </div>
              <div class="prod-actions">
                <a class="btn-out" href="/account?id=${p._id || p.id}" class="btn-view-acc">View account</a>
                <button type="button" class="btn-buy ${sold ? 'sold' : ''}" data-id="${p._id || p.id}" data-price="${p.price}" data-stock="${left}" data-title="${escape(p.title).replace(/"/g, '&quot;')}" data-cat="${escape(p.category || '').replace(/"/g, '&quot;')}" data-img="${escape(p.image || '').replace(/"/g, '&quot;')}" ${sold ? 'disabled' : ''}>
                  ${sold ? 'Sold out' : randomPurchaseLabel()}
                </button>
              </div>
            </div>`;
                        })
                        .join('');
                    return `<div class="section-title">${escape(sectionLabel(cat))}</div>${cards}`;
                })
                .join('');

            market.querySelectorAll('.btn-share').forEach((btn) => {
                btn.onclick = () => {
                    const text = btn.getAttribute('data-share') || 'Ablogs log';
                    if (navigator.share) navigator.share({ title: text, text }).catch(() => { });
                    else {
                        navigator.clipboard?.writeText(text);
                        toast('Copied');
                    }
                };
            });
            market.querySelectorAll('.btn-buy:not(.sold)').forEach((btn) => {
                btn.onclick = async () => {
                    const price = Number(btn.getAttribute('data-price'));
                    const stock = Number(btn.getAttribute('data-stock')) || 1;
                    if (balance < price) return toast('Fund your wallet first');
                    const decision = await openBuyModal({
                        id: btn.getAttribute('data-id'),
                        title: btn.getAttribute('data-title') || 'Account',
                        price,
                        stock,
                        image: btn.getAttribute('data-img') || '',
                        category: btn.getAttribute('data-cat') || ''
                    });
                    if (!decision) return;
                    if (balance < decision.total) return toast('Fund your wallet first');
                    btn.disabled = true;
                    btn.textContent = '......';
                    try {
                        const r = await api('/api/user/buy-log', {
                            method: 'POST',
                            body: JSON.stringify({
                                productId: btn.getAttribute('data-id'),
                                quantity: decision.quantity
                            })
                        });
                        balance = Number(r.balance);
                        const bp = document.getElementById('balPill');
                        if (bp) bp.textContent = money(balance);
                        const wb = document.getElementById('walletBal');
                        if (wb) wb.textContent = money(balance);
                        toast('Purchased — opening Order History');
                        setTimeout(() => { location.href = '/history'; }, 600);
                        if (r.order?.loginDetails) {
                            try {
                                await navigator.clipboard.writeText(r.order.loginDetails);
                                toast('Login details copied');
                            } catch (_) { }
                        }
                        const data = await api('/api/products');
                        all = data.products || [];
                        applyFilter();
                    } catch (e) {
                        toast(e.message);
                        btn.disabled = false;
                        btn.textContent = randomPurchaseLabel();
                    }
                };
            });
        }

        function applyFilter() {
            const q = (document.getElementById('searchAcct')?.value || '').toLowerCase();
            const cat = (document.getElementById('filterCat')?.value || '').toLowerCase().trim();
            let list = all;
            if (cat) {
                list = list.filter((p) => {
                    const pc = String(p.category || '').toLowerCase().trim();
                    if (pc === cat) return true;
                    // flexible match so "Twitter (x)" / "twitter" / admin names still show
                    if (pc.includes(cat) || cat.includes(pc)) return true;
                    if (cat.includes('facebook') && pc.includes('facebook')) return true;
                    if (cat.includes('tiktok') && pc.includes('tiktok')) return true;
                    if ((cat.includes('twitter') || cat === 'x') && (pc.includes('twitter') || pc === 'x')) return true;
                    if (cat.includes('instagram') && pc.includes('instagram')) return true;
                    if (cat.includes('vpn') && pc.includes('vpn')) return true;
                    if (cat.includes('texting') && (pc.includes('texting') || pc.includes('textplus'))) return true;
                    if (cat.includes('usa logs') && pc.includes('usa') && pc.includes('log')) return true;
                    if (cat.includes('format') && pc.includes('format')) return true;
                    return false;
                });
            }
            if (q) list = list.filter((p) => (p.title + ' ' + p.category + ' ' + (p.description || '')).toLowerCase().includes(q));
            render(list);
        }

        try {
            const dash = await api('/api/user/dashboard');
            balance = Number(dash.user.balance || 0);
            const bp = document.getElementById('balPill');
            if (bp) bp.textContent = money(balance);
            const wb = document.getElementById('walletBal');
            if (wb) wb.textContent = money(balance);
            const data = await api('/api/products');
            all = data.products || [];
            const sel = document.getElementById('filterCat');
            if (sel) {
                let cats = [...new Set(all.map((p) => String(p.category || '').toLowerCase().trim()).filter(Boolean))];
                try {
                    const meta = await api('/api/products/meta/categories');
                    (meta.categories || []).forEach((c) => {
                        const n = String(c || '').toLowerCase().trim();
                        if (n && !cats.includes(n)) cats.push(n);
                    });
                } catch (_) { }
                cats = sortCategories(cats);
                sel.innerHTML = '<option value="">All categories</option>';
                cats.forEach((c) => {
                    const o = document.createElement('option');
                    o.value = c;
                    o.textContent = c.charAt(0).toUpperCase() + c.slice(1);
                    sel.appendChild(o);
                });
                sel.onchange = applyFilter;
            }
            document.getElementById('searchAcct')?.addEventListener('input', applyFilter);
            applyFilter();
        } catch (e) {
            if (market) market.innerHTML = '<p class="muted">Could not load</p>';
        }
    }

    async function initAccount() {
        if (!requireAuth()) return;
        showPageLoader('Loading account…');
        const id = new URLSearchParams(location.search).get('id') || '';
        const box = document.getElementById('detailBox');
        if (!id) {
            if (box) box.innerHTML = '<p class="muted">No account selected</p>';
            return;
        }
        try {
            const dash = await api('/api/user/dashboard');
            let balance = Number(dash.user.balance || 0);
            const bp = document.getElementById('balPill');
            if (bp) bp.textContent = money(balance);
            const wb = document.getElementById('walletBal');
            if (wb) wb.textContent = money(balance);
            const d = await api('/api/products/' + encodeURIComponent(id));
            const p = d.product;
            const accounts = p.accounts || [];
            const isUrmi = String(p.source || p._id || p.id || '').includes('urmi') || String(id).startsWith('urmi_');
            const stockLeft = Number(p.stock != null ? p.stock : accounts.length) || 0;
            const soldOut = stockLeft <= 0;

            let piecesHtml = '';
            if (isUrmi) {
                piecesHtml = soldOut
                    ? '<p class="muted">Out of stock</p>'
                    : `<p class="muted" style="margin-bottom:12px;">Supplier account — login details and profile link are delivered <strong>after purchase</strong> in Order History (same as Urmi).</p>
             <button type="button" class="btn btn-buy-main" data-price="${p.price}" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Sold out' : randomPurchaseLabel()}</button>`;
            } else if (accounts.length) {
                piecesHtml = accounts
                    .map(
                        (a) => `
              <div class="list-row row-between">
                <span>#${a.index}${a.previewLink
                                ? ' · <a class="preview-link" href="' + escape(a.previewLink) + '" target="_blank" rel="noopener">View account</a>'
                                : ''
                            }</span>
                <button type="button" class="btn-out btn-buy" data-sid="${a.id}" data-price="${p.price}">Buy</button>
              </div>`
                    )
                    .join('');
            } else {
                piecesHtml = '<p class="muted">Out of stock</p>';
            }

            box.innerHTML = `
        <div class="card">
          ${p.image ? '<img src="' + escape(p.image) + '" alt="" style="width:72px;height:72px;border-radius:12px;object-fit:cover;margin-bottom:10px;" />' : ''}
          <h2>${escape(p.title)}</h2>
          <p class="muted">${escape(p.category)} · ${money(p.price)} · ${stockLeft} left</p>
          <p>${escape(p.description || '')}</p>
        </div>
        <div class="card">
          <strong>${isUrmi ? 'Purchase' : 'Available pieces'}</strong>
          <div id="pieceList" style="margin-top:10px;">${piecesHtml}</div>
        </div>`;

            async function doBuy(stockItemId) {
                if (balance < Number(p.price)) return toast('Fund your wallet first');
                const decision = await openBuyModal({
                    id: p._id || p.id,
                    title: p.title,
                    price: p.price,
                    stock: Math.max(1, stockLeft),
                    image: p.image || '',
                    category: p.category || ''
                });
                if (!decision) return;
                if (balance < decision.total) return toast('Fund your wallet first');
                try {
                    const body = { productId: p._id || p.id, quantity: decision.quantity };
                    if (stockItemId && stockItemId !== 'auto') body.stockItemId = stockItemId;
                    const r = await api('/api/user/buy-log', { method: 'POST', body: JSON.stringify(body) });
                    balance = Number(r.balance);
                    if (bp) bp.textContent = money(balance);
                    toast('Purchased — opening Order History');
                    setTimeout(() => { location.href = '/history'; }, 600);
                } catch (e) {
                    toast(e.message);
                }
            }

            box.querySelectorAll('.btn-buy').forEach((btn) => {
                btn.onclick = async () => {
                    btn.disabled = true;
                    btn.textContent = '......';
                    await doBuy(btn.dataset.sid);
                    btn.disabled = false;
                    btn.textContent = 'Buy';
                };
            });
            const mainBuy = box.querySelector('.btn-buy-main');
            if (mainBuy) {
                mainBuy.onclick = async () => {
                    mainBuy.disabled = true;
                    mainBuy.textContent = '......';
                    await doBuy('auto');
                    mainBuy.disabled = false;
                    mainBuy.textContent = randomPurchaseLabel();
                };
            }
        } catch (e) {
            hidePageLoader();
            if (box) box.innerHTML = '<p class="muted">' + escape(e.message) + '</p>';
        }
    }

    async function initHistory() {
        if (!requireAuth()) return;
        showPageLoader('Loading history…');
        const box = document.getElementById('historyBox');
        try {
            const d = await api('/api/user/orders');
            const orders = d.orders || [];
            hidePageLoader();
            if (!box) return;

            function formatCredentialString(input) {
                if (input == null || input === '') return '';
                let s = typeof input === 'string' ? input : '';
                let extraLink = '';
                if (typeof input === 'object') {
                    if (input.details != null) {
                        s = String(input.details);
                        extraLink = input.link || input.previewLink || input.deliveryLink || '';
                    } else if (input.loginDetails != null) {
                        s = typeof input.loginDetails === 'string' ? input.loginDetails : JSON.stringify(input.loginDetails);
                        extraLink = input.link || input.previewLink || '';
                    } else if (input.keys != null) {
                        s = Array.isArray(input.keys) ? input.keys.join('\n') : String(input.keys);
                    } else {
                        try { s = JSON.stringify(input); } catch (_) { s = String(input); }
                    }
                }
                s = String(s || '').trim();
                if (!s || s === '[object Object]') return extraLink ? ('Link: ' + extraLink) : '';

                // Unwrap nested JSON string
                if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
                    try {
                        const obj = JSON.parse(s);
                        if (obj && typeof obj === 'object') {
                            if (obj.details != null) {
                                extraLink = extraLink || obj.link || '';
                                s = String(obj.details);
                            } else if (obj.loginDetails != null) {
                                return formatCredentialString(obj);
                            } else if (Array.isArray(obj)) {
                                return obj.map(formatCredentialString).filter(Boolean).join('\n\n');
                            }
                        }
                    } catch (_) { }
                }

                // Normalize literal \t sequences and real tabs
                s = s.replace(/\\t/g, '\t').replace(/\r\n/g, '\n');

                // Tab-separated label/value pairs (Urmi style)
                if (s.indexOf('\t') !== -1) {
                    const parts = s.split('\t').map((p) => p.trim()).filter((p) => p !== '');
                    const lines = [];
                    for (let i = 0; i < parts.length; i++) {
                        const cur = parts[i];
                        const next = parts[i + 1];
                        const curLower = cur.toLowerCase();
                        const looksLabel =
                            /^(username|user|uid|uid number|password|pass|email|e-mail|mail|phone|number|token|2fa|code|key|login|link)$/i.test(cur) ||
                            (cur.length < 20 && next != null && !/^https?:\/\//i.test(cur) && !/@@/.test(cur) && cur.indexOf('@') === -1);
                        if (looksLabel && next != null && !/^(username|user|password|pass|email|e-mail)$/i.test(next)) {
                            let label = cur.replace(/[_/]+/g, ' ').replace(/\s+/g, ' ').trim();
                            label = label.charAt(0).toUpperCase() + label.slice(1);
                            // normalize common labels
                            if (/user|uid/i.test(label) && !/password/i.test(label)) label = /mail|email/i.test(label) ? 'Email' : (/uid/i.test(label) ? 'UID' : 'Username');
                            if (/pass/i.test(label)) label = 'Password';
                            if (/e-?mail|mail/i.test(label)) label = 'Email';
                            if (/^2fa$|token|code/i.test(label)) label = '2FA';
                            if (/^link$/i.test(label)) label = 'Link';
                            let value = next;
                            if (/^https?:\/\/2fa/i.test(value) || /2fa\.(live|auth)/i.test(value)) {
                                // value is 2FA URL; following part may be the code
                                lines.push('2FA Link: ' + value);
                                if (parts[i + 2] && !/^(username|password|email)/i.test(parts[i + 2])) {
                                    lines.push('2FA Code: ' + parts[i + 2]);
                                    i += 1;
                                }
                            } else if (/^https?:\/\//i.test(value)) {
                                lines.push('Link: ' + value);
                            } else {
                                lines.push(label + ': ' + value);
                            }
                            i += 1;
                        } else if (/^https?:\/\//i.test(cur)) {
                            lines.push((/2fa/i.test(cur) ? '2FA Link: ' : 'Link: ') + cur);
                            if (/2fa/i.test(cur) && next && !/^(username|password|email|link)/i.test(next) && !/^https?:\/\//i.test(next)) {
                                lines.push('2FA Code: ' + next);
                                i += 1;
                            }
                        } else {
                            lines.push(cur);
                        }
                    }
                    if (extraLink) lines.push('Link: ' + extraLink);
                    return lines.join('\n');
                }

                // Slash-separated username/password style → colons
                // e.g. username/value/password/value
                if (/username\s*\//i.test(s) || /password\s*\//i.test(s)) {
                    s = s.replace(/username\s*\//ig, 'Username: ');
                    s = s.replace(/password\s*\//ig, '\nPassword: ');
                    s = s.replace(/email\s*\//ig, '\nEmail: ');
                    s = s.replace(/uid\s*number\s*\//ig, 'UID: ');
                    s = s.replace(/uid\s*\//ig, 'UID: ');
                }

                // Plain "username: x password: y" already fine — just tidy spaces
                s = s.replace(/[ \t]*\n[ \t]*/g, '\n').trim();
                if (extraLink && s.toLowerCase().indexOf(String(extraLink).toLowerCase()) === -1) {
                    s += '\nLink: ' + extraLink;
                }
                return s;
            }

            function toLoginText(val) {
                if (val == null || val === '') return '';
                if (typeof val === 'string') {
                    const s = val.trim();
                    if (s === '[object Object]') return '';
                    return formatCredentialString(s);
                }
                if (Array.isArray(val)) {
                    return val.map(toLoginText).filter(Boolean).join('\n\n');
                }
                if (typeof val === 'object') {
                    return formatCredentialString(val);
                }
                return formatCredentialString(String(val));
            }

            function parseDelivery(raw) {
                if (raw == null || raw === '') return { delivery: '', link: '', formatText: '' };
                if (typeof raw === 'object') {
                    let delivery = '';
                    if (raw.details != null) delivery = formatCredentialString(raw);
                    else if (raw.loginDetails != null) delivery = toLoginText(raw.loginDetails);
                    else if (raw.keys != null) delivery = toLoginText(raw.keys);
                    else delivery = formatCredentialString(raw);
                    return {
                        delivery,
                        link: raw.deliveryLink || raw.previewLink || raw.link || '',
                        formatText: toLoginText(raw.formatText || '')
                    };
                }
                const s = String(raw).trim();
                try {
                    const info = JSON.parse(s);
                    if (info && typeof info === 'object') {
                        let delivery = '';
                        if (info.details != null) delivery = formatCredentialString(info);
                        else if (info.loginDetails != null) delivery = toLoginText(info.loginDetails);
                        else if (info.keys != null) delivery = toLoginText(info.keys);
                        else delivery = formatCredentialString(info);
                        return {
                            delivery,
                            link: info.deliveryLink || info.previewLink || info.link || '',
                            formatText: toLoginText(info.formatText || '')
                        };
                    }
                } catch (_) { }
                return { delivery: formatCredentialString(s), link: '', formatText: '' };
            }

            box.innerHTML =
                orders
                    .map((o, idx) => {
                        const parsed = parseDelivery(o.deliveryInfo);
                        let delivery = parsed.delivery;
                        let link = parsed.link;
                        let formatText = parsed.formatText;
                        // fallback fields some older orders may have
                        if (!delivery) delivery = toLoginText(o.loginDetails || o.keys || '');
                        let payload = delivery || formatText || '';
                        if (link && payload.toLowerCase().indexOf(String(link).toLowerCase()) === -1) {
                            payload = (payload ? payload + '\n' : '') + 'Link: ' + link;
                        }
                        function linkify(text) {
                            const esc = escape(text);
                            return esc.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" style="color:#dc2626;word-break:break-all;">$1</a>');
                        }
                        return `<div class="list-row">
              <strong>${escape(o.title || o.type)}</strong>
              <div class="muted">${new Date(o.createdAt).toLocaleString()} · ${money(o.amount)}</div>
              ${payload ? `<div class="login-delivery" id="ord-${idx}" style="white-space:pre-wrap;word-break:break-word;background:#f3f4f6;border-radius:10px;padding:10px;margin-top:8px;color:#111;">${linkify(payload)}</div>
              <button type="button" class="btn-out btn-copy" data-idx="${idx}" style="margin-top:8px;width:auto;">Copy login</button>` : '<p class="muted" style="margin-top:8px;">No login details on this order</p>'}
            </div>`;
                    })
                    .join('') || '<p class="muted">No orders yet</p>';
            box.querySelectorAll('.btn-copy').forEach((btn) => {
                btn.onclick = async () => {
                    const el = document.getElementById('ord-' + btn.getAttribute('data-idx'));
                    const text = el ? el.textContent : '';
                    try {
                        await navigator.clipboard.writeText(text);
                        toast('Login copied');
                    } catch (_) {
                        toast(text);
                    }
                };
            });
        } catch (e) {
            if (box) box.innerHTML = '<p class="muted">Could not load</p>';
        }
    }

    async function initPacks(kind) {
        if (!requireAuth()) return;
        showPageLoader('Please wait…');
        const k = kind || 'working';
        const grid = document.getElementById('packGrid');
        if (grid) grid.innerHTML = '<p class="muted">Please wait…</p>';
        try {
            const dash = await api('/api/user/dashboard');
            let balance = Number(dash.user.balance || 0);
            const bp = document.getElementById('balPill');
            if (bp) bp.textContent = money(balance);
            const wb = document.getElementById('walletBal');
            if (wb) wb.textContent = money(balance);
            const d = await api('/api/products/packs?kind=' + encodeURIComponent(k));
            const items = d.items || [];
            hidePageLoader();
            if (!grid) return;
            grid.innerHTML =
                items
                    .map((it) => {
                        const imgs = (it.previewImages && it.previewImages.length
                            ? it.previewImages
                            : it.coverImage
                                ? [it.coverImage]
                                : []
                        ).slice(0, 3);
                        const meta = [];
                        if (it.pictureCount) meta.push(it.pictureCount + ' pics');
                        if (it.videoCount) meta.push(it.videoCount + ' videos');
                        return `<div class="card">
              <div class="preview-row">
                ${imgs.map((src) => `<img src="${escape(src)}" alt="" />`).join('') || '<span class="muted">No preview</span>'}
              </div>
              <h3 style="margin:0 0 6px;">${escape(it.title)}</h3>
              ${meta.length ? `<p class="muted" style="margin:0 0 8px;">${escape(meta.join(' · '))}</p>` : ''}
              <div class="row-between">
                <strong>${money(it.price)}</strong>
                <button type="button" class="btn-out btn-buy-pack" data-id="${it._id || it.id}" data-price="${it.price}">Buy</button>
              </div>
            </div>`;
                    })
                    .join('') || '<p class="muted">No packs yet</p>';
            grid.querySelectorAll('.btn-buy-pack').forEach((btn) => {
                btn.onclick = async () => {
                    if (balance < Number(btn.dataset.price)) return toast('Fund your wallet first');
                    btn.disabled = true;
                    btn.textContent = '......';
                    try {
                        const r = await api('/api/user/buy-pack', {
                            method: 'POST',
                            body: JSON.stringify({ packId: btn.dataset.id })
                        });
                        balance = Number(r.balance);
                        if (bp) bp.textContent = money(balance);
                        toast(r.message || 'Purchased'); setTimeout(() => { location.href = '/history'; }, 600);
                        if (r.deliveryLink) setTimeout(() => window.open(r.deliveryLink, '_blank'), 400);
                        else if (r.formatText) toast('Format saved to History — open to copy');
                        btn.textContent = 'Bought';
                    } catch (e) {
                        toast(e.message);
                        btn.disabled = false;
                        btn.textContent = 'Buy';
                    }
                };
            });
        } catch (e) {
            hidePageLoader();
            if (grid) grid.innerHTML = '<p class="muted">Could not load</p>';
        }
    }

    async function initWallet() {
        if (!requireAuth()) return;
        try {
            const dash = await api('/api/user/dashboard');
            window.__ablogsUserName = String(dash.user?.name || '').trim();
            const bal = document.getElementById('walletBal');
            if (bal) bal.textContent = money(dash.user.balance);
            if (dash.user.phone) {
                const ph = document.getElementById('vaPhone');
                if (ph && !ph.value) ph.value = dash.user.phone;
            }
            const saved = await api('/api/payments/virtual-account');
            if (saved.virtualAccount?.accountNumber) {
                const va = saved.virtualAccount;
                if (!va.accountName) va.accountName = window.__ablogsUserName;
                showVa(va);
            }
        } catch (_) { }

        function showVa(va) {
            const box = document.getElementById('vaBox');
            if (!box) return;
            const name = va.accountName || window.__ablogsUserName || '';
            box.style.display = 'block';
            box.innerHTML = `
        <p><strong>Account name:</strong> ${escape(name)}</p>
        <p><strong>Account number:</strong> <span style="font-size:1.2rem;font-weight:800;letter-spacing:1px;">${escape(va.accountNumber || '')}</span></p>
        <p><strong>Bank:</strong> ${escape(va.bank || '')}</p>
        <p class="muted">This account is permanent for your login. Transfer any amount — wallet credits after confirmation.</p>`;
        }


        document.getElementById('btnCreateVA')?.addEventListener('click', async () => {
            const btn = document.getElementById('btnCreateVA');
            const phone = (document.getElementById('vaPhone')?.value || '').trim();
            if (!phone || phone.replace(/\D/g, '').length < 10) return toast('Enter a valid phone number');
            const prev = btn.textContent;
            btn.disabled = true;
            btn.textContent = '......';
            try {
                const r = await api('/api/payments/virtual-account', {
                    method: 'POST',
                    body: JSON.stringify({ phone })
                });
                const va = r.virtualAccount;
                if (!va?.accountNumber) throw new Error(r.error || 'Empty account from gateway');
                showVa(va);
                toast(r.reused ? 'Your permanent deposit account' : 'Deposit account ready');
            } catch (e) {
                const msg = e.message || 'Could not get account';
                toast(msg);
                console.error('VA error', e);
            } finally {
                btn.disabled = false;
                btn.textContent = prev;
            }
        });
    }

    async function initProfile() {
        if (!requireAuth()) return;
        try {
            const d = await api('/api/user/me');
            const u = d.user;
            document.getElementById('pName').value = u.name || '';
            document.getElementById('pEmail').value = u.email || '';
            document.getElementById('pPhone').value = u.phone || '';
        } catch (_) { }
        document.getElementById('btnSavePass')?.addEventListener('click', async () => {
            const password = document.getElementById('pPass').value;
            if (!password || password.length < 6) return toast('Password must be 6+ characters');
            try {
                await api('/api/user/profile', { method: 'PUT', body: JSON.stringify({ password }) });
                toast('Password updated');
                document.getElementById('pPass').value = '';
            } catch (e) {
                toast(e.message);
            }
        });
    }


    async function initTransactions() {
        if (!requireAuth()) return;
        showPageLoader('Loading transactions…');
        const box = document.getElementById('txBox');
        try {
            const d = await api('/api/user/transactions');
            const items = d.items || [];
            hidePageLoader();
            box.innerHTML = items.length
                ? items.map((t) => `
          <div class="list-row">
            <strong>${escape(t.type || 'tx')}</strong>
            <div class="muted">${new Date(t.createdAt).toLocaleString()}</div>
            <div style="margin-top:4px;">${money(t.amount)} · bal ${money(t.balanceAfter)}</div>
            ${t.note ? `<div class="muted" style="font-size:.8rem;">${escape(t.note)}</div>` : ''}
          </div>`).join('')
                : '<p class="muted">No transactions yet</p>';
        } catch (e) {
            hidePageLoader();
            if (box) box.innerHTML = '<p class="muted">' + escape(e.message) + '</p>';
        }
    }

    return {
        initLogin,
        initSignup,
        initDashboard,
        initAccounts,
        initAccount,
        initHistory,
        initTransactions,
        initPacks,
        initWallet,
        initProfile,
        toast,
        api
    };
})();
