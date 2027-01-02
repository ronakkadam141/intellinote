const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    message: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, expires: '7d' },
});

module.exports = mongoose.model('Notification', notificationSchema);
