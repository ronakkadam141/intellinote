const express = require('express');
const mongoose = require('mongoose');
const { authenticate } = require('../middleware/auth');
const Notification = require('../models/Notification');
const { subscribe } = require('../lib/events');

const router = express.Router();
router.use(authenticate);

router.get('/', subscribe);

router.get('/notifications', async (req, res, next) => {
    try {
        const notifications = await Notification.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(5).lean();
        res.json({ success: true, data: { notifications } });
    } catch (err) {
        next(err);
    }
});

router.delete('/notifications/:id', async (req, res, next) => {
    try {
        if (mongoose.isValidObjectId(req.params.id)) {
            await Notification.deleteOne({ _id: req.params.id, userId: req.user.id });
        }
        res.json({ success: true, data: {} });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
