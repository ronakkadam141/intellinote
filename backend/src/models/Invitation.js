const mongoose = require('mongoose');

const invitationSchema = new mongoose.Schema(
    {
        workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
        inviterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        inviteeId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['editor', 'viewer'], required: true },
        status: { type: String, enum: ['pending', 'declined'], default: 'pending' },
        declineCount: { type: Number, default: 0 },
    },
    { timestamps: true },
);

// One invitation per person per workspace.
invitationSchema.index({ inviteeId: 1, workspaceId: 1 }, { unique: true });

module.exports = mongoose.model('Invitation', invitationSchema);
