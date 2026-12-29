const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const {
    deleteExpiredEmailVerifications,
    emailIsRegistered,
    getEmailVerificationExpiry,
    saveEmailVerification,
    getEmailVerification,
    deleteEmailVerification,
} = require('../database/db');
const { sendVerificationCode } = require('../utils/email');

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_INTERVAL_MS = 60 * 1000;
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

// 만료된 인증 코드 행을 세션 정리와 같은 15분 간격으로 제거합니다.
const cleanupTimer = setInterval(() => {
    deleteExpiredEmailVerifications(Date.now())
        .catch((error) => console.error('Failed to clean up expired email verification codes:', error));
}, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

function normalizeEmail(value) {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function hashCode(email, code) {
    const secret = process.env.EMAIL_CODE_SECRET;
    if (!secret) throw new Error('EMAIL_CODE_SECRET 환경 변수가 설정되지 않았습니다.');
    return crypto.createHmac('sha256', secret).update(`${email}:${code}`).digest('hex');
}

function isValidEmail(email) {
    return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

router.post('/send', async (req, res, next) => {
    const email = normalizeEmail(req.body.email);
    if (!isValidEmail(email)) {
        return res.status(400).send({ message: '올바른 이메일 주소를 입력해주세요.' });
    }

    try {
        const existingUsers = await emailIsRegistered(email);
        if (existingUsers.length) {
            return res.status(409).send({ message: '이미 사용 중인 이메일입니다.' });
        }

        const existingCode = await getEmailVerificationExpiry(email);
        if (existingCode.length && existingCode[0].expired_at - CODE_LIFETIME_MS + RESEND_INTERVAL_MS > Date.now()) {
            return res.status(429).send({ message: '인증 코드는 1분 후 다시 요청할 수 있습니다.' });
        }

        const code = crypto.randomInt(100000, 1000000).toString();
        const hashedCode = hashCode(email, code);
        await sendVerificationCode(email, code);
        await saveEmailVerification(email, hashedCode, Date.now() + CODE_LIFETIME_MS);

        return res.send({ message: '인증 코드를 이메일로 보냈습니다. 10분 안에 입력해주세요.' });
    } catch (error) {
        next(error);
    }
});

router.post('/verify', async (req, res, next) => {
    const email = normalizeEmail(req.body.email);
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
        return res.status(400).send({ message: '이메일과 6자리 인증 코드를 확인해주세요.' });
    }

    try {
        const rows = await getEmailVerification(email);
        if (!rows.length || Number(rows[0].expired_at) <= Date.now()) {
            await deleteEmailVerification(email);
            return res.status(400).send({ message: '인증 코드가 없거나 만료되었습니다. 새 코드를 요청해주세요.' });
        }

        const actual = Buffer.from(hashCode(email, code), 'hex');
        const expected = Buffer.from(rows[0].hashed_code, 'hex');
        if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
            return res.status(400).send({ message: '인증 코드가 올바르지 않습니다.' });
        }

        req.session.verifiedEmail = email;
        await deleteEmailVerification(email);
        return res.send({ message: '이메일 인증이 완료되었습니다.' });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
