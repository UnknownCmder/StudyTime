<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { formatStudyTime } from '../utils/studyTime'
import { demoDate, getDemoStats, isStudyDemo } from '../utils/studyDemo'
// [DB 전환] 이 파일의 데모 참조를 아래 안내대로 교체한 뒤 위 import 한 줄을 삭제합니다. 추가 import는 없습니다.
import SubjectPieChart from '../components/SubjectPieChart.vue'
import StatsDatePicker from '../components/StatsDatePicker.vue'
import '../assets/studyDashboard.css'

const { currentUserId } = useAuth() // 로그인 계정이 바뀌면 이전 사용자의 통계를 지우고 다시 조회합니다.
const today = isStudyDemo ? demoDate : new Date().toISOString().slice(0, 10) // 배열 모드는 예시 기준일, 서버 모드는 UTC 오늘로 시작합니다.
// [DB 전환] 위 today 선언을 다음 줄로 교체합니다.
// const today = new Date().toISOString().slice(0, 10) // DB의 UTC 집계 기준에 맞춰 오늘 날짜로 조회를 시작합니다.
const selectedDate = ref(today) // 일별 원그래프에 표시할 날짜입니다.
const selectedMonth = computed(() => selectedDate.value.slice(0, 7)) // 선택한 날짜가 속한 달을 월별 통계에도 사용합니다.
const stats = ref(null) // 전체 누적 시간과 선택한 두 기간의 과목별 합계입니다.
const isLoading = ref(true) // 데이터를 가져오는 동안 이전 기간의 그래프를 숨깁니다.
const needsLogin = ref(false) // 서버가 인증되지 않은 요청임을 알렸을 때 로그인 안내를 표시합니다.
const loadError = ref('') // 날짜 오류 및 네트워크 오류를 표시할 메시지입니다.
let controller = null // 날짜를 빠르게 바꿀 때 이전 요청을 취소하는 컨트롤러입니다.

// 세션 쿠키로 본인의 통계를 조회하며, 선택값 변경 시 이전 요청과 데이터를 즉시 정리합니다.
async function loadStats() {
  controller?.abort()
  stats.value = null
  loadError.value = ''
  needsLogin.value = false
  if (!selectedDate.value || !selectedMonth.value) {
    isLoading.value = false
    loadError.value = '조회할 날짜와 월을 모두 선택해주세요.'
    return
  }
  // 배열 모드에서는 선택한 두 기간을 로컬에서 집계하고 세션 조회를 생략합니다.
  if (isStudyDemo) {
    stats.value = getDemoStats(selectedDate.value, selectedMonth.value)
    isLoading.value = false
    return
  }
  // [DB 전환] 바로 위 if (isStudyDemo) 블록만 삭제하고, 앞쪽의 날짜 입력 검사는 유지합니다.
  // 대체 코드는 아래 try 안에 이미 있습니다. 다음 두 줄은 위치를 확인하기 위한 예시입니다.
  // const params = new URLSearchParams({ date: selectedDate.value, month: selectedMonth.value })
  // const response = await fetch(`/api/studyStats?${params}`, { credentials: 'include', signal: request.signal })
  // 서버가 세션 사용자와 선택한 기간을 backend/database/db.js의 getStudyStats()에 전달합니다.
  // 달력이 고른 selectedDate와 여기서 파생한 selectedMonth를 그대로 사용합니다. 원그래프와 표도 같은 API 응답을 사용합니다.
  const request = new AbortController() // 이번 조회에만 적용할 취소 신호입니다.
  controller = request
  isLoading.value = true
  try {
    const params = new URLSearchParams({ date: selectedDate.value, month: selectedMonth.value }) // 서버가 검증할 조회 기간입니다.
    const response = await fetch(`/api/studyStats?${params}`, { credentials: 'include', signal: request.signal }) // 로그인 사용자 통계 응답입니다.
    if (request.signal.aborted) return
    if (response.status === 401) {
      needsLogin.value = true
      return
    }
    if (!response.ok) throw new Error(response.status === 400 ? '올바른 날짜와 월을 선택해주세요.' : '공부 통계를 불러오지 못했습니다.')
    const data = await response.json() // 선택한 기간의 합계와 과목별 초 단위 목록입니다.
    if (!request.signal.aborted) stats.value = data
  } catch (error) {
    if (!request.signal.aborted) loadError.value = error.message || '통계 조회에 실패했습니다.'
  } finally {
    if (!request.signal.aborted) isLoading.value = false
  }
}

// 날짜를 확정하거나 계정이 바뀔 때 두 기간을 한 번에 조회하고, 화면 이탈 시 진행 중인 요청을 취소합니다.
onMounted(loadStats)
watch([selectedDate, currentUserId], loadStats)
onUnmounted(() => controller?.abort())
</script>

<template>
  <section class="study-dashboard" aria-labelledby="stats-title">
    <header class="study-heading">
      <div>
        <h1 id="stats-title">나의 공부 통계</h1>
        <p class="study-description">{{ isStudyDemo ? '예시 사용자 1의 공부 시간과 과목별 비율입니다.' : '쌓아 온 시간과 과목별 공부 비율을 확인해 보세요.' }}</p>
        <!-- [DB 전환] 위 p 요소를 다음 줄로 교체합니다.
        <p class="study-description">쌓아 온 시간과 과목별 공부 비율을 확인해 보세요.</p>
        -->
      </div>
      <button class="study-action" type="button" :disabled="isLoading" @click="loadStats">새로고침</button>
    </header>
    <div v-if="needsLogin" class="study-card study-status">
      <p>공부 통계를 확인하려면 로그인해주세요.</p>
      <RouterLink class="study-action" to="/signin">로그인하기</RouterLink>
    </div>
    <template v-else>
      <StatsDatePicker v-model="selectedDate" />
      <p class="study-description stats-note">UTC 기준 · 기록을 시작한 날짜에 합산하며 휴식 시간은 제외합니다.</p>
      <p v-if="isLoading" class="study-status" role="status">공부 통계를 불러오는 중입니다…</p>
      <div v-else-if="loadError" class="study-status study-error" role="alert">
        <p>{{ loadError }}</p>
        <button class="study-action" type="button" @click="loadStats">다시 시도</button>
      </div>
      <template v-else-if="stats">
        <section class="study-card lifetime-card" aria-labelledby="total-title">
          <h2 id="total-title">전체 공부 시간</h2>
          <p class="study-total">{{ formatStudyTime(stats.total_seconds) }}</p>
          <p class="study-description">지금까지 쌓은 모든 공부 시간</p>
        </section>
        <div class="study-grid">
          <section class="study-card" aria-labelledby="daily-stats-title">
            <h2 id="daily-stats-title">일별 공부 시간</h2>
            <p class="study-description">{{ stats.date }}</p>
            <p class="study-total">{{ formatStudyTime(stats.daily.seconds) }}</p>
            <SubjectPieChart :subjects="stats.daily.subjects" label="일별" />
          </section>
          <section class="study-card" aria-labelledby="monthly-stats-title">
            <h2 id="monthly-stats-title">월별 공부 시간</h2>
            <p class="study-description">{{ stats.month }}</p>
            <p class="study-total">{{ formatStudyTime(stats.monthly.seconds) }}</p>
            <SubjectPieChart :subjects="stats.monthly.subjects" label="월별" />
          </section>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.stats-note { margin: 16px 0 24px; font-size: 13px; }
.lifetime-card { margin-bottom: 24px; border-left: 4px solid var(--primary-color); }
.lifetime-card .study-total { margin-bottom: 12px; }
</style>
