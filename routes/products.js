const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Pack = require('../models/Pack');
const SiteSettings = require('../models/SiteSettings');
const urmi = require('../services/urmi');

const router = express.Router();

const PREFERRED_CAT_ORDER = [
    'facebook accounts',
    'facebook',
    'tiktok',
    'twitter (x)',
    'instagram',
    'premium vpn 1 month',
    'premium vpn 7 days',
    'vpn',
    'texting app',
    'usa logs',
    'usa real facebook',
    'usa real followers',
    'google voice logs',
    'snapchat',
    'formats',
    '0 follower tiktok',
    'usa number'
];

function preferredCategoryOrder(cats) {
    const list = [...new Set((cats || []).map((c) => String(c || '').toLowerCase().trim()).filter(Boolean))];
    list.sort((a, b) => {
        const ia = PREFERRED_CAT_ORDER.indexOf(a);
        const ib = PREFERRED_CAT_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
    return list;
}

async function getUrmiOverrides() {
    try {
        const s = await SiteSettings.findOne({ key: 'main' }).lean();
        const map = {};
        if (s && s.urmiOverrides) {
            const raw = s.urmiOverrides instanceof Map ? Object.fromEntries(s.urmiOverrides) : s.urmiOverrides;
            Object.keys(raw || {}).forEach((k) => {
                map[String(k)] = raw[k];
            });
        }
        return map;
    } catch (_) {
        return {};
    }
}

async function fetchUrmiCatalog() {
    if (!urmi.enabled()) {
        console.warn('[urmi] disabled — set URMI_API_KEY and URMI_API_BASE on Render');
        return [];
    }
    try {
        const overrides = await getUrmiOverrides();
        const categoryMap = {};
        try {
            const cats = await urmi.getCategories();
            (cats || []).forEach((c) => {
                const name = (c.name || c.slug || '').toString().trim();
                if (c.id != null && name) categoryMap[String(c.id)] = name;
            });
        } catch (e) {
            console.error('[urmi] categories failed:', e.message);
        }

        let page = 1;
        let all = [];
        // Pull up to 15 pages so large catalogs still appear
        for (; page <= 15; page++) {
            const { results } = await urmi.getProducts({ page });
            if (!results || !results.length) break;
            all = all.concat(results);
            if (results.length < 10) break;
        }

        const mapped = all.map((p) => urmi.mapProduct(p, overrides, categoryMap)).filter(Boolean);
        console.log('[urmi] catalog products:', mapped.length);
        return mapped;
    } catch (e) {
        console.error('[urmi] catalog error:', e.message);
        return [];
    }
}

function catAliases(name) {
    const n = String(name || '').toLowerCase().trim();
    const set = new Set([n, urmi.normalizeCat(n)]);
    if (n.includes('facebook')) {
        set.add('facebook');
        set.add('facebook accounts');
    }
    if (n.includes('tiktok') || n.includes('tik tok')) {
        set.add('tiktok');
    }
    if (n.includes('twitter') || n === 'x' || n.includes('twitter (x)')) {
        set.add('twitter (x)');
        set.add('twitter');
    }
    if (n.includes('instagram') || n.includes('insta')) set.add('instagram');
    if (n.includes('vpn')) {
        set.add('vpn');
        set.add('premium vpn 1 month');
        set.add('premium vpn 7 days');
    }
    if (n.includes('texting') || n.includes('textplus') || n.includes('nextplus')) set.add('texting app');
    if (n.includes('usa') && n.includes('log')) set.add('usa logs');
    if (n.includes('format')) set.add('formats');
    return set;
}

function catMatch(productCat, selected) {
    if (!selected) return true;
    const a = catAliases(productCat);
    const b = catAliases(selected);
    for (const x of a) {
        if (b.has(x)) return true;
    }
    // also allow contains either way for long names like "0 follower tiktok"
    const ps = String(productCat || '').toLowerCase();
    const ss = String(selected || '').toLowerCase();
    if (ps && ss && (ps === ss || ps.includes(ss) || ss.includes(ps))) return true;
    return false;
}

router.get('/', async (req, res) => {
    try {
        const category = String(req.query.category || '').trim().toLowerCase();
        const q = String(req.query.q || '').trim();

        // Load all active local products, then filter in memory with normalizeCat
        // so "facebook" and "facebook accounts" still match
        const products = await Product.find({ isActive: { $ne: false } }).sort({ createdAt: -1 }).lean();
        let local = products.map((p) => {
            const left = (p.stockItems || []).filter((s) => !s.sold).length;
            // Keep admin category name as saved — do not rewrite or products disappear from X / TikTok / etc.
            const rawCat = String(p.category || 'other').trim();
            return {
                _id: String(p._id),
                id: String(p._id),
                source: 'local',
                title: p.title,
                category: rawCat,
                price: p.price,
                description: p.description || '',
                image: p.image || '',
                stock: left,
                piecesLeft: left
            };
        });

        let remote = await fetchUrmiCatalog();

        if (category) {
            local = local.filter((p) => catMatch(p.category, category));
            remote = remote.filter((p) => catMatch(p.category, category));
        }
        if (q) {
            const ql = q.toLowerCase();
            const matchQ = (p) =>
                (p.title || '').toLowerCase().includes(ql) ||
                (p.category || '').toLowerCase().includes(ql) ||
                (p.description || '').toLowerCase().includes(ql);
            local = local.filter(matchQ);
            remote = remote.filter(matchQ);
        }

        res.json({ products: [...local, ...remote] });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to load accounts' });
    }
});

router.get('/meta/categories', async (req, res) => {
    try {
        const set = new Set();

        // 1) Admin-defined categories (never drop these)
        try {
            const settings = await SiteSettings.findOne({ key: 'main' }).lean();
            ((settings && settings.categories) || []).forEach((c) => {
                const n = urmi.normalizeCat(c);
                if (n && n !== 'other') set.add(n);
                // also keep original lowercase form if different
                const raw = String(c || '').toLowerCase().trim();
                if (raw) set.add(raw);
            });
        } catch (_) { }

        // 2) Categories from local products
        try {
            const cats = await Product.distinct('category', { isActive: { $ne: false } });
            (cats || []).forEach((c) => {
                const n = urmi.normalizeCat(c);
                if (n) set.add(n);
            });
        } catch (_) { }

        // 3) Categories from Urmi (mapped to real names)
        if (urmi.enabled()) {
            try {
                const uc = await urmi.getCategories();
                (uc || []).forEach((c) => {
                    const name = (c.name || c.slug || '').toString().trim();
                    if (name) set.add(urmi.normalizeCat(name));
                });
            } catch (e) {
                console.error('[urmi] meta categories:', e.message);
            }
            // Also derive from live products so every mapped bucket appears
            try {
                const remote = await fetchUrmiCatalog();
                remote.forEach((p) => {
                    if (p.category) set.add(String(p.category).toLowerCase());
                });
            } catch (_) { }
        }

        // Always ensure core slots exist in the dropdown
        [
            'facebook accounts',
            'tiktok',
            'twitter (x)',
            'instagram',
            'premium vpn 1 month',
            'premium vpn 7 days',
            'texting app',
            'usa logs',
            'formats'
        ].forEach((c) => set.add(c));

        res.json({ categories: preferredCategoryOrder([...set]) });
    } catch (e) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.get('/packs', async (req, res) => {
    try {
        const kind = String(req.query.kind || '').toLowerCase().trim();
        const filter = { isActive: { $ne: false } };
        if (['working', 'tools', 'format'].includes(kind)) filter.kind = kind;
        const items = await Pack.find(filter).sort({ createdAt: -1 }).lean();
        res.json({
            items: items.map((it) => ({
                _id: String(it._id),
                id: String(it._id),
                kind: it.kind,
                title: it.title,
                price: it.price,
                description: it.description || '',
                pictureCount: it.pictureCount || 0,
                videoCount: it.videoCount || 0,
                formatText: it.formatText || '',
                previewImages: it.previewImages || [],
                coverImage: it.coverImage || '',
                deliveryLink: it.deliveryLink || ''
            }))
        });
    } catch (e) {
        res.status(500).json({ error: 'Failed to load packs' });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const id = String(req.params.id || '').trim();

        if (id.startsWith('urmi_')) {
            const urmiId = Number(id.replace(/^urmi_/, ''));
            if (!urmiId || !urmi.enabled()) {
                return res.status(404).json({ error: 'Account not found' });
            }
            const overrides = await getUrmiOverrides();
            let raw = null;
            for (let page = 1; page <= 15; page++) {
                const { results } = await urmi.getProducts({ page });
                raw = (results || []).find((p) => Number(p.id) === urmiId);
                if (raw) break;
                if (!results || results.length < 10) break;
            }
            if (!raw) return res.status(404).json({ error: 'Account not found' });
            const categoryMap = {};
            try {
                const cats = await urmi.getCategories();
                (cats || []).forEach((c) => {
                    const name = (c.name || c.slug || '').toString().trim();
                    if (c.id != null && name) categoryMap[String(c.id)] = name;
                });
            } catch (_) { }
            const mapped = urmi.mapProduct(raw, overrides, categoryMap);
            if (!mapped) return res.status(404).json({ error: 'Account not found' });
            return res.json({
                product: {
                    _id: mapped.id,
                    id: mapped.id,
                    source: 'urmi',
                    urmiId: mapped.urmiId,
                    title: mapped.title,
                    category: mapped.category,
                    price: mapped.price,
                    description: mapped.description || '',
                    image: mapped.image || '',
                    stock: mapped.stock,
                    accounts: mapped.stock > 0 ? [{ id: 'auto', index: 1, previewLink: '' }] : []
                }
            });
        }

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(404).json({ error: 'Invalid id' });
        }
        const product = await Product.findById(id).lean();
        if (!product || product.isActive === false) {
            return res.status(404).json({ error: 'Account not found' });
        }
        const available = (product.stockItems || [])
            .filter((s) => !s.sold)
            .map((s, i) => ({
                id: String(s._id),
                index: i + 1,
                previewLink: s.previewLink || ''
            }));
        res.json({
            product: {
                _id: String(product._id),
                id: String(product._id),
                source: 'local',
                title: product.title,
                category: String(product.category || 'other').trim(),
                price: product.price,
                description: product.description || '',
                image: product.image || '',
                stock: available.length,
                accounts: available
            }
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to load account' });
    }
});

module.exports = router;
