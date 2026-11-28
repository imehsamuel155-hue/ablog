const URMI_BASE = (process.env.URMI_API_BASE || 'https://urmidepartment.com/api/v1').replace(/\/$/, '');
const URMI_KEY = process.env.URMI_API_KEY || '';

function headers() {
    return {
        Authorization: 'Bearer ' + URMI_KEY,
        Accept: 'application/json',
        'Content-Type': 'application/json'
    };
}

function enabled() {
    return Boolean(URMI_KEY && String(URMI_KEY).trim() && URMI_BASE);
}

async function urmiFetch(path, opts = {}) {
    if (!enabled()) {
        const err = new Error('Urmi API not configured');
        err.code = 'urmi_disabled';
        throw err;
    }
    const url = URMI_BASE + path;
    const res = await fetch(url, {
        method: opts.method || 'GET',
        headers: headers(),
        body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    let data = null;
    const text = await res.text();
    try {
        data = text ? JSON.parse(text) : null;
    } catch (_) {
        data = { raw: text };
    }
    if (!res.ok) {
        const err = new Error((data && (data.detail || data.error)) || 'Urmi request failed');
        err.status = res.status;
        err.code = (data && data.error) || 'urmi_error';
        err.data = data;
        throw err;
    }
    return data;
}

async function getCategories() {
    const data = await urmiFetch('/categories');
    return data.results || data.categories || [];
}

async function getProducts(query = {}) {
    const qs = new URLSearchParams();
    if (query.category != null && query.category !== '') qs.set('category', String(query.category));
    if (query.in_stock === true || query.in_stock === 'true') qs.set('in_stock', 'true');
    if (query.page) qs.set('page', String(query.page));
    const path = '/products' + (qs.toString() ? '?' + qs.toString() : '');
    const data = await urmiFetch(path);
    return {
        count: data.count || 0,
        results: data.results || data.products || []
    };
}

async function getBalance() {
    return urmiFetch('/balance');
}

async function buy(productId, quantity = 1) {
    return urmiFetch('/buy', {
        method: 'POST',
        body: { product: Number(productId), quantity: Number(quantity) || 1 }
    });
}

/** Map product title keywords → customer category slug */
function inferCategory(title) {
    const t = String(title || '').toLowerCase();
    if (
        t.includes('textplus') ||
        t.includes('nextplus') ||
        t.includes('texting') ||
        t.includes('text app')
    ) {
        return 'texting app';
    }
    if (t.includes('tiktok') || t.includes('tik tok')) return 'tiktok';
    if (t.includes('instagram') || t.includes('insta')) return 'instagram';
    if (t.includes('facebook') || /\bfb\b/.test(t)) return 'facebook accounts';
    if (t.includes('twitter') || t.includes('x.com')) return 'twitter (x)';
    if (t.includes('snapchat') || t.includes('snap')) return 'snapchat';
    if (t.includes('google voice')) return 'google voice logs';
    if (t.includes('vpn') || t.includes('expressvpn') || t.includes('nord') || t.includes('avast')) {
        if (t.includes('7 day') || t.includes('7days') || t.includes('7-day')) return 'premium vpn 7 days';
        return 'premium vpn 1 month';
    }
    if (t.includes('icloud') || t.includes('discord')) return 'usa logs';
    if (t.includes('hotmail') || t.includes('outlook')) return 'hotmail';
    if (t.includes('reddit')) return 'reddit';
    if (t.includes('chatgpt') || t.includes('openai')) return 'chatgpt';
    if (t.includes('proxy')) return 'proxy';
    if (t.includes('usa') && t.includes('number')) return 'usa number';
    if (t.includes('usa') && t.includes('follower')) return 'usa real followers';
    if (t.includes('format')) return 'formats';
    return 'other';
}

/**
 * Light cleanup only — do NOT delete or hide admin categories.
 * Only merge obvious texting duplicates into "texting app".
 */
function normalizeCat(name) {
    let c = String(name || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
    if (!c) return 'other';

    // texting only
    if (
        c.includes('texting') ||
        c.includes('textplus') ||
        c.includes('nextplus') ||
        c === 'text app' ||
        c === 'usa texting app' ||
        c === 'usa texting'
    ) {
        return 'texting app';
    }

    // small aliases — keep everything else as-is
    if (c === 'facebook' || c === 'fb') return 'facebook accounts';
    if (c === 'facebook account') return 'facebook accounts';
    if (c === 'tik tok') return 'tiktok';
    if (c === 'twitter' || c === 'twitter x' || c === 'x') return 'twitter (x)';
    if (c === 'format') return 'formats';
    if (c === 'usa log' || c === 'usa logs account' || c === 'usa logs accounts') return 'usa logs';
    if (c === 'usa icloud' || c === 'icloud') return 'usa logs';
    if (c === 'vpn') return 'premium vpn 1 month';
    if (c === 'urmi') return 'other';
    return c;
}

/**
 * Place Urmi products into real categories (Facebook, Instagram, TikTok, VPN…).
 * Never use a generic "urmi" bucket. Always return a product (even 0 stock).
 */
function mapProduct(p, overrides = {}, categoryMap = {}) {
    const id = Number(p.id);
    if (!id) return null;
    const ov = overrides[String(id)] || overrides[id] || {};
    // Only hide if admin explicitly disabled this product
    if (ov.enabled === false) return null;

    const cost = Number(p.price) || 0;
    const sell = ov.sellPrice != null && ov.sellPrice !== '' ? Number(ov.sellPrice) : cost;
    const stock = Number(p.stock != null ? p.stock : 0) || 0;
    const inStock = p.in_stock !== false && stock > 0;

    const title = p.name || p.title || ('Product ' + id);
    let catName =
        categoryMap[String(p.category_id)] ||
        categoryMap[p.category_id] ||
        p.category_name ||
        p.category ||
        '';
    catName = normalizeCat(catName);

    if (!catName || catName === 'urmi' || catName === 'other') {
        catName = normalizeCat(inferCategory(title));
    }

    // Strong title-based placement so items land in the right customer category
    const titleL = String(title).toLowerCase();
    if (titleL.includes('textplus') || titleL.includes('nextplus') || titleL.includes('texting')) {
        catName = 'texting app';
    } else if (titleL.includes('tiktok') || titleL.includes('tik tok')) {
        catName = 'tiktok';
    } else if (titleL.includes('instagram') || titleL.includes('insta')) {
        catName = 'instagram';
    } else if (titleL.includes('facebook') || /\bfb\b/.test(titleL)) {
        catName = 'facebook accounts';
    } else if (titleL.includes('twitter') || titleL.includes('x.com')) {
        catName = 'twitter (x)';
    } else if (titleL.includes('snapchat')) {
        catName = 'snapchat';
    } else if (titleL.includes('vpn') || titleL.includes('expressvpn') || titleL.includes('nord') || titleL.includes('avast')) {
        catName =
            titleL.includes('7 day') || titleL.includes('7days') || titleL.includes('7-day')
                ? 'premium vpn 7 days'
                : 'premium vpn 1 month';
    } else if (titleL.includes('icloud') || titleL.includes('discord')) {
        catName = 'usa logs';
    }

    return {
        _id: 'urmi_' + id,
        id: 'urmi_' + id,
        urmiId: id,
        source: 'urmi',
        title,
        category: catName,
        price: sell,
        costPrice: cost,
        description: (p.description || '').trim(),
        image: p.image || '',
        stock: inStock ? stock : 0,
        piecesLeft: inStock ? stock : 0,
        inStock
    };
}

module.exports = {
    enabled,
    getCategories,
    getProducts,
    getBalance,
    buy,
    mapProduct,
    inferCategory,
    normalizeCat,
    URMI_BASE
};
