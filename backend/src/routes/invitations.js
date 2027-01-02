const express = require('express');
const { authenticate } = require('../middleware/auth');
const { listMine, accept, decline } = require('../controllers/invitationController');

const router = express.Router();
router.use(authenticate);

router.get('/', listMine);
router.post('/:invitationId/accept', accept);
router.post('/:invitationId/decline', decline);

module.exports = router;
