<script setup>
import { computed, ref, useId } from 'vue'
import { formatStudyTime } from '../utils/studyTime'

const props = defineProps({ // 기간별 과목 목록과 접근성 설명용 제목을 부모 화면에서 받습니다.
  subjects: { type: Array, required: true },
  label: { type: String, required: true },
})
const totalSeconds = computed(() => props.subjects.reduce((total, subject) => total + subject.seconds, 0)) // 원 전체에 해당하는 순공부 시간입니다.
const slices = computed(() => props.subjects.map(subject => ({ // 범례와 그래프에서 같은 색상/비율을 사용합니다.
  ...subject,
  color: /^#[0-9a-f]{6}$/i.test(subject.subject_color) ? subject.subject_color : '#4365a9',
  percent: totalSeconds.value > 0 ? subject.seconds / totalSeconds.value * 100 : 0,
})))

const previewCount = 3 // 접힌 표에 표시할 과목 수입니다.
const expanded = ref(false) // 일별·월별 컴포넌트가 각각 자신의 펼침 상태를 관리합니다.
const tableId = useId() // 화살표와 해당 표 영역을 연결하는 고유 접근성 ID입니다.
const visibleRows = computed(() => expanded.value ? slices.value : slices.value.slice(0, previewCount)) // 표만 줄이고 원그래프에는 전체 과목을 사용합니다.

// 과목별 누적 비율을 conic-gradient의 시작/끝 각도로 바꾸어 외부 라이브러리 없이 원그래프를 그립니다.
const chartBackground = computed(() => {
  let offset = 0 // 다음 과목 조각이 시작할 백분율 위치입니다.
  const stops = slices.value.map(subject => {
    const start = offset // 현재 과목 조각의 시작 위치입니다.
    offset += subject.percent
    return `${subject.color} ${start}% ${offset}%`
  }) // 모든 과목의 색상 구간입니다.
  return stops.length ? `conic-gradient(${stops.join(', ')})` : 'var(--bg-color)'
})
</script>

<template>
  <div v-if="totalSeconds > 0" class="subject-chart">
    <div class="pie" :style="{ background: chartBackground }" role="img" :aria-label="`${label} 과목별 공부 시간 원그래프`"></div>
    <div class="subject-details">
      <div :id="tableId" class="table-viewport" :class="{ expanded }" :tabindex="expanded ? 0 : undefined"
        role="region" :aria-label="`${label} 과목별 공부 시간`">
        <table :aria-label="`${label} 과목별 시간과 비율`">
          <thead><tr><th scope="col">과목</th><th scope="col">공부 시간</th><th scope="col">비율</th></tr></thead>
          <tbody>
            <tr v-for="subject in visibleRows" :key="subject.subject_id">
              <th scope="row"><span class="swatch" :style="{ backgroundColor: subject.color }" aria-hidden="true"></span>{{ subject.subject_name }}</th>
              <td>{{ formatStudyTime(subject.seconds) }}</td>
              <td>{{ subject.percent < 0.1 ? '0.1% 미만' : `${subject.percent.toFixed(1)}%` }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <button v-if="slices.length > previewCount" class="expand-button" type="button" :aria-expanded="expanded"
        :aria-controls="tableId" @click="expanded = !expanded">
        {{ expanded ? '접기' : `과목 ${slices.length - previewCount}개 더 보기` }}
        <span class="arrow" :class="{ up: expanded }" aria-hidden="true">⌄</span>
      </button>
    </div>
  </div>
  <p v-else class="study-status">이 기간에 저장한 공부 기록이 없습니다.</p>
</template>

<style scoped>
.subject-chart { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2.4fr); align-items: start; gap: clamp(8px, 2vw, 24px); }
.pie { width: min(100%, 200px); justify-self: center; aspect-ratio: 1; border-radius: 50%; box-shadow: 0 0 0 1px color-mix(in srgb, var(--text-color) 15%, transparent); }
.subject-details { min-width: 0; }
.table-viewport.expanded { max-height: 13rem; overflow-y: auto; overscroll-behavior-y: contain; }
table { width: 100%; border-spacing: 0; font-size: 14px; font-variant-numeric: tabular-nums; }
th, td { padding: 10px 4px; border-bottom: 1px solid color-mix(in srgb, var(--text-color) 15%, transparent); text-align: right; }
th:first-child { text-align: left; overflow-wrap: anywhere; }
thead th { position: sticky; top: 0; background: var(--surface-color); }
.swatch { display: inline-block; width: 9px; height: 9px; margin-right: 5px; border-radius: 50%; }
.expand-button { width: 100%; padding: 9px; border: 0; border-radius: 6px; background: transparent; color: var(--text-color); font: inherit; cursor: pointer; }
.expand-button:hover { background: color-mix(in srgb, var(--text-color) 8%, transparent); }
.arrow { display: inline-block; margin-left: 3px; }
.arrow.up { transform: rotate(180deg); }
@media (prefers-reduced-motion: no-preference) {
  .expanded tbody tr:nth-child(n+4) { animation: reveal-subject .2s ease-out; }
  @keyframes reveal-subject { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
}
</style>
