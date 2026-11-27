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

function mapProduct(p, overrides = {}) {
    const id = Number(p.id);
    const ov = overrides[String(id)] || overrides[id] || {};
    const cost = Number(p.price) || 0;
    const sell = ov.sellPrice != null && ov.sellPrice !== '' ? Number(ov.sellPrice) : cost;
    const enabled = ov.enabled !== false;
    if (!enabled) return null;
    const stock = Number(p.stock != null ? p.stock : 0) || 0;
    const inStock = p.in_stock !== false && stock > 0;
    const catName = p.category_name || p.category || 'urmi';
    return {
        _id: 'urmi_' + id,
        id: 'urmi_' + id,
        urmiId: id,
        source: 'urmi',
        title: p.name || p.title || ('Product ' + id),
        category: String(catName).toLowerCase().trim() || 'urmi',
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
    URMI_BASE
};
