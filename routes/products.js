const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Pack = require('../models/Pack');
const SiteSettings = require('../models/SiteSettings');
const urmi = require('../services/urmi');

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
    'google voice logs',
    'snapchat',
    'formats'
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


const router = express.Router();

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
    if (!urmi.enabled()) return [];
    try {
        const overrides = await getUrmiOverrides();
        // Build id -> name map so products land in real categories (not "urmi")
        const categoryMap = {};
        try {
            const cats = await urmi.getCategories();
            (cats || []).forEach((c) => {
                const name = (c.name || c.slug || '').toString().trim();
                if (c.id != null && name) categoryMap[String(c.id)] = name;
            });
        } catch (_) { }
        let page = 1;
        let all = [];
        for (; page <= 5; page++) {
            const { results } = await urmi.getProducts({ page });
            if (!results || !results.length) break;
            all = all.concat(results);
            if (results.length < 20) break;
        }
        return all.map((p) => urmi.mapProduct(p, overrides, categoryMap)).filter(Boolean);
    } catch (e) {
        console.error('Urmi catalog error:', e.message);
        return [];
    }
}

router.get('/', async (req, res) => {
    try {
        const category = String(req.query.category || '').trim().toLowerCase();
        const q = String(req.query.q || '').trim();
        const filter = { isActive: { $ne: false } };
        if (category) filter.category = new RegExp('^' + category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
        if (q) {
            filter.$or = [
                { title: new RegExp(q, 'i') },
                { category: new RegExp(q, 'i') },
                { description: new RegExp(q, 'i') }
            ];
        }
        const products = await Product.find(filter).sort({ createdAt: -1 }).lean();
        const local = products.map((p) => {
            const left = (p.stockItems || []).filter((s) => !s.sold).length;
            return {
                _id: String(p._id),
                id: String(p._id),
                source: 'local',
                title: p.title,
                category: urmi.normalizeCat(p.category || 'other'),
                price: p.price,
                description: p.description || '',
                image: p.image || '',
                stock: left,
                piecesLeft: left
            };
        });

        let remote = await fetchUrmiCatalog();
        if (category) {
            remote = remote.filter((p) => String(p.category || '').toLowerCase() === category);
        }
        if (q) {
            const ql = q.toLowerCase();
            remote = remote.filter(
                (p) =>
                    (p.title || '').toLowerCase().includes(ql) ||
                    (p.category || '').toLowerCase().includes(ql) ||
                    (p.description || '').toLowerCase().includes(ql)
            );
        }

        res.json({ products: [...local, ...remote] });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to load accounts' });
    }
});

router.get('/meta/categories', async (req, res) => {
    try {
        const cats = await Product.distinct('category', { isActive: { $ne: false } });
        let adminCats = [];
        try {
            const settings = await SiteSettings.findOne({ key: 'main' }).lean();
            adminCats = (settings && settings.categories) || [];
        } catch (_) { }
        const set = new Set([...(adminCats || []), ...(cats || []).filter(Boolean)]);

        if (urmi.enabled()) {
            try {
                const uc = await urmi.getCategories();
                (uc || []).forEach((c) => {
                    const name = (c.name || c.slug || '').toString().trim();
                    if (name) set.add(name.toLowerCase());
                });
            } catch (_) { }
        }

        const normalized = [...set].map((c) => urmi.normalizeCat(c)).filter(Boolean);
        res.json({ categories: preferredCategoryOrder(normalized) });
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
            for (let page = 1; page <= 5; page++) {
                const { results } = await urmi.getProducts({ page });
                raw = (results || []).find((p) => Number(p.id) === urmiId);
                if (raw) break;
                if (!results || results.length < 20) break;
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
                category: product.category,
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
