<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { formatStudyTime } from '../utils/studyTime'
import { demoUserId, getDemoRankings, isStudyDemo } from '../utils/studyDemo'
// [DB 전환] 이 파일의 데모 참조를 아래 안내대로 교체한 뒤 위 import 한 줄을 삭제합니다. 추가 import는 없습니다.
import '../assets/studyDashboard.css'

const { currentUserId: sessionUserId } = useAuth() // 실제 서버 모드에서 세션 소유자를 식별합니다.
const currentUserId = computed(() => isStudyDemo ? demoUserId : sessionUserId.value) // '나'를 표시할 사용자 번호입니다.
// [DB 전환] 위의 sessionUserId와 currentUserId 선언 두 줄을 다음 한 줄로 교체합니다.
// const { currentUserId } = useAuth() // 로그인 세션의 사용자 ID로 순위표에서 내 행을 찾습니다.
const rankings = ref(null) // API가 반환한 기준 날짜와 일별·월별 순위 목록입니다.
const isLoading = ref(true) // 최초 조회 및 새로고침 중임을 표시합니다.
const loadError = ref('') // 조회 실패 시 재시도 안내와 함께 표시할 메시지입니다.
let controller = null // 재조회 또는 화면 이탈 시 이전 요청을 취소합니다.
const pageSize = 10 // 한 페이지에 표시할 사용자 수입니다.
const maxPages = 10 // 각 순위표에서 열 수 있는 마지막 페이지 번호입니다.
const selectedPages = ref({ daily: 1, monthly: 1 }) // 두 표의 페이지 선택을 각각 기억합니다.

// 전체 순위 번호를 유지하면서 선택한 페이지에 속한 행만 카드에 전달합니다.
function getRankingPage(key, title, period) {
  const allRows = rankings.value?.[key] || [] // 이 기간의 공부 시간 내림차순 목록입니다.
  const pageCount = Math.min(maxPages, Math.ceil(allRows.length / pageSize)) // 기록이 있는 페이지만 표시합니다.
  const page = Math.min(selectedPages.value[key], pageCount || 1) // 새로고침으로 인원이 줄면 마지막 유효 페이지를 표시합니다.
  const start = (page - 1) * pageSize // 선택한 페이지 첫 행의 배열 인덱스입니다.
  return { key, title, period, page, pageCount, rows: allRows.slice(start, start + pageSize) }
}

const sections = computed(() => [ // 두 순위표를 독립된 카드로 렌더링하는 표시 정보입니다.
  getRankingPage('daily', '일별 공부 시간 순위', rankings.value?.date),
  getRankingPage('monthly', '월별 공부 시간 순위', rankings.value?.date?.slice(0, 7)),
])

// 공개 순위 API를 조회합니다. 빠른 재조회로 이전 응답이 최신 순위를 덮어쓰지 않도록 취소합니다.
async function loadRankings() {
  // 배열 모드의 순위는 네트워크 요청 없이 즉시 계산합니다.
  if (isStudyDemo) {
    rankings.value = getDemoRankings()
    isLoading.value = false
    return
  }
  // [DB 전환] 위 if (isStudyDemo) 블록 전체를 삭제합니다. 대체 코드는 아래 try 안에 이미 있습니다.
  // const response = await fetch('/api/studyStats/rankings', { signal: request.signal })
  // 이 호출은 backend/database/db.js의 getStudyRankings() 결과를 받습니다. 중복으로 붙여 넣지 마세요.
  // 페이지 이동은 getRankingPage()가 이 응답을 10명씩 나누므로 위의 페이지 계산 코드는 그대로 둡니다.
  controller?.abort()
  const request = new AbortController() // 이번 호출에만 연결된 취소 신호입니다.
  controller = request
  isLoading.value = true
  loadError.value = ''
  try {
    const response = await fetch('/api/studyStats/rankings', { signal: request.signal }) // 현재 일/월 순위 응답입니다.
    if (!response.ok) throw new Error('공부 시간 순위를 불러오지 못했습니다.')
    const data = await response.json() // JSON 해석이 끝난 뒤에도 취소 여부를 확인할 결과입니다.
    if (!request.signal.aborted) rankings.value = data
  } catch (error) {
    if (!request.signal.aborted) loadError.value = error.message || '순위 조회에 실패했습니다.'
  } finally {
    if (!request.signal.aborted) isLoading.value = false
  }
}

// 홈 진입 시 순위를 읽고, 다른 화면으로 이동하면 불필요한 네트워크 요청을 취소합니다.
onMounted(loadRankings)
onUnmounted(() => controller?.abort())
</script>

<template>
  <section class="study-dashboard" aria-labelledby="home-title">
    <header class="study-heading">
      <div>
        <h1 id="home-title">함께 쌓는 공부 시간</h1>
        <p class="study-description">{{ isStudyDemo ? '예시 배열로 계산한 일별·월별 순위입니다.' : '오늘과 이번 달, 차곡차곡 쌓인 공부 시간을 확인해 보세요.' }}</p>
        <!-- [DB 전환] 위 p 요소를 다음 줄로 교체합니다.
        <p class="study-description">오늘과 이번 달, 차곡차곡 쌓인 공부 시간을 확인해 보세요.</p>
        -->
      </div>
      <RouterLink class="study-action" to="/stats">내 공부 통계 보기 →</RouterLink>
    </header>
    <div class="ranking-toolbar">
      <p class="study-description">UTC 기준 · 저장한 공부 시간 순 · 같은 시간은 공동 순위</p>
      <button class="study-action" type="button" :disabled="isLoading" @click="loadRankings">새로고침</button>
    </div>
    <p v-if="isLoading" class="study-status" role="status">순위를 불러오는 중입니다…</p>
    <div v-else-if="loadError" class="study-status study-error" role="alert">
      <p>{{ loadError }}</p>
      <button class="study-action" type="button" @click="loadRankings">다시 시도</button>
    </div>
    <div v-else class="study-grid">
      <section v-for="section in sections" :key="section.key" class="study-card" :aria-labelledby="`${section.key}-title`">
        <h2 :id="`${section.key}-title`">{{ section.title }}</h2>
        <p class="study-description">{{ section.period }}</p>
        <div v-if="section.rows.length" class="ranking-scroll">
          <table>
            <caption>{{ section.title }} · {{ section.period }}</caption>
            <thead><tr><th scope="col">순위</th><th scope="col">사용자</th><th scope="col">공부 시간</th></tr></thead>
            <tbody>
              <tr v-for="row in section.rows" :key="row.user_id" :class="{ 'my-ranking': row.user_id === currentUserId }">
                <td><span class="rank-number" :class="{ 'top-rank': row.rank <= 3 }">{{ row.rank }}</span></td>
                <th scope="row" class="username">{{ row.user_text_id }} <span v-if="row.user_id === currentUserId" class="me-badge">나</span></th>
                <td class="ranking-time">{{ formatStudyTime(row.seconds) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="study-status">아직 공부 기록이 없습니다.<br>첫 공부 시간을 기록해 보세요.</p>
        <nav v-if="section.pageCount > 1" class="ranking-pages" :aria-label="`${section.title} 페이지 선택`">
          <button v-for="number in section.pageCount" :key="number" type="button"
            :aria-current="section.page === number ? 'page' : undefined" :aria-label="`${number}페이지`"
            @click="selectedPages[section.key] = number">{{ number }}</button>
        </nav>
      </section>
    </div>
  </section>
</template>

<style scoped>
.ranking-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.ranking-scroll { overflow-x: auto; margin-top: 20px; }
.ranking-pages { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; margin-top: 16px; }
.ranking-pages button { min-width: 32px; min-height: 32px; border: 1px solid currentColor; border-radius: 6px; background: transparent; color: var(--text-color); cursor: pointer; }
.ranking-pages button[aria-current="page"] { background: var(--primary-color); color: white; font-weight: 700; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
th, td { padding: 16px 8px; text-align: left; border-bottom: 1px solid color-mix(in srgb, var(--text-color) 12%, transparent); }
thead th { font-size: 12px; color: color-mix(in srgb, var(--text-color) 65%, transparent); }
th:last-child, td:last-child { text-align: right; }
.username { overflow-wrap: anywhere; }
.ranking-time { font-variant-numeric: tabular-nums; min-width: 115px; }
.rank-number { display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; }
.top-rank { background: var(--primary-color); color: white; font-weight: 700; }
.my-ranking { background: color-mix(in srgb, var(--primary-color) 14%, transparent); }
.me-badge { display: inline-block; padding: 2px 6px; border-radius: 4px; background: var(--primary-color); color: white; font-size: 11px; }
</style>
