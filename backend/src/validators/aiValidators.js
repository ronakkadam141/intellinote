const {body}= require('express-validator');

const {VALID_ACTIONS,VALID_IMAGE_ACTIONS}= require('../services/aiService');

const textActionValidators = [
    body('text').isString().trim().notEmpty().withMessage('text is required').isLength({max:8000}),
    body('action').isIn(VALID_ACTIONS).withMessage(`action must be one of: ${VALID_ACTIONS.join(',')}`),
    body('context').optional().isString().trim().isLength({max:2000}),
];

const isOwnImage = (value) => {
    const cloud = process.env.CLOUDINARY_CLOUD_NAME;
    const url = new URL(value); // an invalid URL throws, which fails validation
    return Boolean(cloud)
        && url.protocol === 'https:'
        && url.hostname === 'res.cloudinary.com'
        && url.pathname.startsWith(`/${cloud}/image/upload/`);
};

const imageActionValidators = [
    body('imageUrl').isString().custom(isOwnImage).withMessage('imageUrl must be an uploaded image'),
    body('action').isIn(VALID_IMAGE_ACTIONS).withMessage(`action must be one of: ${VALID_IMAGE_ACTIONS.join(',')}`),
];

module.exports= {textActionValidators,imageActionValidators};