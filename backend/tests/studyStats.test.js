const assert = require('node:assert/strict'); // 응답값과 상태를 엄격하게 비교합니다.
const fs = require('node:fs'); // 실제 구현 소스를 읽습니다.
const path = require('node:path'); // 실행 위치와 무관한 파일 경로를 만듭니다.
const vm = require('node:vm'); // DB 연결 없이 실제 구현 코드를 실행합니다.
const { test } = require('node:test'); // 추가 설치가 필요 없는 기본 테스트 실행기입니다.

// 구현 파일의 외부 의존성만 대체하여 집계/인증 로직을 검증합니다.
function loadModule(relativePath, dependencies) {
    const filename = path.join(__dirname, '..', relativePath); // 검증 대상 파일입니다.
    const context = { module: { exports: {} }, require: name => dependencies[name], Date }; // 독립된 모듈 실행 환경입니다.
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
    return context.module.exports;
}

// VM의 객체를 일반 객체로 바꾸어 프로토타입 차이 없이 응답 내용을 비교합니다.
function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

// 기간별 정렬, 공동 순위(1, 1, 3), 0초 제외, 숫자 문자열 처리를 검증합니다.
test('rankings sort each period independently and share ties', async () => {
    const rows = [ // 일별 동점자와 월별 우승자가 서로 다른 조회 결과입니다.
        { user_id: 2, daily_seconds: '3600', monthly_seconds: '7200' },
        { user_id: 1, daily_seconds: '3600', monthly_seconds: '10800' },
        { user_id: 3, daily_seconds: 60, monthly_seconds: 20000 },
        { user_id: 4, daily_seconds: 0, monthly_seconds: 0 },
    ];
    const db = loadModule('database/db.js', { './connectDB': { query: async () => rows } }); // 고정된 누계를 제공하는 DB 대역입니다.
    const result = await db.getStudyRankings(); // 실제 순위 계산 결과입니다.
    assert.deepEqual(plain(result.daily.map(row => [row.user_id, row.rank, row.seconds])), [[1, 1, 3600], [2, 1, 3600], [3, 3, 60]]);
    assert.deepEqual(plain(result.monthly.map(row => row.user_id)), [3, 1, 2]);
});

// 전체 누계의 원본 유지와 윤일/연말 경계, 독립적인 날짜·월 선택을 검증합니다.
test('stats preserve users total and calculate leap-day/year boundaries', async () => {
    const calls = []; // 실제 조회 함수에 전달된 사용자 ID와 UTC 경계입니다.
    const db = loadModule('database/db.js', { './connectDB': {
        // 첫 조회는 users 누계, 다음 조회는 과목별 집계 결과를 제공합니다.
        query: async (sql, params) => {
            calls.push(params);
            return calls.length === 1 ? [{ total_seconds: 999999 }] : [
                { subject_id: 1, daily_seconds: '120', monthly_seconds: '0' },
                { subject_id: 2, daily_seconds: '60', monthly_seconds: '600' },
                { subject_id: 3, daily_seconds: '0', monthly_seconds: '0' },
            ];
        },
    } });
    const result = await db.getStudyStats(7, '2024-02-29', '2024-12'); // 서로 다른 기간을 지정한 응답입니다.
    assert.equal(result.total_seconds, 999999);
    assert.equal(result.daily.seconds, 180);
    assert.equal(result.monthly.seconds, 600);
    assert.equal(result.daily.subjects.length, 2);
    assert.equal(result.monthly.subjects.length, 1);
    assert.deepEqual(plain(calls), [[7], [
        '2024-02-29 00:00:00', '2024-03-01 00:00:00',
        '2024-12-01 00:00:00', '2025-01-01 00:00:00', 7,
        '2024-02-29 00:00:00', '2025-01-01 00:00:00',
    ]]);
});

// 기록이 없거나 계정이 없을 때 예외 대신 각 상태에 맞는 응답을 제공하는지 확인합니다.
test('empty rankings, zero study time and missing users are supported', async () => {
    let callCount = 0; // 첫 사용자 조회만 사용자 행을 반환하도록 구분합니다.
    const emptyDb = loadModule('database/db.js', { './connectDB': { query: async () => [] } }); // 완전히 비어 있는 DB 대역입니다.
    const db = loadModule('database/db.js', { './connectDB': {
        query: async () => ++callCount === 1 ? [{ total_seconds: 0 }] : [],
    } }); // 계정은 있으나 완료 기록은 없는 DB 대역입니다.
    const rankings = await emptyDb.getStudyRankings(); // 빈 순위표 응답입니다.
    assert.deepEqual(plain(rankings.daily), []);
    assert.deepEqual(plain(rankings.monthly), []);
    const stats = await db.getStudyStats(7, '2026-12-13', '2026-12'); // 기록 없는 사용자의 응답입니다.
    assert.deepEqual(plain(stats.daily), { seconds: 0, subjects: [] });
    assert.deepEqual(plain(stats.monthly), { seconds: 0, subjects: [] });
    assert.equal(await emptyDb.getStudyStats(7, '2026-12-13', '2026-12'), null);
});

// Express 인터페이스를 대체하고 실제 라우트 핸들러를 호출하는 테스트용 요청 함수를 만듭니다.
function createApi(db) {
    const handlers = {}; // GET 경로별 실제 핸들러입니다.
    loadModule('routes/studyStats.js', {
        express: { Router: () => ({ get: (route, handler) => { handlers[route] = handler; } }) },
        '../database/db': db,
        './signin': { getSession: req => req.session?.userId ? req.session : null },
    });
    // 매 요청마다 응답 상태를 새로 만들어 세션과 쿼리 검증 결과를 돌려줍니다.
    return async (route, query = {}, userId = null) => {
        const response = { // 핸들러에서 사용하는 Express 응답 메서드만 제공합니다.
            code: 200, headers: {},
            status(code) { this.code = code; return this; }, // HTTP 상태를 저장합니다.
            send(body) { this.body = body; return this; }, // JSON 본문을 저장합니다.
            set(name, value) { this.headers[name] = value; return this; }, // 캐시 정책을 저장합니다.
        };
        await handlers[route]({ query, session: userId ? { userId } : null }, response, error => { throw error; });
        return response;
    };
}

// 인증되지 않은 요청과 잘못된 날짜/월이 DB에 도달하지 않는지 검증합니다.
test('API rejects missing sessions and invalid periods before querying', async () => {
    const api = createApi({ getStudyStats: () => { throw new Error('Unexpected database access'); } }); // DB가 호출되면 테스트가 실패합니다.
    assert.equal((await api('/')).code, 401);
    for (const query of [ // 윤년 오류, 없는 날짜, 배열 쿼리와 빈 입력을 검사합니다.
        { date: '2025-02-29' }, { date: '2026-04-31' }, { date: ['2026-12-13'] },
        { month: '2026-13' }, { month: ['2026-12'] }, { date: '' }, { month: '' },
    ]) {
        assert.equal((await api('/', query, 7)).code, 400);
    }
});

// 쿼리로 위조한 사용자 ID를 무시하고 세션 소유자만 조회하는지 검증합니다.
test('API uses session identity, disables caching and handles missing users/errors', async () => {
    const api = createApi({ // 호출한 사용자 ID가 인증 세션 ID와 일치해야 합니다.
        getStudyStats: async (userId, date, month) => {
            assert.equal(userId, 7);
            return { date, month, total_seconds: 123 };
        },
    });
    const response = await api('/', { userId: '999', date: '2024-02-29', month: '2024-12' }, 7); // 위조 ID를 포함한 요청입니다.
    assert.equal(response.code, 200);
    assert.equal(response.body.total_seconds, 123);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    const missingApi = createApi({ getStudyStats: async () => null }); // 삭제된 계정의 세션입니다.
    assert.equal((await missingApi('/', {}, 7)).code, 404);
    const failingApi = createApi({ getStudyStats: async () => { throw new Error('DB unavailable'); } }); // DB 장애 상황입니다.
    await assert.rejects(failingApi('/', {}, 7), /DB unavailable/);
});

// 홈의 공개 순위는 로그인하지 않아도 조회할 수 있어야 합니다.
test('rankings API allows visitors', async () => {
    const api = createApi({ getStudyRankings: async () => ({ daily: [], monthly: [] }) }); // 공개 목록을 제공하는 대역입니다.
    const response = await api('/rankings'); // 인증 세션을 제공하지 않은 요청입니다.
    assert.equal(response.code, 200);
    assert.deepEqual(response.body, { daily: [], monthly: [] });
});
