const { pool, query, execute } = require('./connectDB');
const fs = require('fs/promises');
const path = require('path');

// Account, profile, and verification queries stay in this module so route files
// only validate requests and format HTTP responses.
function findAccountById(userTextId) {
    return query('SELECT id, user_text_id, hashed_pw FROM users WHERE user_text_id = ?', [userTextId]);
}

function updateLastSignin(userId) {
    return execute('UPDATE users SET last_signin = UTC_DATE() WHERE id = ?', [userId]);
}

function findExistingAccount(userTextId, email) {
    return query('SELECT id FROM users WHERE user_text_id = ? OR email = ? LIMIT 1', [userTextId, email]);
}

function createUser(userTextId, hashedPassword, email) {
    return execute(
        'INSERT INTO users (user_text_id, hashed_pw, email, nickname) VALUES (?, ?, ?, ?)',
        [userTextId, hashedPassword, email, userTextId],
    );
}

function getUserSettings(userId) {
    return query('SELECT user_text_id, email, nickname, dark_mode, theme_color FROM users WHERE id = ?', [userId]);
}

async function updateUserSettings(userId, settings) {
    const allowedColumns = ['user_text_id', 'nickname', 'dark_mode', 'theme_color'];
    const columns = Object.keys(settings).filter((column) => allowedColumns.includes(column));
    if (!columns.length) return { user: (await getUserSettings(userId))[0] };
    if (columns.includes('user_text_id')) {
        const existingIds = await query(
            'SELECT id FROM users WHERE user_text_id = ? AND id <> ? LIMIT 1',
            [settings.user_text_id, userId],
        );
        if (existingIds.length) return { conflict: 'user_text_id' };
    }
    const assignments = columns.map((column) => `\`${column}\` = ?`).join(', ');
    await execute(`UPDATE users SET ${assignments} WHERE id = ?`, [...columns.map((column) => settings[column]), userId]);
    return { user: (await getUserSettings(userId))[0] };
}

async function changeUserEmail(userId, email) {
    const existing = await query('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1', [email, userId]);
    if (existing.length) return false;
    await execute('UPDATE users SET email = ? WHERE id = ?', [email, userId]);
    return true;
}

function emailIsRegistered(email) {
    return query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
}

function getEmailVerification(email) {
    return query('SELECT hashed_code, expired_at FROM email_verification WHERE email = ?', [email]);
}

function getEmailVerificationExpiry(email) {
    return query('SELECT expired_at FROM email_verification WHERE email = ? LIMIT 1', [email]);
}

function saveEmailVerification(email, hashedCode, expiresAt) {
    return execute(`INSERT INTO email_verification (email, hashed_code, expired_at)
        VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE hashed_code = VALUES(hashed_code), expired_at = VALUES(expired_at)`,
    [email, hashedCode, expiresAt]);
}

function deleteEmailVerification(email) {
    return execute('DELETE FROM email_verification WHERE email = ?', [email]);
}

function deleteExpiredEmailVerifications(now) {
    return execute('DELETE FROM email_verification WHERE expired_at <= ?', [now]);
}

async function checkDatabaseConnection() {
    await query('SELECT 1');
}

function getWeeklyStudyPlans(userId) {
    return query(`SELECT p.id, p.day_of_week, p.subject_id, s.subject_name, s.subject_color,
            TIME_FORMAT(p.start_time, '%H:%i') AS start_time,
            TIME_FORMAT(p.end_time, '%H:%i') AS end_time
        FROM weekly_study_plan p INNER JOIN user_subjects s ON s.id = p.subject_id
        WHERE p.user_num_id = ? AND s.user_num_id = ?
        ORDER BY p.day_of_week, p.start_time`, [userId, userId]);
}

async function createWeeklyStudyPlan(userId, subjectId, day, startTime, endTime) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [users] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (!users.length) { await connection.rollback(); return { error: 'user_missing' }; }
        const [overlaps] = await connection.execute(`SELECT id FROM weekly_study_plan
            WHERE user_num_id = ? AND day_of_week = ? AND start_time < ? AND end_time > ? LIMIT 1`,
        [userId, day, endTime, startTime]);
        if (overlaps.length) { await connection.rollback(); return { error: 'overlap' }; }
        const [subjects] = await connection.execute(
            'SELECT id FROM user_subjects WHERE id = ? AND user_num_id = ?', [subjectId, userId],
        );
        if (!subjects.length) { await connection.rollback(); return { error: 'subject_missing' }; }
        const [result] = await connection.execute(`INSERT INTO weekly_study_plan
            (user_num_id, subject_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)`,
        [userId, subjectId, day, startTime, endTime]);
        await connection.commit();
        return { id: result.insertId };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally { connection.release(); }
}

async function updateWeeklyStudyPlan(userId, id, subjectId, day, startTime, endTime) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [users] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (!users.length) { await connection.rollback(); return { error: 'user_missing' }; }
        const [plans] = await connection.execute(
            'SELECT id FROM weekly_study_plan WHERE id = ? AND user_num_id = ?', [id, userId],
        );
        if (!plans.length) { await connection.rollback(); return { error: 'plan_missing' }; }
        const [overlaps] = await connection.execute(`SELECT id FROM weekly_study_plan
            WHERE user_num_id = ? AND day_of_week = ? AND id <> ? AND start_time < ? AND end_time > ? LIMIT 1`,
        [userId, day, id, endTime, startTime]);
        if (overlaps.length) { await connection.rollback(); return { error: 'overlap' }; }
        const [subjects] = await connection.execute(
            'SELECT id FROM user_subjects WHERE id = ? AND user_num_id = ?', [subjectId, userId],
        );
        if (!subjects.length) { await connection.rollback(); return { error: 'subject_missing' }; }
        await connection.execute(`UPDATE weekly_study_plan
            SET subject_id = ?, day_of_week = ?, start_time = ?, end_time = ?
            WHERE id = ? AND user_num_id = ?`, [subjectId, day, startTime, endTime, id, userId]);
        await connection.commit();
        return { updated: true };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally { connection.release(); }
}

function deleteWeeklyStudyPlan(userId, id) {
    return execute('DELETE FROM weekly_study_plan WHERE id = ? AND user_num_id = ?', [id, userId]);
}

function getDailyStudyPlans(userId, date) {
    return query(`SELECT p.id, p.subject_id, s.subject_name, s.subject_color, p.detail, p.isDone
        FROM daily_study_plan p INNER JOIN user_subjects s ON s.id = p.subject_id
        WHERE p.user_num_id = ? AND s.user_num_id = ? AND p.plan_date = ? ORDER BY p.id`,
    [userId, userId, date]);
}

function createDailyStudyPlan(userId, subjectId, date, detail) {
    return execute(`INSERT INTO daily_study_plan (user_num_id, subject_id, plan_date, detail)
        VALUES (?, ?, ?, ?)`, [userId, subjectId, date, detail]);
}

async function updateDailyStudyPlan(userId, id, subjectId, detail) {
    const [subjects] = await query('SELECT id FROM user_subjects WHERE id = ? AND user_num_id = ?', [subjectId, userId]);
    if (!subjects.length) return { error: 'subject_missing' };
    const result = await execute(
        'UPDATE daily_study_plan SET subject_id = ?, detail = ? WHERE id = ? AND user_num_id = ?',
        [subjectId, detail, id, userId],
    );
    return { updated: result.affectedRows > 0 };
}

function setDailyStudyPlanDone(userId, id, isDone) {
    return execute('UPDATE daily_study_plan SET isDone = ? WHERE id = ? AND user_num_id = ?', [isDone, id, userId]);
}

function deleteDailyStudyPlan(userId, id) {
    return execute('DELETE FROM daily_study_plan WHERE id = ? AND user_num_id = ?', [id, userId]);
}

async function deleteUserSubject(userId, subjectId) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [subjects] = await connection.execute(
            'SELECT id FROM user_subjects WHERE id = ? AND user_num_id = ? FOR UPDATE',
            [subjectId, userId],
        );
        if (!subjects.length) {
            await connection.rollback();
            return { affectedRows: 0 };
        }

        // Remove dependent rows explicitly so deletion works with existing databases
        // whose foreign keys were created without ON DELETE CASCADE.
        await connection.execute(
            'DELETE FROM daily_study_plan WHERE subject_id = ? AND user_num_id = ?',
            [subjectId, userId],
        );
        await connection.execute(
            'DELETE FROM weekly_study_plan WHERE subject_id = ? AND user_num_id = ?',
            [subjectId, userId],
        );
        await connection.execute(
            'DELETE FROM study_record WHERE subject_id = ? AND user_num_id = ?',
            [subjectId, userId],
        );
        const [result] = await connection.execute(
            'DELETE FROM user_subjects WHERE id = ? AND user_num_id = ?',
            [subjectId, userId],
        );
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// rank_time의 현재 UTC 일/월 누계를 읽습니다. 초기화 작업 직전에도 오래된 누계가 순위에 섞이지 않게 합니다.
// 기존 저장 함수가 사용자별 첫 번째 행을 갱신하므로 조회도 같은 행을 사용합니다.
async function getStudyRankings() {
    // 사용자 ID는 본인 표시용이며, 비밀번호와 이메일 등 계정 정보는 조회하지 않습니다.
    const rows = await query(`SELECT users.id AS user_id, users.user_text_id,
            IF(rank_time.recorded_date = UTC_DATE(), GREATEST(0, rank_time.daily_time), 0) AS daily_seconds,
            IF(DATE_FORMAT(rank_time.recorded_date, '%Y-%m') = DATE_FORMAT(UTC_DATE(), '%Y-%m'),
                GREATEST(0, rank_time.monthly_time), 0) AS monthly_seconds,
            DATE_FORMAT(UTC_DATE(), '%Y-%m-%d') AS ranking_date
        FROM rank_time
        INNER JOIN users ON users.id = rank_time.user_num_id
        WHERE rank_time.id = (SELECT MIN(first_rank.id) FROM rank_time AS first_rank
            WHERE first_rank.user_num_id = rank_time.user_num_id)`);

    // 지정한 누계가 0보다 큰 사용자만 내림차순으로 정렬하고 동점에는 같은 순위를 부여합니다.
    function rankBy(field) {
        // 응답 순서를 안정적으로 유지하기 위해 동점자는 내부 사용자 ID 순으로 나열합니다.
        const sorted = rows.filter(row => Number(row[field]) > 0)
            .sort((left, right) => Number(right[field]) - Number(left[field]) || left.user_id - right.user_id);
        // 직전 사용자의 시간과 순위를 기억해 1, 1, 3 방식의 공동 순위를 계산합니다.
        let previousSeconds = null;
        let rank = 0;
        return sorted.map((row, index) => {
            // MySQL 숫자 반환 형식에 관계없이 프론트엔드에는 초 단위 숫자를 전달합니다.
            const seconds = Number(row[field]);
            if (seconds !== previousSeconds) rank = index + 1;
            previousSeconds = seconds;
            return { rank, user_id: row.user_id, user_text_id: row.user_text_id, seconds };
        });
    }

    return {
        date: rows[0]?.ranking_date || utcDateKey(),
        daily: rankBy('daily_seconds'),
        monthly: rankBy('monthly_seconds'),
    };
}

// 선택한 UTC 날짜/월의 과목별 순공부 시간과 users에 저장된 전체 누적 시간을 반환합니다.
// 과목 누계에는 기준 날짜가 없으므로 과거 기간 조회에는 완료된 study_record를 사용합니다.
async function getStudyStats(userId, date, month) {
    // 종료 경계는 다음 날/다음 달 0시이며, 기존 누계와 동일하게 기록 시작일에 공부 시간을 귀속합니다.
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const monthStart = new Date(`${month}-01T00:00:00.000Z`);
    const monthEnd = new Date(monthStart);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
    // 날짜와 월을 서로 다르게 골라도 각각 필요한 기록이 조회되도록 전체 검색 경계를 계산합니다.
    const rangeStart = dayStart < monthStart ? dayStart : monthStart;
    const rangeEnd = dayEnd > monthEnd ? dayEnd : monthEnd;

    // 전체 누계의 원본은 users이며, 기록 합계로 이를 대체하지 않습니다.
    const users = await query('SELECT COALESCE(total_study_time, 0) AS total_seconds FROM users WHERE id = ?', [userId]);
    if (!users.length) return null;
    // 완료되고 과목이 저장된 본인 기록만 합산하며, 휴식이 경과 시간보다 크더라도 음수가 되지 않습니다.
    const subjects = await query(`SELECT subjects.id AS subject_id, subjects.subject_name, subjects.subject_color,
            SUM(CASE WHEN records.start_time >= ? AND records.start_time < ? THEN
                GREATEST(0, TIMESTAMPDIFF(SECOND, records.start_time, records.end_time) - records.rest_time)
                ELSE 0 END) AS daily_seconds,
            SUM(CASE WHEN records.start_time >= ? AND records.start_time < ? THEN
                GREATEST(0, TIMESTAMPDIFF(SECOND, records.start_time, records.end_time) - records.rest_time)
                ELSE 0 END) AS monthly_seconds
        FROM study_record AS records
        INNER JOIN user_subjects AS subjects ON subjects.id = records.subject_id
            AND subjects.user_num_id = records.user_num_id
        WHERE records.user_num_id = ? AND records.end_time IS NOT NULL
            AND records.end_time > records.start_time AND records.start_time >= ? AND records.start_time < ?
        GROUP BY subjects.id, subjects.subject_name, subjects.subject_color`,
    [dayStart, dayEnd, monthStart, monthEnd, userId, rangeStart, rangeEnd].map(
        value => value instanceof Date ? toDatabaseDateTime(value) : value,
    ));

    // 각 기간의 양수 과목만 내려보내 원그래프 분모와 화면 합계가 동일하도록 만듭니다.
    function summarize(field) {
        // 공부 시간이 많은 과목부터 표시하고, 초 단위 합계를 계산합니다.
        const items = subjects.map(subject => ({
            subject_id: subject.subject_id,
            subject_name: subject.subject_name,
            subject_color: subject.subject_color,
            seconds: Number(subject[field]),
        })).filter(subject => subject.seconds > 0).sort((left, right) => right.seconds - left.seconds);
        return { seconds: items.reduce((total, subject) => total + subject.seconds, 0), subjects: items };
    }
    return { total_seconds: Number(users[0].total_seconds), date, month,
        daily: summarize('daily_seconds'), monthly: summarize('monthly_seconds') };
}

// 조회 구간과 겹치는 완료 기록 및 과목 정보를 한 쿼리에서 가져옵니다.
// end_time이 NULL인 기록은 아직 진행 중이므로 결과에서 제외합니다.
async function getStudyRecords(userId, from, to) {
    return query(`SELECT study_record.id, study_record.detail, study_record.start_time,
            study_record.end_time, study_record.rest_time,
            user_subjects.subject_name, user_subjects.subject_color
        FROM study_record
        INNER JOIN user_subjects ON user_subjects.id = study_record.subject_id
        WHERE study_record.user_num_id = ? AND study_record.end_time IS NOT NULL
            AND study_record.end_time > study_record.start_time
            AND study_record.start_time <= ? AND study_record.end_time >= ?`,
    [userId, toDatabaseDateTime(to), toDatabaseDateTime(from)]);
}

// 로그인 사용자의 과목 목록을 반환합니다. userId 조건으로 다른 사용자의 과목 접근을 막습니다.
function getUserSubjects(userId) {
    return query(`SELECT id, subject_name, subject_color,
            daily_study_time, monthly_study_time, yearly_study_time, total_study_time
        FROM user_subjects WHERE user_num_id = ?`, [userId]);
}

// 사용자별 과목을 등록하고, MySQL이 생성한 AUTO_INCREMENT 키를 API 응답용 id로 돌려줍니다.
async function createUserSubject(userId, subjectName, subjectColor) {
    const result = await execute(
        'INSERT INTO user_subjects (user_num_id, subject_name, subject_color) VALUES (?, ?, ?)',
        [userId, subjectName, subjectColor],
    );
    return { id: result.insertId, subject_name: subjectName, subject_color: subjectColor };
}

async function updateUserSubject(userId, subjectId, subjectName, subjectColor) {
    await execute(
        'UPDATE user_subjects SET subject_name = ?, subject_color = ? WHERE id = ? AND user_num_id = ?',
        [subjectName, subjectColor, subjectId, userId],
    );
    const [subject] = await query(
        'SELECT id, subject_name, subject_color FROM user_subjects WHERE id = ? AND user_num_id = ?',
        [subjectId, userId],
    );
    return subject || null;
}

// 타이머 시작 시 미완료 기록을 만듭니다.
// MySQL DATETIME에 0을 저장할 수 없어 완료/일시정지 여부는 NULL로 표현합니다.
async function createActiveStudyRecord(userId) {
    // 브라우저 시계 대신 서버 시각을 기록의 기준 시각으로 사용합니다.
    const startDateTime = new Date();
    const result = await execute(`INSERT INTO study_record
        (user_num_id, subject_id, detail, start_time, end_time, rest_time, pause_start_time)
        VALUES (?, NULL, NULL, ?, NULL, 0, NULL)`, [userId, toDatabaseDateTime(startDateTime)]);
    return { id: result.insertId };
}

// 진행 중 기록이나 중지를 눌러 종료 시각은 고정됐지만 과목/설명을 아직 저장하지 않은 기록을 조회합니다.
async function getActiveStudyRecord(userId) {
    const rows = await query(`SELECT id, start_time, rest_time, pause_start_time, end_time, subject_id
        FROM study_record WHERE user_num_id = ?
            AND (end_time IS NULL OR (end_time IS NOT NULL AND subject_id IS NULL))
        ORDER BY id DESC LIMIT 1`, [userId]);
    return rows[0] || null;
}

// MySQL DATETIME 결과(Date)와 UTC 문자열을 계산에 쓸 JS Date로 통일합니다.
// 문자열이 DATETIME 형식이면 UTC 표식을 붙여 실행 환경의 로컬 시간대 해석을 피합니다.
function databaseDateTimeToDate(value) {
    if (value instanceof Date) return value;
    return new Date(`${toDatabaseDateTime(value).replace(' ', 'T')}Z`);
}

// 사용 중인 MySQL 컬럼이 DATETIME(0)이므로 프론트의 ISO UTC 값에서 밀리초를 제거합니다.
// 이를 거치지 않으면 INSERT에서 DB가 값을 반올림/절삭하는 동작과 애플리케이션 비교 결과가 달라질 수 있습니다.
function toDatabaseDateTime(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError('Invalid date/time value');
    return date.toISOString().slice(0, 19).replace('T', ' ');
}

// 완료 기록의 시작 시각이 속한 UTC 일/월/년을 집계 범위로 만듭니다.
// 현재 스키마에는 집계 기간을 나타내는 별도 날짜 컬럼이 없으므로 기록의 start_time을 기준으로 분류합니다.
function getUtcStudyPeriods(value) {
    const date = databaseDateTimeToDate(value);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    return {
        dayStart: new Date(Date.UTC(year, month, day)),
        dayEnd: new Date(Date.UTC(year, month, day + 1)),
        monthStart: new Date(Date.UTC(year, month, 1)),
        monthEnd: new Date(Date.UTC(year, month + 1, 1)),
        yearStart: new Date(Date.UTC(year, 0, 1)),
        yearEnd: new Date(Date.UTC(year + 1, 0, 1)),
    };
}

function utcDateKey(value = new Date()) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function utcMonthKey(value = new Date()) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

// DB의 UTC 날짜/월이 바뀐 랭킹 행을 초기화합니다. 서버 시작 시와 주기 작업에서 호출합니다.
async function resetExpiredRankTimes() {
    return execute(`UPDATE rank_time SET
            daily_time = IF(recorded_date IS NULL OR recorded_date < UTC_DATE(), 0, daily_time),
            monthly_time = IF(recorded_date IS NULL
                OR DATE_FORMAT(recorded_date, '%Y-%m') <> DATE_FORMAT(UTC_DATE(), '%Y-%m'), 0, monthly_time),
            recorded_date = UTC_DATE()
        WHERE recorded_date IS NULL OR recorded_date < UTC_DATE()`);
}

// 완료·삭제·수정된 기록 1건의 공부 초만 과목 및 사용자 누계에 반영합니다.
async function applyStudyTimeDelta(connection, userId, subjectId, startTime, period, deltaSeconds) {
    if (!deltaSeconds) return;
    const start = databaseDateTimeToDate(startTime);
    const dailyDelta = utcDateKey(start) === utcDateKey() ? deltaSeconds : 0;
    const monthlyDelta = utcMonthKey(start) === utcMonthKey() ? deltaSeconds : 0;
    const yearlyDelta = start >= period.yearStart && start < period.yearEnd ? deltaSeconds : 0;

    await connection.execute(`UPDATE user_subjects SET
            daily_study_time = GREATEST(0, daily_study_time + ?),
            monthly_study_time = GREATEST(0, monthly_study_time + ?),
            yearly_study_time = GREATEST(0, yearly_study_time + ?),
            total_study_time = GREATEST(0, total_study_time + ?)
        WHERE id = ? AND user_num_id = ?`,
    [dailyDelta, monthlyDelta, yearlyDelta, deltaSeconds, subjectId, userId]);

    await connection.execute(`UPDATE users SET
            total_study_time = GREATEST(0, COALESCE(total_study_time, 0) + ?)
        WHERE id = ?`, [deltaSeconds, userId]);

    // 일일·월간 랭킹 누계를 rank_time 행에 반영합니다.
    const today = utcDateKey();
    const [rankRows] = await connection.execute(`SELECT id, recorded_date FROM rank_time
        WHERE user_num_id = ? ORDER BY id LIMIT 1 FOR UPDATE`, [userId]);
    if (rankRows.length) {
        const rankRow = rankRows[0];
        await connection.execute(`UPDATE rank_time SET
                daily_time = GREATEST(0, IF(recorded_date IS NULL OR recorded_date < ?, 0, daily_time) + ?),
                monthly_time = GREATEST(0, IF(recorded_date IS NULL
                    OR DATE_FORMAT(recorded_date, '%Y-%m') <> DATE_FORMAT(?, '%Y-%m'), 0, monthly_time) + ?),
                recorded_date = ?
            WHERE id = ? AND user_num_id = ?`,
        [today, dailyDelta, today, monthlyDelta, today, rankRow.id, userId]);
    } else if (deltaSeconds > 0) {
        await connection.execute(`INSERT INTO rank_time
                (user_num_id, daily_time, monthly_time, recorded_date)
            VALUES (?, ?, ?, ?)`, [userId, dailyDelta, monthlyDelta, today]);
    }
}

// 활성 기록만 일시정지하고 아직 pause_start_time이 비어 있을 때에만 변경합니다.
// 조건부 UPDATE는 동시에 들어온 중복 요청이 상태를 덮어쓰지 않게 합니다.
async function setStudyRecordPaused(userId, recordId) {
    // 버튼 클릭 시각을 클라이언트가 조작하지 못하게 서버에서 정지 시각을 생성합니다.
    const pauseStartTime = new Date();
    const result = await execute(`UPDATE study_record SET pause_start_time = ?
        WHERE id = ? AND user_num_id = ? AND end_time IS NULL AND pause_start_time IS NULL`,
    [toDatabaseDateTime(pauseStartTime), recordId, userId]);
    return result.affectedRows > 0;
}

// 중지 버튼을 누른 시각에 기록의 end_time을 확정합니다.
// 이미 일시정지 중이었다면 중지 버튼 전까지의 휴식만 rest_time에 더하고, 팝업 대기 시간은 기록에 넣지 않습니다.
async function stopActiveStudyRecord(userId, recordId) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [users] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (!users.length) {
            await connection.rollback();
            return false;
        }

        const [records] = await connection.execute(`SELECT start_time, pause_start_time, end_time FROM study_record
            WHERE id = ? AND user_num_id = ?
                AND (end_time IS NULL OR (end_time IS NOT NULL AND subject_id IS NULL)) FOR UPDATE`,
        [recordId, userId]);
        const record = records[0];
        if (!record) {
            await connection.rollback();
            return false;
        }
        // 응답이 유실되어 클라이언트가 재시도해도 이미 고정한 종료 시각을 바꾸지 않습니다.
        if (record.end_time) {
            await connection.commit();
            return true;
        }

        const stoppedAt = new Date();
        if (stoppedAt <= databaseDateTimeToDate(record.start_time)) {
            await connection.rollback();
            return false;
        }
        const [overlaps] = await connection.execute(`SELECT id FROM study_record
            WHERE user_num_id = ? AND id != ? AND end_time IS NOT NULL
                AND start_time < ? AND end_time > ? LIMIT 1`,
        [userId, recordId, toDatabaseDateTime(stoppedAt), record.start_time]);
        if (overlaps.length) {
            await connection.rollback();
            return false;
        }

        const additionalRest = record.pause_start_time
            ? Math.max(0, Math.floor((stoppedAt - databaseDateTimeToDate(record.pause_start_time)) / 1000))
            : 0;
        const [result] = await connection.execute(`UPDATE study_record
            SET end_time = ?, rest_time = rest_time + ?, pause_start_time = NULL
            WHERE id = ? AND user_num_id = ? AND end_time IS NULL`,
        [toDatabaseDateTime(stoppedAt), additionalRest, recordId, userId]);
        if (result.affectedRows === 0) {
            await connection.rollback();
            return false;
        }

        await connection.commit();
        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// 일시정지 시작과 재개 시각의 차이를 초 단위 휴식으로 누적합니다.
// UPDATE에도 이전 pause_start_time을 조건으로 넣어 조회 후 상태가 바뀐 경우를 걸러냅니다.
async function addStudyRecordRestTime(userId, recordId) {
    const rows = await query(`SELECT pause_start_time FROM study_record
        WHERE id = ? AND user_num_id = ? AND end_time IS NULL`, [recordId, userId]);
    const record = rows[0];
    if (!record || !record.pause_start_time) return false;
    // 저장된 서버 정지 시각과 현재 서버 시각의 차이만 휴식으로 누적합니다.
    const resumeTime = new Date();
    const restSeconds = Math.max(0, Math.floor(
        (databaseDateTimeToDate(resumeTime) - databaseDateTimeToDate(record.pause_start_time)) / 1000,
    ));
    const result = await execute(`UPDATE study_record
        SET rest_time = rest_time + ?, pause_start_time = NULL
        WHERE id = ? AND user_num_id = ? AND end_time IS NULL AND pause_start_time = ?`,
    [restSeconds, recordId, userId, record.pause_start_time]);
    return result.affectedRows > 0;
}

// 진행 중 기록을 완료합니다. 시작/종료 시각이 유효하고, 같은 사용자의 완료 기록과 겹치지 않으며,
// 선택한 과목이 해당 사용자 소유일 때만 기록을 갱신합니다.
async function finishActiveStudyRecord(userId, recordId, subjectId, detail) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 같은 사용자의 동시 완료 요청을 직렬화해 누계 재계산이 서로 덮어쓰지 않게 합니다.
        const [users] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (!users.length) {
            await connection.rollback();
            return false;
        }

        const [records] = await connection.execute(`SELECT start_time, pause_start_time, end_time FROM study_record
            WHERE id = ? AND user_num_id = ?
                AND (end_time IS NULL OR (end_time IS NOT NULL AND subject_id IS NULL)) FOR UPDATE`,
        [recordId, userId]);
        const record = records[0];
        // 중지 버튼에서 이미 고정한 종료 시각이 있으면 보존하고, 없을 때만 서버 시각을 생성합니다.
        const endDateTime = record?.end_time || new Date();
        if (!record || databaseDateTimeToDate(endDateTime) <= databaseDateTimeToDate(record.start_time)) {
            await connection.rollback();
            return false;
        }

        // 구간을 [start, end)로 간주합니다. 경계에서 맞닿기만 하면 겹친 것으로 보지 않습니다.
        const [overlaps] = await connection.execute(`SELECT id FROM study_record
            WHERE user_num_id = ? AND id != ? AND end_time IS NOT NULL
                AND start_time < ? AND end_time > ? LIMIT 1`,
        [userId, recordId, toDatabaseDateTime(endDateTime), record.start_time]);
        if (overlaps.length) {
            await connection.rollback();
            return false;
        }

        const additionalRest = !record.end_time && record.pause_start_time
            ? Math.max(0, Math.floor((databaseDateTimeToDate(endDateTime)
                - databaseDateTimeToDate(record.pause_start_time)) / 1000))
            : 0;
        // 기간 누계와 기록을 하나의 트랜잭션으로 처리하므로 어느 한쪽만 저장되는 상태를 방지합니다.
        // 겹침은 바로 위에서 같은 트랜잭션 안에 확인했으므로 UPDATE의 자기참조 서브쿼리는 두지 않습니다.
        const [result] = await connection.execute(`UPDATE study_record
            SET subject_id = ?, detail = ?, end_time = ?, rest_time = rest_time + ?, pause_start_time = NULL
            WHERE id = ? AND user_num_id = ? AND subject_id IS NULL
                AND (end_time IS NULL OR end_time = ?)
                AND EXISTS (SELECT 1 FROM user_subjects WHERE id = ? AND user_num_id = ?)`,
        [subjectId, detail, toDatabaseDateTime(endDateTime), additionalRest, recordId, userId,
            toDatabaseDateTime(endDateTime), subjectId, userId]);
        if (result.affectedRows === 0) {
            await connection.rollback();
            return false;
        }

        const [completedRows] = await connection.execute(`SELECT
                GREATEST(0, TIMESTAMPDIFF(SECOND, start_time, end_time) - rest_time) AS studied_seconds
            FROM study_record WHERE id = ? AND user_num_id = ?`, [recordId, userId]);
        const studiedSeconds = Number(completedRows[0]?.studied_seconds || 0);
        // 완료된 기록 1건의 실제 공부 시간만 해당 과목과 사용자 누계에 더합니다.
        const period = getUtcStudyPeriods(record.start_time);
        await applyStudyTimeDelta(
            connection, userId, subjectId, record.start_time, period, studiedSeconds,
        );

        await connection.commit();
        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// 완료/진행 여부와 무관하게 로그인 사용자가 소유한 기록만 삭제합니다.
async function deleteStudyRecord(userId, recordId) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        // 같은 사용자의 기록 완료 처리와 삭제 처리를 직렬화해 누계가 일치하도록 합니다.
        await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        const [records] = await connection.execute(`SELECT subject_id, start_time, end_time,
                GREATEST(0, TIMESTAMPDIFF(SECOND, start_time, end_time) - rest_time) AS studied_seconds
            FROM study_record WHERE id = ? AND user_num_id = ? FOR UPDATE`, [recordId, userId]);
        const record = records[0];
        if (!record) {
            await connection.rollback();
            return false;
        }

        const [result] = await connection.execute(
            'DELETE FROM study_record WHERE id = ? AND user_num_id = ?', [recordId, userId],
        );
        if (result.affectedRows === 0) {
            await connection.rollback();
            return false;
        }

        // 진행 중 기록은 누계에 없으므로 완료 기록을 삭제할 때만 해당 기록의 시간을 뺍니다.
        if (record.end_time !== null && record.subject_id !== null) {
            await applyStudyTimeDelta(
                connection, userId, record.subject_id, record.start_time,
                getUtcStudyPeriods(record.start_time), -Number(record.studied_seconds || 0),
            );
        }
        await connection.commit();
        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// 완료된 기록의 종료 시각을 앞당기고 관련 공부 시간 누계를 다시 계산합니다.
async function shortenStudyRecordEndTime(userId, recordId, endTime) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
        const [records] = await connection.execute(`SELECT subject_id, start_time, end_time, rest_time,
                GREATEST(0, TIMESTAMPDIFF(SECOND, start_time, end_time) - rest_time) AS studied_seconds
            FROM study_record WHERE id = ? AND user_num_id = ? FOR UPDATE`, [recordId, userId]);
        const record = records[0];
        if (!record || !record.subject_id || !record.end_time) {
            await connection.rollback();
            return { found: false };
        }

        const nextEnd = new Date(endTime);
        const currentEnd = databaseDateTimeToDate(record.end_time);
        const start = databaseDateTimeToDate(record.start_time);
        if (nextEnd <= start || nextEnd >= currentEnd) {
            await connection.rollback();
            return { found: true, invalidRange: true };
        }

        const [overlaps] = await connection.execute(`SELECT id FROM study_record
            WHERE user_num_id = ? AND id <> ? AND end_time IS NOT NULL
                AND start_time < ? AND end_time > ? LIMIT 1`,
        [userId, recordId, toDatabaseDateTime(nextEnd), toDatabaseDateTime(start)]);
        if (overlaps.length) {
            await connection.rollback();
            return { found: true, overlaps: true };
        }

        await connection.execute('UPDATE study_record SET end_time = ? WHERE id = ? AND user_num_id = ?',
            [toDatabaseDateTime(nextEnd), recordId, userId]);
        const [updatedRows] = await connection.execute(`SELECT
                GREATEST(0, TIMESTAMPDIFF(SECOND, start_time, end_time) - rest_time) AS studied_seconds
            FROM study_record WHERE id = ? AND user_num_id = ?`, [recordId, userId]);
        const reducedSeconds = Math.max(0,
            Number(record.studied_seconds || 0) - Number(updatedRows[0]?.studied_seconds || 0));
        await applyStudyTimeDelta(
            connection, userId, record.subject_id, record.start_time,
            getUtcStudyPeriods(record.start_time), -reducedSeconds,
        );
        await connection.commit();
        return { found: true, updated: true };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// 활성 상태인 기록에 한해서만 삭제할 수 있게 합니다.
async function deleteActiveStudyRecord(userId, recordId) {
    // 진행 중 기록이나 과목/설명을 아직 저장하지 않은 중지 기록을 취소할 수 있습니다.
    const result = await execute(`DELETE FROM study_record
        WHERE id = ? AND user_num_id = ?
            AND (end_time IS NULL OR (end_time IS NOT NULL AND subject_id IS NULL))`,
    [recordId, userId]);
    return result.affectedRows > 0;
}

function getAddedColumns(sql) {
    const tableMatch = sql.match(/\bALTER\s+TABLE\s+`?([\w]+)`?/i);
    const columnMatches = [...sql.matchAll(/\bADD\s+COLUMN\s+`?([\w]+)`?/gi)];
    if (!tableMatch || columnMatches.length === 0) return null;
    const remainingSql = sql
        .replace(/--[^\r\n]*/g, '')
        .replace(/\bALTER\s+TABLE\s+`?[\w]+`?/i, '')
        .replace(/\bADD\s+COLUMN\s+`?[\w]+`?\s+[^,;]+/gi, '')
        .replace(/[\s,;]+/g, '');
    if (remainingSql.length > 0) return null;
    return { table: tableMatch[1], columns: columnMatches.map((match) => match[1]) };
}

async function migrationIsAlreadyApplied(connection, sql) {
    const addedColumns = getAddedColumns(sql);
    if (!addedColumns) return false;
    const [rows] = await connection.query(`SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [addedColumns.table]);
    const existingColumns = new Set(rows.map((row) => row.COLUMN_NAME));
    return addedColumns.columns.every((column) => existingColumns.has(column));
}

async function runMigrations() {
    const migrationsDirectory = path.join(__dirname, 'migrations');
    const connection = await pool.getConnection();
    let lockAcquired = false;
    try {
        const [lockRows] = await connection.query('SELECT GET_LOCK(?, 30) AS acquired', ['studytime_schema_migrations']);
        lockAcquired = lockRows[0].acquired === 1;
        if (!lockAcquired) throw new Error('Timed out waiting for the database migration lock');
        await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
            version varchar(255) NOT NULL PRIMARY KEY,
            applied_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        const files = (await fs.readdir(migrationsDirectory)).filter((file) => file.endsWith('.sql')).sort();
        for (const version of files) {
            const [appliedRows] = await connection.query(
                'SELECT version FROM schema_migrations WHERE version = ?', [version],
            );
            if (appliedRows.length) continue;
            const sql = await fs.readFile(path.join(migrationsDirectory, version), 'utf8');
            if (await migrationIsAlreadyApplied(connection, sql)) {
                console.log(`Migration already present; recording ${version}`);
            } else {
                console.log(`Applying migration ${version}`);
                await connection.query(sql);
            }
            await connection.query('INSERT INTO schema_migrations (version) VALUES (?)', [version]);
        }
    } finally {
        try {
            if (lockAcquired) await connection.query('SELECT RELEASE_LOCK(?)', ['studytime_schema_migrations']);
        } finally {
            connection.release();
        }
    }
}

// express-session 저장소는 콜백 인터페이스를 요구하므로 Promise 기반 MySQL 접근 결과를 연결합니다.
// select=true인 조회는 첫 행만 전달하며, 검색 결과가 없으면 express-session 규약에 맞춰 undefined를 전달합니다.
function callbackResult(promise, callback, select = false) {
    promise.then((result) => callback(null, select ? (result[0] || undefined) : result))
        .catch((error) => callback(error));
}

// 만료 시각이 현재보다 큰 세션만 조회해 이미 만료된 세션은 복원하지 않습니다.
function getSession(sid, callback) {
    callbackResult(query('SELECT sess FROM sessions WHERE sid = ? AND expired_at > ?', [sid, Date.now()]), callback, true);
}
// 같은 세션 ID가 있으면 새 직렬화 데이터와 만료 시각으로 덮어씁니다(MySQL UPSERT 문법).
function setSession(sid, serializedSession, expiresAt, callback) {
    callbackResult(execute(`INSERT INTO sessions (sid, sess, expired_at) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE sess = VALUES(sess), expired_at = VALUES(expired_at)`,
    [sid, serializedSession, expiresAt]), callback);
}
// 로그아웃 등으로 폐기된 세션 행을 제거합니다.
function deleteSession(sid, callback) {
    callbackResult(execute('DELETE FROM sessions WHERE sid = ?', [sid]), callback);
}
// 세션 본문은 유지하고 쿠키 만료 시각만 갱신합니다.
function touchSession(sid, expiresAt, callback) {
    callbackResult(execute('UPDATE sessions SET expired_at = ? WHERE sid = ?', [expiresAt, sid]), callback);
}
// 주기적인 정리 작업에서 만료 시각이 지난 세션을 일괄 삭제합니다.
function deleteExpiredSessions(callback) {
    callbackResult(execute('DELETE FROM sessions WHERE expired_at <= ?', [Date.now()]), callback);
}

// 라우트와 MySQLSessionStore가 사용할 DB 동작만 공개합니다.
module.exports = {
    getStudyRankings, getStudyStats,
    getStudyRecords, getUserSubjects, createUserSubject, updateUserSubject, createActiveStudyRecord,
    getActiveStudyRecord, setStudyRecordPaused, stopActiveStudyRecord, addStudyRecordRestTime,
    finishActiveStudyRecord, deleteStudyRecord, shortenStudyRecordEndTime, deleteActiveStudyRecord,
    findAccountById, updateLastSignin, findExistingAccount, createUser, getUserSettings,
    updateUserSettings, changeUserEmail, emailIsRegistered, getEmailVerification,
    getEmailVerificationExpiry, saveEmailVerification, deleteEmailVerification,
    deleteExpiredEmailVerifications, checkDatabaseConnection,
    getWeeklyStudyPlans, createWeeklyStudyPlan, updateWeeklyStudyPlan, deleteWeeklyStudyPlan,
    getDailyStudyPlans, createDailyStudyPlan, updateDailyStudyPlan, setDailyStudyPlanDone,
    deleteDailyStudyPlan, deleteUserSubject, runMigrations,
    resetExpiredRankTimes, getSession, setSession, deleteSession, touchSession, deleteExpiredSessions,
};
