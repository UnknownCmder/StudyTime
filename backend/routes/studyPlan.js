const express = require('express');
const router = express.Router();
const {
    getWeeklyStudyPlans, createWeeklyStudyPlan, updateWeeklyStudyPlan, deleteWeeklyStudyPlan,
    getDailyStudyPlans, createDailyStudyPlan, updateDailyStudyPlan, setDailyStudyPlanDone, deleteDailyStudyPlan,
} = require('../database/db');
const { getSession } = require('./signin');

function requireSession(req, res) {
    const session = getSession(req);
    if (!session) {
        res.status(401).send({ message: '로그인이 필요합니다.' });
        return null;
    }
    return session;
}

function validTime(value) {
    return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}

function validPlan(subjectId, startTime, endTime) {
    return Number.isInteger(subjectId) && subjectId > 0
        && validTime(startTime) && validTime(endTime) && startTime < endTime;
}

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// 주간 반복 계획은 요일(일요일=0)과 시작/종료 시각으로 저장합니다.
router.get('/weekly', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    try {
        const plans = await getWeeklyStudyPlans(session.userId);
        res.send(plans);
    } catch (error) { next(error); }
});

router.post('/weekly', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const { subject_id: subjectId, day_of_week: day, start_time: startTime, end_time: endTime } = req.body;
    if (!validPlan(subjectId, startTime, endTime) || !Number.isInteger(day) || day < 0 || day > 6) {
        res.status(400).send({ message: '요일, 과목, 시작·종료 시간을 확인해주세요.' });
        return;
    }
    try {
        const result = await createWeeklyStudyPlan(session.userId, subjectId, day, startTime, endTime);
        if (result.error === 'user_missing') return res.status(401).send({ message: '로그인 사용자를 확인할 수 없습니다.' });
        if (result.error === 'overlap') return res.status(409).send({ message: '선택한 요일에 해당 시간과 겹치는 계획이 이미 있습니다.' });
        if (result.error === 'subject_missing') return res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' });
        res.status(201).send({ id: result.id, subject_id: subjectId, day_of_week: day, start_time: startTime, end_time: endTime });
    } catch (error) {
        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' });
            return;
        }
        next(error);
    }
});

router.put('/weekly/:id', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const id = Number(req.params.id);
    const { subject_id: subjectId, day_of_week: day, start_time: startTime, end_time: endTime } = req.body;
    if (!Number.isInteger(id) || id < 1 || !validPlan(subjectId, startTime, endTime)
        || !Number.isInteger(day) || day < 0 || day > 6) {
        res.status(400).send({ message: '요일, 과목과 시작·종료 시간을 확인해주세요.' });
        return;
    }
    try {
        const result = await updateWeeklyStudyPlan(session.userId, id, subjectId, day, startTime, endTime);
        if (result.error === 'user_missing') return res.status(401).send({ message: '로그인 사용자를 확인할 수 없습니다.' });
        if (result.error === 'plan_missing') return res.status(404).send({ message: '계획을 찾을 수 없습니다.' });
        if (result.error === 'overlap') return res.status(409).send({ message: '선택한 요일에 해당 시간과 겹치는 계획이 이미 있습니다.' });
        if (result.error === 'subject_missing') return res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' });
        res.send({ updated: true });
    } catch (error) {
        next(error);
    }
});

router.delete('/weekly/:id', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).send({ message: '올바른 계획을 선택해주세요.' });
    try {
        const result = await deleteWeeklyStudyPlan(session.userId, id);
        if (!result.affectedRows) return res.status(404).send({ message: '계획을 찾을 수 없습니다.' });
        res.send({ deleted: true });
    } catch (error) { next(error); }
});

router.get('/daily', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const { date } = req.query;
    if (!validDate(date)) return res.status(400).send({ message: '날짜 형식을 확인해주세요.' });
    try {
        const plans = await getDailyStudyPlans(session.userId, date);
        res.send(plans);
    } catch (error) { next(error); }
});

router.post('/daily', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const { subject_id: subjectId, plan_date: date, detail = '' } = req.body;
    if (!Number.isInteger(subjectId) || subjectId < 1 || !validDate(date)
        || typeof detail !== 'string' || detail.length > 100) {
        res.status(400).send({ message: '날짜, 과목과 세부 내용(100자 이하)을 확인해주세요.' });
        return;
    }
    try {
        const result = await createDailyStudyPlan(session.userId, subjectId, date, detail.trim());
        res.status(201).send({ id: result.insertId, subject_id: subjectId, plan_date: date, detail: detail.trim(), isDone: false });
    } catch (error) {
        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' });
            return;
        }
        next(error);
    }
});

router.put('/daily/:id', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const id = Number(req.params.id);
    const { subject_id: subjectId, detail = '' } = req.body;
    if (!Number.isInteger(id) || id < 1 || !Number.isInteger(subjectId) || subjectId < 1
        || typeof detail !== 'string' || detail.length > 100) {
        res.status(400).send({ message: '과목과 세부 내용(100자 이하)을 확인해주세요.' });
        return;
    }
    try {
        const result = await updateDailyStudyPlan(session.userId, id, subjectId, detail.trim());
        if (result.error === 'subject_missing') return res.status(400).send({ message: '선택한 과목을 찾을 수 없습니다.' });
        if (!result.updated) return res.status(404).send({ message: '계획을 찾을 수 없습니다.' });
        res.send({ updated: true });
    } catch (error) { next(error); }
});

router.patch('/daily/:id', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const id = Number(req.params.id);
    const { isDone } = req.body;
    if (!Number.isInteger(id) || id < 1 || typeof isDone !== 'boolean') {
        return res.status(400).send({ message: '완료 상태를 확인해주세요.' });
    }
    try {
        const result = await setDailyStudyPlanDone(session.userId, id, isDone);
        if (!result.affectedRows) return res.status(404).send({ message: '계획을 찾을 수 없습니다.' });
        res.send({ updated: true, isDone });
    } catch (error) { next(error); }
});

router.delete('/daily/:id', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).send({ message: '올바른 계획을 선택해주세요.' });
    try {
        const result = await deleteDailyStudyPlan(session.userId, id);
        if (!result.affectedRows) return res.status(404).send({ message: '계획을 찾을 수 없습니다.' });
        res.send({ deleted: true });
    } catch (error) { next(error); }
});

module.exports = router;
