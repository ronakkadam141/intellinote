const mongoose = require('mongoose');
const Invitation = require('../models/Invitation');
const User = require('../models/User');
const WorkspaceMember = require('../models/WorkspaceMember');
const Workspace = require('../models/Workspace');
const { push, notify } = require('../lib/events');

async function tellSender(invite, inviteeId, verb) {
    const [who, workspace] = await Promise.all([
        User.findById(inviteeId).select('displayName').lean(),
        Workspace.findById(invite.workspaceId).select('name').lean(),
    ]);
    await notify(invite.inviterId, `${who?.displayName || 'Someone'} ${verb} your invitation to ${workspace?.name || 'your workspace'}.`);
}

const MAX_PENDING_FROM_SENDER = 3;
const MAX_PENDING_TOTAL = 20;
// Wait before re-inviting, growing with each decline. The last value repeats.
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const REINVITE_WAITS = [MIN, 5 * MIN, 30 * MIN, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 3 * DAY, 5 * DAY, 10 * DAY];

const waitFor = (declines) => REINVITE_WAITS[Math.min(Math.max(declines, 1), REINVITE_WAITS.length) - 1];

function describe(ms) {
    const [size, unit] = ms >= DAY ? [DAY, 'day'] : ms >= HOUR ? [HOUR, 'hour'] : [MIN, 'minute'];
    const n = Math.ceil(ms / size);
    return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

const fail = (res, status, code, message) =>
    res.status(status).json({ success: false, error: { code, message } });

// POST /api/workspaces/:workspaceId/members/invite (owners only, enforced by the route)
async function sendInvite(req, res, next) {
    try {
        const { workspaceId } = req.params;
        const { role = 'editor' } = req.body;
        const identifier = String(req.body.identifier).trim();
        if (!['editor', 'viewer'].includes(role)) return fail(res, 400, 'INVALID_ROLE', 'Role must be editor or viewer.');

        const query = identifier.includes('@') ? { email: identifier.toLowerCase() } : { displayName: identifier };
        // Strength 2 makes the match case-insensitive without building a regex from user input.
        const users = await User.find(query).collation({ locale: 'en', strength: 2 }).select('_id displayName').limit(2);
        if (!users.length) return fail(res, 404, 'USER_NOT_FOUND', 'No account found with that email or username.');
        if (users.length > 1) return fail(res, 409, 'AMBIGUOUS_USERNAME', 'Several people use that username. Invite by email instead.');
        const invitee = users[0];

        if (await WorkspaceMember.exists({ workspaceId, userId: invitee._id })) {
            return fail(res, 409, 'ALREADY_A_MEMBER', 'This person is already in the workspace.');
        }

        const existing = await Invitation.findOne({ workspaceId, inviteeId: invitee._id });
        if (existing?.status === 'pending') return fail(res, 409, 'ALREADY_INVITED', 'This person already has a pending invitation.');
        const waitLeft = existing ? existing.updatedAt.getTime() + waitFor(existing.declineCount) - Date.now() : 0;
        if (waitLeft > 0) {
            return fail(res, 429, 'RECENTLY_DECLINED', `They declined. You can invite them again in ${describe(waitLeft)}.`);
        }

        const pending = { inviteeId: invitee._id, status: 'pending' };
        const [fromSender, total] = await Promise.all([
            Invitation.countDocuments({ ...pending, inviterId: req.user.id }),
            Invitation.countDocuments(pending),
        ]);
        if (fromSender >= MAX_PENDING_FROM_SENDER || total >= MAX_PENDING_TOTAL) {
            return fail(res, 429, 'INVITE_LIMIT', 'This person has too many pending invitations. Try again after they respond.');
        }

        await Invitation.findOneAndUpdate(
            { workspaceId, inviteeId: invitee._id },
            { inviterId: req.user.id, role, status: 'pending' },
            { upsert: true },
        );
        push(invitee._id);
        return res.status(201).json({ success: true, data: { invited: invitee.displayName } });
    } catch (err) {
        return next(err);
    }
}

// GET /api/invitations: the signed-in user's pending invitations.
async function listMine(req, res, next) {
    try {
        const found = await Invitation.find({ inviteeId: req.user.id, status: 'pending' })
            .sort({ updatedAt: -1 })
            .populate('workspaceId', 'name')
            .populate('inviterId', 'displayName')
            .lean();
        // Invitations to workspaces that have since been deleted are cleared out.
        const orphans = found.filter((i) => !i.workspaceId).map((i) => i._id);
        if (orphans.length) await Invitation.deleteMany({ _id: { $in: orphans } });

        const invitations = found.filter((i) => i.workspaceId).map((i) => ({
            id: i._id,
            role: i.role,
            workspaceName: i.workspaceId.name,
            inviterName: i.inviterId?.displayName || 'Someone',
        }));
        return res.status(200).json({ success: true, data: { invitations } });
    } catch (err) {
        return next(err);
    }
}

// POST /api/invitations/:invitationId/(accept|decline)
const respond = (accept) => async (req, res, next) => {
    try {
        const { invitationId } = req.params;
        // Filtering on inviteeId means nobody can answer someone else's invitation.
        const mine = { _id: invitationId, inviteeId: req.user.id, status: 'pending' };
        const gone = () => fail(res, 404, 'INVITATION_NOT_FOUND', 'This invitation is no longer available.');
        if (!mongoose.isValidObjectId(invitationId)) return gone();

        if (!accept) {
            const declined = await Invitation.findOneAndUpdate(mine, { status: 'declined', $inc: { declineCount: 1 } });
            if (!declined) return gone();
            await tellSender(declined, req.user.id, 'declined');
            return res.status(200).json({ success: true, data: {} });
        }

        const invite = await Invitation.findOne(mine);
        if (!invite) return gone();
        // An invitation dies if its sender is no longer an owner.
        const stillValid = await WorkspaceMember.exists({ workspaceId: invite.workspaceId, userId: invite.inviterId, role: 'owner' });
        if (stillValid) {
            await WorkspaceMember.updateOne(
                { workspaceId: invite.workspaceId, userId: req.user.id },
                { $setOnInsert: { role: invite.role, invitedBy: invite.inviterId, joinedAt: new Date() } },
                { upsert: true },
            );
        }
        await invite.deleteOne();
        if (stillValid) await tellSender(invite, req.user.id, 'accepted');
        return stillValid ? res.status(200).json({ success: true, data: {} }) : gone();
    } catch (err) {
        return next(err);
    }
};

module.exports = { sendInvite, listMine, accept: respond(true), decline: respond(false) };
