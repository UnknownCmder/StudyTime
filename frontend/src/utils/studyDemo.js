// Vite의 demo 모드에서는 홈과 통계 화면에 아래 배열을 공급합니다.
export const isStudyDemo = import.meta.env?.MODE === 'demo'
// [DB 전환] 이 값은 실행 명령으로 결정됩니다. DB를 사용하려면 프로젝트 루트에서 .\start.bat 를 실행합니다.
// 아래 배열을 직접 바꿀 필요는 없습니다. 데모 기능을 완전히 제거하려는 경우에만 파일 끝의 삭제 순서를 따릅니다.
export const demoDate = '2026-12-13' // rank_time의 일별·월별 누계를 받은 기준일(UTC)입니다.
export const demoUserId = 1 // 사용자 ID가 없는 예시 배열에서는 첫 행을 내 계정으로 간주합니다.

// users와 rank_time의 같은 인덱스는 같은 사용자를 나타내며 모든 누계의 단위는 초입니다.
const users = [{ total_study_time: 54000 }, { total_study_time: 72000 }, { total_study_time: 39600 }]
const rank_time = [
  { daily_time: 5400, monthly_time: 12600 },
  { daily_time: 7200, monthly_time: 10800 },
  { daily_time: 5400, monthly_time: 14400 },
]

// 4~100번째 예시 사용자를 두 배열에 같은 순서로 더해 데모에서 10페이지 모두 확인할 수 있게 합니다.
for (let userNumber = 4; userNumber <= 100; userNumber++) {
  const dailySeconds = (101 - userNumber) * 45 // 사용자마다 다른 일별 공부 시간(초)입니다.
  const monthlySeconds = dailySeconds + userNumber * 120 // 일별과 다른 정렬 순서를 만드는 월별 누계(초)입니다.
  users.push({ total_study_time: monthlySeconds + 36000 })
  rank_time.push({ daily_time: dailySeconds, monthly_time: monthlySeconds })
}

// study_record는 첫 사용자의 기록만 담습니다. 휴식 시간은 초, 시작/종료 시각은 UTC입니다.
const study_record = [
  { subject_id: 1, start_time: '2026-12-13T00:00:00Z', end_time: '2026-12-13T01:10:00Z', rest_time: 600 },
  // 30분의 예시 기록을 여섯 과목으로 나눠 합계는 유지하면서 표 펼치기와 스크롤을 확인합니다.
  { subject_id: 2, start_time: '2026-12-13T02:00:00Z', end_time: '2026-12-13T02:05:00Z', rest_time: 0 },
  { subject_id: 3, start_time: '2026-12-13T02:05:00Z', end_time: '2026-12-13T02:10:00Z', rest_time: 0 },
  { subject_id: 4, start_time: '2026-12-13T02:10:00Z', end_time: '2026-12-13T02:15:00Z', rest_time: 0 },
  { subject_id: 5, start_time: '2026-12-13T02:15:00Z', end_time: '2026-12-13T02:20:00Z', rest_time: 0 },
  { subject_id: 6, start_time: '2026-12-13T02:20:00Z', end_time: '2026-12-13T02:25:00Z', rest_time: 0 },
  { subject_id: 7, start_time: '2026-12-13T02:25:00Z', end_time: '2026-12-13T02:30:00Z', rest_time: 0 },
  { subject_id: 2, start_time: '2026-12-09T01:00:00Z', end_time: '2026-12-09T03:10:00Z', rest_time: 600 },
]
// subject_id를 화면에 표시할 과목명과 색으로 연결하는 예시 범례입니다.
const subjects = {
  1: { subject_name: '수학', subject_color: '#6366f1' },
  2: { subject_name: '영어', subject_color: '#138a72' },
  3: { subject_name: '국어', subject_color: '#d47724' },
  4: { subject_name: '과학', subject_color: '#5f9e34' },
  5: { subject_name: '사회', subject_color: '#ac507c' },
  6: { subject_name: '역사', subject_color: '#358abd' },
  7: { subject_name: '정보', subject_color: '#917346' },
}

// 지정한 기간의 누계를 내림차순으로 정렬하고 같은 시간에는 공동 순위를 부여합니다.
function rankBy(field) {
  const rows = rank_time.map((user, index) => ({ // 사용자 번호는 정렬하기 전에 원래 배열 순서로 정합니다.
    user_id: index + 1, user_text_id: `사용자 ${index + 1}`, seconds: user[field],
  })).filter(row => row.seconds > 0).sort((left, right) => right.seconds - left.seconds)
  let rank = 0 // 동점자의 경우 직전 사람의 순위를 그대로 사용합니다.
  return rows.map((row, index) => {
    if (row.seconds !== rows[index - 1]?.seconds) rank = index + 1
    return { ...row, rank }
  })
}

// 같은 기준일의 일별·월별 순위를 독립적으로 계산해 홈 화면 형식으로 반환합니다.
export function getDemoRankings() {
  return { date: demoDate, daily: rankBy('daily_time'), monthly: rankBy('monthly_time') }
}

// UTC 시작일이 선택한 일 또는 월에 속한 완료 기록에서 휴식을 빼고 과목별로 더합니다.
function summarizePeriod(period, counter) {
  const totals = new Map() // 과목 ID별 순공부 시간(초)을 누적합니다.
  for (const record of study_record) {
    if (!record.end_time || record.subject_id == null) continue
    const start = new Date(record.start_time) // 기록을 귀속할 UTC 날짜와 경과 시간을 구하는 시작 시각입니다.
    if (!start.toISOString().startsWith(period)) continue
    const elapsed = Math.floor((new Date(record.end_time) - start) / 1000) // 휴식을 포함한 전체 경과 초입니다.
    const seconds = Math.max(0, elapsed - record.rest_time) // 원그래프에 넣을 실제 공부 시간입니다.
    if (seconds > 0) totals.set(record.subject_id, (totals.get(record.subject_id) || 0) + seconds)
  }
  const items = Array.from(totals, ([subject_id, seconds]) => ({ // 범례에는 과목명과 색, 순공부 시간을 함께 전달합니다.
    subject_id, ...subjects[subject_id], seconds,
  })).sort((left, right) => right.seconds - left.seconds)
  // 기준일/월에는 rank_time의 누계를 사용하고 과거 기간은 해당 기록만 합산합니다.
  return { subjects: items, seconds: counter ?? items.reduce((sum, item) => sum + item.seconds, 0) }
}

// 전체 누계는 users에서 읽고, 두 기간의 그래프는 첫 사용자의 study_record로 구성합니다.
export function getDemoStats(date, month) {
  const index = demoUserId - 1 // 예시 사용자의 users 및 rank_time 행 위치입니다.
  return {
    date, month, total_seconds: users[index].total_study_time,
    daily: summarizePeriod(date, date === demoDate ? rank_time[index].daily_time : undefined),
    monthly: summarizePeriod(month, month === demoDate.slice(0, 7) ? rank_time[index].monthly_time : undefined),
  }
}

// [DB 전환] HomeView.vue, StatsView.vue, App.vue에서 이 모듈의 import를 모두 제거한 뒤 이 파일 전체를 삭제합니다.
// 예시 배열과 집계 함수의 대체 구현은 backend/database/db.js의 getStudyRankings()와 getStudyStats()입니다.
// 화면에서 사용할 대체 fetch 코드는 각 View의 데모 분기 바로 아래에 표시해 두었습니다.
