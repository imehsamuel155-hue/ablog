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
    return Boolean(URMI_KEY && URMI_BASE);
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

/** Guess a normal category name from product title when API has no name */
function inferCategory(title) {
    const t = String(title || '').toLowerCase();
    if (t.includes('textplus') || t.includes('nextplus') || t.includes('texting') || t.includes('text app') || t.includes('texting app')) {
        return 'texting app';
    }
    if (t.includes('tiktok')) return 'tiktok';
    if (t.includes('instagram') || t.includes('insta')) return 'instagram';
    if (t.includes('facebook') || /\bfb\b/.test(t)) return 'facebook accounts';
    if (t.includes('twitter') || t.includes('x.com') || /\bx\b/.test(t)) return 'twitter (x)';
    if (t.includes('snapchat') || t.includes('snap')) return 'snapchat';
    if (t.includes('google voice')) return 'google voice logs';
    if (t.includes('vpn') || t.includes('expressvpn') || t.includes('nord') || t.includes('avast')) {
        if (t.includes('7 day') || t.includes('7days')) return 'premium vpn 7 days';
        return 'premium vpn 1 month';
    }
    if (t.includes('icloud') || t.includes('discord') || (t.includes('usa') && t.includes('log'))) return 'usa logs';
    if (t.includes('hotmail') || t.includes('outlook')) return 'hotmail';
    if (t.includes('reddit')) return 'reddit';
    if (t.includes('chatgpt') || t.includes('openai')) return 'chatgpt';
    if (t.includes('proxy')) return 'proxy';
    return 'other';
}

/** Collapse API/admin names into clean customer categories */
function normalizeCat(name) {
    let c = String(name || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
    if (!c) return 'other';
    // All texting apps → one category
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
    // Facebook variants
    if (c === 'facebook' || c === 'fb' || c.includes('facebook account')) return 'facebook accounts';
    if (c.includes('usa') && c.includes('facebook')) return 'usa real facebook';
    // USA logs / iCloud / discord style logs
    if (c === 'usa log' || c === 'usa logs account' || c === 'usa logs accounts') return 'usa logs';
    if (c === 'icloud' || c === 'usa icloud') return 'usa logs';
    // VPN
    if (c === 'vpn') return 'premium vpn 1 month';
    // TikTok variants keep separate 0-follower if named that way
    if (c === 'tik tok') return 'tiktok';
    if (c === 'urmi') return 'other';
    return c;
}

/**
 * @param {object} p - raw Urmi product
 * @param {object} overrides - price overrides
 * @param {object} categoryMap - { [category_id]: "Category Name" }
 */
function mapProduct(p, overrides = {}, categoryMap = {}) {
    const id = Number(p.id);
    const ov = overrides[String(id)] || overrides[id] || {};
    const cost = Number(p.price) || 0;
    const sell = ov.sellPrice != null && ov.sellPrice !== '' ? Number(ov.sellPrice) : cost;
    const enabled = ov.enabled !== false;
    if (!enabled) return null;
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
    // Never show a generic "urmi" bucket — place into real categories
    if (!catName || catName === 'urmi' || catName === 'other') {
        catName = normalizeCat(inferCategory(title));
    }
    // Title-based fix: texting products must always land in texting app
    const titleL = String(title || '').toLowerCase();
    if (titleL.includes('textplus') || titleL.includes('nextplus') || titleL.includes('texting')) {
        catName = 'texting app';
    }
    if (titleL.includes('icloud') || titleL.includes('discord')) {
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
