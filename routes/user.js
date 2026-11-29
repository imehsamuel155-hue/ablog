const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Product = require('../models/Product');
const Pack = require('../models/Pack');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'ablogs_dev_secret';

function auth(req, res, next) {
    try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        if (!token) return res.status(401).json({ error: 'Login required' });
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch (e) {
        return res.status(401).json({ error: 'Invalid session' });
    }
}

router.get('/me', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                balance: user.balance
            }
        });
    } catch (e) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.get('/dashboard', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) return res.status(404).json({ error: 'User not found' });
        const orderCount = await Order.countDocuments({ user: user._id });
        const recentOrders = await Order.find({ user: user._id }).sort({ createdAt: -1 }).limit(5);
        const deposits = await Transaction.find({ user: user._id, type: 'deposit' });
        const lifetimeDeposit = deposits.reduce((s, t) => s + Number(t.amount || 0), 0);
        const totalFunded = lifetimeDeposit;
        res.json({
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                balance: user.balance
            },
            orderCount,
            lifetimeDeposit,
            totalFunded,
            recentOrders
        });
    } catch (e) {
        res.status(500).json({ error: 'Failed' });
    }
});


router.get('/transactions', auth, async (req, res) => {
    try {
        const items = await Transaction.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(100).lean();
        res.json({
            items: items.map((t) => ({
                id: String(t._id),
                type: t.type,
                amount: t.amount,
                balanceAfter: t.balanceAfter,
                note: t.note || '',
                reference: t.reference || '',
                createdAt: t.createdAt
            }))
        });
    } catch (e) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.get('/orders', auth, async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(100).lean();
        const normalized = orders.map((o) => {
            let loginText = '';
            let link = '';
            let formatText = '';
            const raw = o.deliveryInfo;
            try {
                const info = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
                const ld = info.loginDetails != null ? info.loginDetails : info.keys;
                if (Array.isArray(ld)) loginText = ld.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');
                else if (ld != null && typeof ld === 'object') loginText = JSON.stringify(ld, null, 2);
                else loginText = ld != null ? String(ld) : '';
                link = info.deliveryLink || info.previewLink || '';
                formatText = info.formatText ? String(info.formatText) : '';
            } catch (_) {
                loginText = raw != null ? String(raw) : '';
            }
            if (loginText === '[object Object]') loginText = '';
            return {
                ...o,
                id: String(o._id),
                deliveryInfo: typeof raw === 'string' ? raw : JSON.stringify(raw || {}),
                loginDetails: loginText,
                previewLink: link,
                formatText
            };
        });
        res.json({ orders: normalized });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/buy-log', auth, async (req, res) => {
    try {
        const productId = String(req.body.productId || '').trim();

        // ---- Urmi auto-buy ----
        if (productId.startsWith('urmi_')) {
            const urmi = require('../services/urmi');
            if (!urmi.enabled()) {
                return res.status(400).json({ error: 'Urmi catalog is not connected' });
            }
            const urmiId = Number(productId.replace(/^urmi_/, ''));
            if (!urmiId) return res.status(400).json({ error: 'Invalid Urmi product' });

            const SiteSettings = require('../models/SiteSettings');
            let overrides = {};
            try {
                const s = await SiteSettings.findOne({ key: 'main' }).lean();
                if (s && s.urmiOverrides) {
                    overrides =
                        s.urmiOverrides instanceof Map
                            ? Object.fromEntries(s.urmiOverrides)
                            : s.urmiOverrides;
                }
            } catch (_) { }

            let mapped = null;
            try {
                const categoryMap = {};
                try {
                    const cats = await urmi.getCategories();
                    (cats || []).forEach((c) => {
                        const name = (c.name || c.slug || '').toString().trim();
                        if (c.id != null && name) categoryMap[String(c.id)] = name;
                    });
                } catch (_) { }
                let raw = null;
                for (let page = 1; page <= 5; page++) {
                    const { results } = await urmi.getProducts({ page });
                    raw = (results || []).find((p) => Number(p.id) === urmiId);
                    if (raw) break;
                    if (!results || results.length < 20) break;
                }
                if (!raw) return res.status(404).json({ error: 'Account not found' });
                mapped = urmi.mapProduct(raw, overrides, categoryMap);
            } catch (e) {
                return res.status(502).json({ error: e.message || 'Could not reach Urmi catalog' });
            }
            if (!mapped || mapped.stock <= 0) {
                return res.status(400).json({ error: 'Out of stock' });
            }

            let qty = Math.max(1, Math.min(Number(req.body.quantity) || 1, Number(mapped.stock) || 1));
            const unitPrice = Number(mapped.price);
            const sellPrice = unitPrice * qty;
            const user = await User.findById(req.user.id);
            if (!user) return res.status(404).json({ error: 'User not found' });
            if (Number(user.balance) < sellPrice) {
                return res.status(400).json({ error: 'Insufficient balance. Fund your wallet.' });
            }

            let buyRes;
            try {
                buyRes = await urmi.buy(urmiId, qty);
            } catch (e) {
                const code = e.code || '';
                if (code === 'insufficient_balance' || e.status === 402) {
                    return res.status(502).json({
                        error: 'Supplier wallet is low. Try again later or contact support.'
                    });
                }
                if (code === 'out_of_stock' || e.status === 409) {
                    return res.status(400).json({ error: 'Out of stock' });
                }
                return res.status(502).json({ error: e.message || 'Purchase from supplier failed' });
            }

            const keysRaw = Array.isArray(buyRes.keys) ? buyRes.keys : (buyRes.keys != null ? [buyRes.keys] : []);
            const keys = keysRaw.map((k) => {
                if (k == null) return '';
                if (typeof k === 'string') return k;
                if (typeof k === 'object') {
                    if (k.key) return String(k.key);
                    if (k.login || k.loginDetails) return String(k.login || k.loginDetails);
                    if (k.email || k.password || k.user) {
                        const parts = [];
                        if (k.email) parts.push(String(k.email));
                        if (k.user || k.username) parts.push(String(k.user || k.username));
                        if (k.password || k.pass) parts.push(String(k.password || k.pass));
                        if (k.token || k['2fa']) parts.push(String(k.token || k['2fa']));
                        return parts.filter(Boolean).join(':') || JSON.stringify(k);
                    }
                    try { return JSON.stringify(k); } catch (_) { return String(k); }
                }
                return String(k);
            }).filter(Boolean);
            const loginDetails = keys.join('\n');

            user.balance = Number(user.balance) - sellPrice;
            await user.save();

            const order = await Order.create({
                user: user._id,
                type: 'urmi',
                urmiProductId: urmiId,
                title: mapped.title,
                amount: sellPrice,
                deliveryInfo: JSON.stringify({
                    loginDetails,
                    keys,
                    urmiOrderId: buyRes.order_id || null,
                    costCharged: buyRes.charge || mapped.costPrice,
                    previewLink: ''
                }),
                status: 'completed'
            });

            await Transaction.create({
                user: user._id,
                type: 'purchase',
                amount: sellPrice,
                balanceAfter: user.balance,
                note: 'Urmi: ' + mapped.title,
                reference: 'URMI_' + (buyRes.order_id || order._id)
            });

            return res.json({
                ok: true,
                balance: user.balance,
                order: {
                    id: order._id,
                    title: mapped.title,
                    amount: sellPrice,
                    loginDetails,
                    previewLink: ''
                }
            });
        }

        // ---- Local stock ----
        const product = await Product.findById(productId);
        if (!product || product.isActive === false) {
            return res.status(404).json({ error: 'Account not found' });
        }
        const available = (product.stockItems || []).filter((s) => !s.sold);
        if (!available.length) return res.status(400).json({ error: 'Out of stock' });

        let items = [];
        if (req.body.stockItemId) {
            const one = product.stockItems.id(req.body.stockItemId);
            if (!one || one.sold) return res.status(400).json({ error: 'That piece is sold out' });
            items = [one];
        } else {
            const qty = Math.max(1, Math.min(Number(req.body.quantity) || 1, available.length));
            items = available.slice(0, qty);
        }

        const unitPrice = Number(product.price);
        const total = unitPrice * items.length;
        const user = await User.findById(req.user.id);
        if (Number(user.balance) < total) {
            return res.status(400).json({ error: 'Insufficient balance. Fund your wallet.' });
        }

        user.balance = Number(user.balance) - total;
        await user.save();

        const loginParts = [];
        const links = [];
        for (const item of items) {
            item.sold = true;
            item.soldTo = user._id;
            item.soldAt = new Date();
            if (item.loginDetails) {
                const ld = item.loginDetails;
                loginParts.push(typeof ld === 'string' ? ld : (ld && typeof ld === 'object' ? JSON.stringify(ld) : String(ld)));
            }
            if (item.previewLink) links.push(item.previewLink);
        }
        await product.save();

        const order = await Order.create({
            user: user._id,
            type: 'log',
            product: product._id,
            title: product.title,
            amount: total,
            deliveryInfo: JSON.stringify({
                loginDetails: loginParts.join('\n\n'),
                previewLink: links[0] || '',
                quantity: items.length
            }),
            status: 'completed'
        });

        await Transaction.create({
            user: user._id,
            type: 'purchase',
            amount: total,
            balanceAfter: user.balance,
            note: 'Log: ' + product.title + (items.length > 1 ? (' x' + items.length) : ''),
            reference: 'LOG_' + order._id
        });

        res.json({
            ok: true,
            balance: user.balance,
            order: {
                id: order._id,
                title: product.title,
                amount: total,
                loginDetails: loginParts.join('\n\n'),
                previewLink: links[0] || '',
                quantity: items.length
            }
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message || 'Purchase failed' });
    }
});

router.post('/buy-pack', auth, async (req, res) => {
    try {
        const pack = await Pack.findById(req.body.packId);
        if (!pack || pack.isActive === false) return res.status(404).json({ error: 'Pack not found' });
        const user = await User.findById(req.user.id);
        if (Number(user.balance) < Number(pack.price)) {
            return res.status(400).json({ error: 'Insufficient balance. Fund your wallet.' });
        }
        user.balance = Number(user.balance) - Number(pack.price);
        await user.save();

        const order = await Order.create({
            user: user._id,
            type: 'pack',
            pack: pack._id,
            title: pack.title,
            amount: pack.price,
            deliveryInfo: JSON.stringify({
                deliveryLink: pack.deliveryLink || '',
                formatText: pack.formatText || '',
                kind: pack.kind
            }),
            status: 'completed'
        });

        await Transaction.create({
            user: user._id,
            type: 'purchase',
            amount: pack.price,
            balanceAfter: user.balance,
            note: 'Pack: ' + pack.title,
            reference: 'PACK_' + order._id
        });

        res.json({
            ok: true,
            balance: user.balance,
            deliveryLink: pack.deliveryLink || '',
            formatText: pack.formatText || '',
            message: 'Purchase successful'
        });
    } catch (e) {
        res.status(500).json({ error: e.message || 'Purchase failed' });
    }
});

router.put('/profile', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        // name, email, phone stay read-only; password only
        if (req.body.password && String(req.body.password).length >= 6) {
            user.password = await bcrypt.hash(String(req.body.password), 10);
            await user.save();
            return res.json({ ok: true, message: 'Password updated' });
        }
        res.json({
            ok: true,
            user: { id: user._id, name: user.name, email: user.email, phone: user.phone, balance: user.balance }
        });
    } catch (e) {
        res.status(500).json({ error: 'Update failed' });
    }
});

module.exports = router;
