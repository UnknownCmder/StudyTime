<script setup>
import { computed, nextTick, ref } from 'vue'

const selectedDate = defineModel({ type: String, required: true }) // 부모 화면이 실제로 조회하는 UTC 날짜(YYYY-MM-DD)입니다.
const dialog = ref(null) // 달력을 열거나 닫고 선택한 날짜에 키보드 포커스를 놓을 대화상자입니다.
const firstDay = ref(null) // 달력에서 탐색 중인 달의 UTC 1일입니다. 날짜를 누르기 전에는 조회값과 독립적입니다.
const weekdays = ['일', '월', '화', '수', '목', '금', '토'] // 일요일부터 표시하는 달력 머리글입니다.
const year = computed(() => firstDay.value?.getUTCFullYear()) // 현재 달력에 표시할 연도입니다.
const month = computed(() => firstDay.value?.getUTCMonth() + 1) // 사용자에게 표시할 1~12월입니다.
const daysInMonth = computed(() => new Date(Date.UTC(year.value, month.value, 0)).getUTCDate()) // 다음 달 0일로 이번 달의 마지막 날을 구합니다.

// 달력을 열 때마다 마지막으로 선택한 날짜가 있는 달로 돌아가고 해당 날짜 버튼에 초점을 둡니다.
async function openCalendar() {
  firstDay.value = new Date(selectedDate.value.slice(0, 7) + '-01T00:00:00Z')
  await nextTick()
  dialog.value.showModal()
  dialog.value.querySelector('[aria-pressed="true"]')?.focus()
}

// 1개월 또는 12개월씩 달력만 이동합니다. 12월과 1월 사이의 연도 변경도 UTC 날짜 계산으로 처리합니다.
function moveMonth(offset) {
  firstDay.value = new Date(Date.UTC(year.value, month.value - 1 + offset, 1))
}

// 달력의 일자 번호를 통계 API와 데모 배열이 공통으로 사용하는 날짜 문자열로 변환합니다.
function dateKey(day) {
  return firstDay.value.toISOString().slice(0, 8) + String(day).padStart(2, '0')
}

// 일자를 확정한 경우에만 부모의 조회 날짜를 변경하고 달력을 닫습니다.
function chooseDay(day) {
  selectedDate.value = dateKey(day)
  dialog.value.close()
}
</script>

<template>
  <button type="button" class="study-action date-trigger" aria-haspopup="dialog" @click="openCalendar">
    <span>조회 날짜</span> <strong>{{ selectedDate }}</strong> <span aria-hidden="true">▾</span>
  </button>
  <dialog ref="dialog" class="calendar" aria-label="통계 날짜 선택">
    <template v-if="firstDay">
      <div class="calendar-nav">
        <button type="button" aria-label="이전 연도" :disabled="year === 1000" @click="moveMonth(-12)">«</button>
        <button type="button" aria-label="이전 달" :disabled="year === 1000 && month === 1" @click="moveMonth(-1)">‹</button>
        <strong aria-live="polite">{{ year }}년 {{ month }}월</strong>
        <button type="button" aria-label="다음 달" :disabled="year === 9999 && month === 12" @click="moveMonth(1)">›</button>
        <button type="button" aria-label="다음 연도" :disabled="year === 9999" @click="moveMonth(12)">»</button>
      </div>
      <div class="calendar-days">
        <span v-for="weekday in weekdays" :key="weekday" class="weekday">{{ weekday }}</span>
        <span v-for="blank in firstDay.getUTCDay()" :key="'blank-' + blank" aria-hidden="true"></span>
        <button v-for="day in daysInMonth" :key="day" type="button" :aria-label="dateKey(day)"
          :aria-pressed="selectedDate === dateKey(day)" @click="chooseDay(day)">{{ day }}</button>
      </div>
      <button type="button" class="study-action close-calendar" @click="dialog.close()">닫기</button>
    </template>
  </dialog>
</template>

<style scoped>
.date-trigger { display: inline-flex; align-items: center; gap: 10px; }
.calendar { box-sizing: border-box; width: min(340px, calc(100% - 24px)); padding: 16px; border: 1px solid color-mix(in srgb, var(--text-color) 24%, transparent); border-radius: 16px; background: var(--surface-color); color: var(--text-color); }
.calendar::backdrop { background: rgb(0 0 0 / 45%); }
.calendar-nav { display: grid; grid-template-columns: auto auto 1fr auto auto; align-items: center; gap: 4px; text-align: center; }
.calendar-nav button, .calendar-days button { min-height: 36px; border: 0; border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.calendar-nav button { min-width: 32px; font-size: 20px; }
.calendar button:disabled { opacity: .35; cursor: default; }
.calendar button:enabled:hover { background: color-mix(in srgb, var(--primary-color) 15%, var(--surface-color)); }
.calendar button:focus-visible { outline: 2px solid var(--primary-color); }
.calendar-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; margin-top: 12px; text-align: center; }
.weekday { padding: 4px 0; font-size: 13px; }
.calendar-days button[aria-pressed="true"] { background: var(--primary-color); color: white; font-weight: 700; }
.close-calendar { display: block; margin: 12px 0 0 auto; }
</style>
