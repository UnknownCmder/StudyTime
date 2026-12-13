const express = require('express'); // 통계 조회용 HTTP 라우터를 생성하는 Express 모듈입니다.
const router = express.Router(); // 공개 순위와 로그인 사용자 통계 API를 묶습니다.
const { getStudyRankings, getStudyStats } = require('../database/db'); // SQL은 모두 db.js에서 실행합니다.
const { getSession } = require('./signin'); // 기존 세션 인증 규칙을 재사용합니다.

// 홈에서 누구나 볼 수 있는 오늘/이번 달 공부 시간 순위표를 반환합니다.
router.get('/rankings', async (req, res, next) => {
    try {
        res.set('Cache-Control', 'no-store');
        res.send(await getStudyRankings());
    } catch (error) {
        next(error);
    }
});

// YYYY-MM-DD 문자열이 실제 존재하는 날짜인지 확인해 2월 30일 등의 자동 보정을 막습니다.
function isValidDate(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    // 문자열을 UTC로 파싱한 뒤 다시 비교하여 잘못된 날짜를 거부합니다.
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// 요청의 사용자 ID를 받지 않고 인증된 세션 소유자의 통계만 조회합니다.
router.get('/', async (req, res, next) => {
    // 로그인하지 않은 요청은 DB 조회 전에 차단합니다.
    const session = getSession(req);
    if (!session) return res.status(401).send({ message: '로그인이 필요합니다.' });
    // 선택값을 생략하면 기존 순위 집계와 같은 UTC 오늘/이번 달을 기본으로 사용합니다.
    const today = new Date().toISOString().slice(0, 10);
    const { date = today, month = today.slice(0, 7) } = req.query;
    if (!isValidDate(date) || typeof month !== 'string' || !/^[1-9]\d{3}-\d{2}$/.test(month)
        || !isValidDate(`${month}-01`)) {
        return res.status(400).send({ message: '올바른 날짜(YYYY-MM-DD)와 월(YYYY-MM)을 선택해주세요.' });
    }
    try {
        // 조회 결과가 없으면 삭제된 계정의 세션으로 개인 통계를 노출하지 않습니다.
        const stats = await getStudyStats(session.userId, date, month);
        if (!stats) return res.status(404).send({ message: '사용자를 찾을 수 없습니다.' });
        res.set('Cache-Control', 'no-store');
        res.send(stats);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
