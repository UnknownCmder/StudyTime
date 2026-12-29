const express = require('express');
const router = express.Router();
const {
    getStudyRecords,
    getUserSubjects,
    createUserSubject,
    updateUserSubject,
    deleteUserSubject,
    createActiveStudyRecord,
    getActiveStudyRecord,
    setStudyRecordPaused,
    stopActiveStudyRecord,
    addStudyRecordRestTime,
    finishActiveStudyRecord,
    deleteStudyRecord,
    shortenStudyRecordEndTime,
    deleteActiveStudyRecord,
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

function isUtcDateTime(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
    const date = new Date(value);
    return !Number.isNaN(date.getTime()) && date.toISOString() === value;
}

router.get('/subjects', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    try {
        res.send(await getUserSubjects(session.userId));
    } catch (error) {
        next(error);
    }
});

router.post('/subjects', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    const { subject_name, subject_color } = req.body;
    if (typeof subject_name !== 'string' || !subject_name.trim() || subject_name.trim().length > 20
        || typeof subject_color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(subject_color)) {
        res.status(400).send({ message: '과목명(1~20자)과 6자리 색상 코드를 입력해주세요.' });
        return;
    }

    try {
        res.status(201).send(await createUserSubject(session.userId, subject_name.trim(), subject_color));
    } catch (error) {
        // 사용자별 과목명 UNIQUE 제약 위반을 MySQL 에러 코드로 판별해 중복 응답으로 바꿉니다.
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).send({ message: '이미 등록된 과목 이름입니다.' });
            return;
        }
        next(error);
    }
});

router.put('/subjects/:subjectId', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    const subjectId = Number(req.params.subjectId);
    const { subject_name: subjectName, subject_color: subjectColor } = req.body;
    if (!Number.isSafeInteger(subjectId) || subjectId < 1
        || typeof subjectName !== 'string' || !subjectName.trim() || Array.from(subjectName.trim()).length > 20
        || typeof subjectColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(subjectColor)) {
        res.status(400).send({ message: '과목명(1~20자)과 6자리 색상 코드를 확인해주세요.' });
        return;
    }

    try {
        const subject = await updateUserSubject(session.userId, subjectId, subjectName.trim(), subjectColor);
        if (!subject) {
            res.status(404).send({ message: '수정할 과목을 찾을 수 없습니다.' });
            return;
        }
        res.send(subject);
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).send({ message: '이미 등록된 과목 이름입니다.' });
            return;
        }
        next(error);
    }
});

router.delete('/subjects/:subjectId', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    const subjectId = Number(req.params.subjectId);
    if (!Number.isSafeInteger(subjectId) || subjectId < 1) {
        res.status(400).send({ message: '올바른 과목을 선택해주세요.' });
        return;
    }

    try {
        const result = await deleteUserSubject(session.userId, subjectId);
        if (!result.affectedRows) {
            res.status(404).send({ message: '삭제할 과목을 찾을 수 없습니다.' });
            return;
        }
        res.send({ deleted: true, id: subjectId });
    } catch (error) {
        console.error('과목 삭제 실패:', error.code || error.name, error.message);
        next(error);
    }
});

router.post('/active', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    try {
        res.status(201).send(await createActiveStudyRecord(session.userId));
    } catch (error) {
        next(error);
    }
});

router.get('/active', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    try {
        res.send(await getActiveStudyRecord(session.userId));
    } catch (error) {
        next(error);
    }
});

router.post('/:recordId/pause', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const recordId = Number(req.params.recordId);
    if (!Number.isInteger(recordId) || recordId < 1) {
        res.status(400).send({ message: '올바른 기록을 선택해주세요.' });
        return;
    }
    try {
        const paused = await setStudyRecordPaused(session.userId, recordId);
        if (!paused) {
            res.status(409).send({ message: '기록을 일시정지할 수 없습니다.' });
            return;
        }
        res.send({ paused: true });
    } catch (error) {
        next(error);
    }
});

// 저장 팝업을 여는 중지 동작은 종료 시각을 즉시 고정해 이후 대기 시간을 휴식에 포함하지 않습니다.
router.post('/:recordId/stop', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const recordId = Number(req.params.recordId);
    if (!Number.isInteger(recordId) || recordId < 1) {
        res.status(400).send({ message: '올바른 기록을 선택해주세요.' });
        return;
    }
    try {
        const stopped = await stopActiveStudyRecord(session.userId, recordId);
        if (!stopped) {
            res.status(409).send({ message: '기록을 중지할 수 없습니다.' });
            return;
        }
        res.send({ stopped: true });
    } catch (error) {
        next(error);
    }
});

router.post('/:recordId/resume', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const recordId = Number(req.params.recordId);
    if (!Number.isInteger(recordId) || recordId < 1) {
        res.status(400).send({ message: '올바른 기록을 선택해주세요.' });
        return;
    }
    try {
        const resumed = await addStudyRecordRestTime(session.userId, recordId);
        if (!resumed) {
            res.status(409).send({ message: '기록을 재개할 수 없습니다.' });
            return;
        }
        res.send({ resumed: true });
    } catch (error) {
        next(error);
    }
});

router.post('/:recordId/finish', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const recordId = Number(req.params.recordId);
    const { subject_id, detail = null } = req.body;
    if (!Number.isInteger(recordId) || recordId < 1
        || !Number.isInteger(subject_id) || subject_id < 1
        || (detail !== null && (typeof detail !== 'string' || detail.length > 255))) {
        res.status(400).send({ message: '과목과 기록 내용을 확인해주세요.' });
        return;
    }
    try {
        const finished = await finishActiveStudyRecord(
            session.userId, recordId, subject_id, detail,
        );
        if (!finished) {
            res.status(409).send({ message: '기록을 종료할 수 없습니다.' });
            return;
        }
        res.send({ finished: true });
    } catch (error) {
        next(error);
    }
});

router.patch('/:recordId/end-time', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const recordId = Number(req.params.recordId);
    const { end_time: endTime } = req.body;
    if (!Number.isInteger(recordId) || recordId < 1 || !isUtcDateTime(endTime)) {
        res.status(400).send({ message: '변경할 종료 시각을 확인해주세요.' });
        return;
    }
    try {
        const result = await shortenStudyRecordEndTime(session.userId, recordId, endTime);
        if (!result.found) return res.status(404).send({ message: '수정할 공부 기록을 찾을 수 없습니다.' });
        if (result.invalidRange) return res.status(400).send({ message: '종료 시각은 시작 시각보다 뒤이고 기존 종료 시각보다 빨라야 합니다.' });
        if (result.overlaps) return res.status(409).send({ message: '변경한 시간대가 다른 공부 기록과 겹칩니다.' });
        res.send({ updated: true });
    } catch (error) {
        next(error);
    }
});

router.delete('/:recordId/active', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    const recordId = Number(req.params.recordId);
    if (!Number.isInteger(recordId) || recordId < 1) {
        res.status(400).send({ message: '올바른 기록을 선택해주세요.' });
        return;
    }

    try {
        const deleted = await deleteActiveStudyRecord(session.userId, recordId);
        if (!deleted) {
            res.status(404).send({ message: '삭제할 활성 기록을 찾을 수 없습니다.' });
            return;
        }
        res.send({ deleted: true });
    } catch (error) {
        next(error);
    }
});

router.delete('/:recordId', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;

    const recordId = Number(req.params.recordId);
    if (!Number.isInteger(recordId) || recordId < 1) {
        res.status(400).send({ message: '올바른 기록을 선택해주세요.' });
        return;
    }

    try {
        const deleted = await deleteStudyRecord(session.userId, recordId);
        if (!deleted) {
            res.status(404).send({ message: '기록을 찾을 수 없습니다.' });
            return;
        }
        res.send({ deleted: true });
    } catch (error) {
        next(error);
    }
});

router.get('/', async (req, res, next) => {
    const session = requireSession(req, res);
    if (!session) return;
    const { from, to } = req.query;
    if (!isUtcDateTime(from) || !isUtcDateTime(to) || from > to) {
        res.status(400).send({ message: '조회 시작일과 종료일은 ISO UTC 시각 형식으로 입력해주세요.' });
        return;
    }
    try {
        res.send(await getStudyRecords(session.userId, from, to));
    } catch (error) {
        next(error);
    }
});

module.exports = router;

