<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useAuth } from '../composables/useAuth'

// 로그인 상태를 확인하고 비로그인 사용자에게는 계획 대신 안내 문구를 표시합니다.
const { isLoggedIn, fetchLoginStatus } = useAuth()

// 화면 모드, 기준 날짜, 서버에서 받은 데이터와 요청 상태를 관리합니다.
const view = ref('weekly')
const selectedDate = ref(new Date())
const subjects = ref([])
const weeklyPlans = ref([])
const dailyPlans = ref([])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const dialog = ref(null)
const dailyDeleteDialog = ref(null)
const selectedDailyPlan = ref(null)
const isDeletingDailyPlan = ref(false)
const dailyDetailDialog = ref(null)
const selectedDailyDetail = ref(null)
const isEditingDailyPlan = ref(false)
const isSavingDailyPlan = ref(false)
const planDetailDialog = ref(null)
const weeklyDeleteDialog = ref(null)
const selectedWeeklyPlan = ref(null)
const isEditingWeeklyPlan = ref(false)
const isDeletingPlan = ref(false)
const isSavingWeeklyPlan = ref(false)
const form = ref({ subject_id: '', days_of_week: [], start_time: '', end_time: '', detail: '' })
const days = ['일', '월', '화', '수', '목', '금', '토'] //데이터베스에서는 0(일요일)~6(토요일)으로 요일을 표현
const today = new Date()

// API 요청에 사용할 날짜 키와 화면에 표시할 날짜·주간 범위를 계산합니다.
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const dateLabel = computed(() => new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
}).format(selectedDate.value))
const weekLabel = computed(() => {
    const start = weekStart(selectedDate.value)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    const format = date => `${date.getMonth() + 1}.${date.getDate()}`
    const endYear = end.getFullYear() === start.getFullYear() ? '' : `${end.getFullYear()}년 `
    return `${start.getFullYear()}년 ${format(start)} – ${endYear}${format(end)}`
})
// 과목 ID로 색상과 과목명을 바로 찾고, 주간 계획은 요일별·시작 시간순으로 묶습니다.
const subjectMap = computed(() => new Map(subjects.value.map(subject => [Number(subject.id), subject])))
const weeklyByDay = computed(() => Array.from({ length: 7 }, (_, day) => weeklyPlans.value
    .filter(plan => Number(plan.day_of_week) === day)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))))

// RecordView와 같은 방식으로 하루를 30분 단위의 48개 칸으로 구성합니다.
const ROW_HEIGHT = 22
const SLOT_COUNT = 48
const TRACK_HEIGHT = ROW_HEIGHT * SLOT_COUNT
const timeMarks = Array.from({ length: SLOT_COUNT + 1 }, (_, index) => {
    const minutes = index * 30
    return {
        top: index * ROW_HEIGHT,
        label: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
        isHour: minutes % 60 === 0,
    }
})

function weekStart(date) {
    // 선택한 날짜가 속한 일요일을 계산해 주간 기준 날짜로 사용합니다.
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    start.setDate(start.getDate() - start.getDay())
    return start
}

function timeLabel(value) {
    // DB 시간 문자열에서 시:분만 추려 화면에 표시합니다.
    return String(value).slice(0, 5)
}

function planBlockStyle(plan) {
    const [startHour, startMinute] = plan.start_time.split(':').map(Number)
    const [endHour, endMinute] = plan.end_time.split(':').map(Number)
    const start = startHour * 60 + startMinute
    const end = endHour * 60 + endMinute
    return {
        top: `${(start / 30) * ROW_HEIGHT}px`,
        height: `${Math.max(1, ((end - start) / 30) * ROW_HEIGHT)}px`,
        '--plan-color': subjectMap.value.get(Number(plan.subject_id))?.subject_color || 'var(--primary-color)',
    }
}

function moveDate(amount) {
    // 주간 보기에서는 7일, 일간 보기에서는 1일씩 기준 날짜를 이동합니다.
    const next = new Date(selectedDate.value)
    next.setDate(next.getDate() + amount * (view.value === 'weekly' ? 7 : 1))
    selectedDate.value = next
    loadPlans()
}

function openAdd() {
    // 새 계획 입력을 위해 폼을 초기화하고 네이티브 모달을 엽니다.
    error.value = ''
    form.value = {
        subject_id: subjects.value[0]?.id ?? '',
        days_of_week: [],
        start_time: '',
        end_time: '',
        detail: '',
    }
    dialog.value?.showModal()
}

function closeDialog() {
    dialog.value?.close()
}

function togglePlanDay(day) {
    const selectedDays = form.value.days_of_week
    form.value.days_of_week = selectedDays.includes(day)
        ? selectedDays.filter(selectedDay => selectedDay !== day)
        : [...selectedDays, day].sort((a, b) => a - b)
}

// 주간 막대를 클릭하면 선택한 계획의 상세 정보를 표시합니다.
function openWeeklyPlanDetails(plan) {
    selectedWeeklyPlan.value = plan
    isEditingWeeklyPlan.value = false
    error.value = ''
    planDetailDialog.value?.showModal()
}

function closeWeeklyPlanDetails() {
    planDetailDialog.value?.close()
    selectedWeeklyPlan.value = null
    isEditingWeeklyPlan.value = false
    error.value = ''
}

function startEditingWeeklyPlan() {
    if (!selectedWeeklyPlan.value) return
    selectedWeeklyPlan.value = { ...selectedWeeklyPlan.value }
    isEditingWeeklyPlan.value = true
    error.value = ''
}

function cancelEditingWeeklyPlan() {
    isEditingWeeklyPlan.value = false
    error.value = ''
    const original = weeklyPlans.value.find(plan => plan.id === selectedWeeklyPlan.value?.id)
    if (original) selectedWeeklyPlan.value = original
}

async function saveWeeklyPlanEdits() {
    const plan = selectedWeeklyPlan.value
    if (!plan || !plan.subject_id || !plan.start_time || !plan.end_time) {
        error.value = '과목과 시작·종료 시간을 입력해주세요.'
        return
    }
    isSavingWeeklyPlan.value = true
    error.value = ''
    try {
        await request(`/api/studyPlan/weekly/${plan.id}`, {
            method: 'PUT',
            body: JSON.stringify({
                subject_id: Number(plan.subject_id),
                day_of_week: Number(plan.day_of_week),
                start_time: plan.start_time,
                end_time: plan.end_time,
            }),
        })
        isEditingWeeklyPlan.value = false
        await loadPlans()
        selectedWeeklyPlan.value = weeklyPlans.value.find(item => item.id === plan.id) || plan
    } catch (err) {
        error.value = err.message || '계획을 수정하지 못했습니다.'
    } finally {
        isSavingWeeklyPlan.value = false
    }
}

// 일별 계획의 삭제 버튼은 먼저 확인 팝업을 엽니다.
function confirmDailyPlanDeletion(plan) {
    selectedDailyPlan.value = plan
    error.value = ''
    dailyDeleteDialog.value?.showModal()
}

function closeDailyDeleteDialog() {
    dailyDeleteDialog.value?.close()
    selectedDailyPlan.value = null
}

function openDailyPlanDetails(plan) {
    selectedDailyDetail.value = { ...plan }
    isEditingDailyPlan.value = false
    error.value = ''
    dailyDetailDialog.value?.showModal()
}

function closeDailyPlanDetails() {
    dailyDetailDialog.value?.close()
    selectedDailyDetail.value = null
    isEditingDailyPlan.value = false
    error.value = ''
}

function cancelEditingDailyPlan() {
    const original = dailyPlans.value.find(plan => plan.id === selectedDailyDetail.value?.id)
    if (original) selectedDailyDetail.value = { ...original }
    isEditingDailyPlan.value = false
    error.value = ''
}

async function saveDailyPlanEdits() {
    const plan = selectedDailyDetail.value
    if (!plan || !plan.subject_id) {
        error.value = '과목을 선택해주세요.'
        return
    }
    isSavingDailyPlan.value = true
    error.value = ''
    try {
        await request(`/api/studyPlan/daily/${plan.id}`, {
            method: 'PUT',
            body: JSON.stringify({ subject_id: Number(plan.subject_id), detail: plan.detail || '' }),
        })
        await loadPlans()
        closeDailyPlanDetails()
    } catch (err) {
        error.value = err.message || '계획을 수정하지 못했습니다.'
    } finally {
        isSavingDailyPlan.value = false
    }
}

async function request(url, options = {}) {
    // 세션 쿠키를 포함해 API를 호출하고, 서버 오류 메시지를 화면에 전달합니다.
    const headers = options.body ? { 'Content-Type': 'application/json' } : {}
    const response = await fetch(url, {
        credentials: 'include',
        ...options,
        headers: { ...headers, ...options.headers },
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.message || '요청을 처리하지 못했습니다.')
    return data
}

async function loadPlans() {
    // 현재 날짜의 주간 반복 계획과 날짜별 계획을 동시에 가져옵니다.
    if (!isLoggedIn.value) return
    loading.value = true
    error.value = ''
    try {
        const [weekly, daily] = await Promise.all([
            request('/api/studyPlan/weekly'),
            request(`/api/studyPlan/daily?date=${dateKey(selectedDate.value)}`),
        ])
        weeklyPlans.value = weekly
        dailyPlans.value = daily
    } catch (err) {
        error.value = err.message || '계획을 불러오지 못했습니다.'
    } finally {
        loading.value = false
    }
}

async function loadSubjects() {
    // 등록된 과목을 읽어 계획 추가 폼의 선택 목록에 사용합니다.
    try {
        subjects.value = await request('/api/studyRecord/subjects')
    } catch (err) {
        error.value = err.message || '과목을 불러오지 못했습니다.'
    }
}

async function savePlan() {
    // 현재 보기 모드에 따라 주간 또는 날짜별 계획을 생성합니다.
    if (!form.value.subject_id
        || (view.value === 'weekly' && (!form.value.days_of_week.length || !form.value.start_time || !form.value.end_time))
        || (view.value === 'daily' && !form.value.detail.trim())) {
        error.value = view.value === 'weekly'
            ? '과목과 시작·종료 시간을 입력해주세요.'
            : '과목과 세부 내용을 입력해주세요.'
        return
    }

    saving.value = true
    error.value = ''
    try {
        if (view.value === 'weekly') {
            for (const day of form.value.days_of_week) {
                await request('/api/studyPlan/weekly', {
                    method: 'POST',
                    body: JSON.stringify({
                        subject_id: Number(form.value.subject_id),
                        day_of_week: day,
                        start_time: form.value.start_time,
                        end_time: form.value.end_time,
                    }),
                })
            }
        } else {
            await request('/api/studyPlan/daily', {
                method: 'POST',
                body: JSON.stringify({
                    subject_id: Number(form.value.subject_id),
                    plan_date: dateKey(selectedDate.value),
                    detail: form.value.detail,
                }),
            })
        }
        closeDialog()
        await loadPlans()
    } catch (err) {
        error.value = err.message || '계획을 저장하지 못했습니다.'
    } finally {
        saving.value = false
    }
}

// 확인 팝업에서 삭제를 선택한 경우에만 일별 계획을 삭제합니다.
async function deleteSelectedDailyPlan() {
    if (!selectedDailyPlan.value) return
    isDeletingDailyPlan.value = true
    error.value = ''
    try {
        await request(`/api/studyPlan/daily/${selectedDailyPlan.value.id}`, { method: 'DELETE' })
        closeDailyDeleteDialog()
        await loadPlans()
    } catch (err) {
        error.value = err.message || '계획을 삭제하지 못했습니다.'
    } finally {
        isDeletingDailyPlan.value = false
    }
}

// 상세 모달에서 선택한 주간 계획을 삭제하고 최신 목록을 다시 불러옵니다.
function confirmWeeklyPlanDeletion() {
    error.value = ''
    weeklyDeleteDialog.value?.showModal()
}

function closeWeeklyDeleteDialog() {
    weeklyDeleteDialog.value?.close()
}

async function deleteSelectedWeeklyPlan() {
    if (!selectedWeeklyPlan.value) return
    isDeletingPlan.value = true
    error.value = ''
    try {
        await request(`/api/studyPlan/weekly/${selectedWeeklyPlan.value.id}`, { method: 'DELETE' })
        closeWeeklyDeleteDialog()
        closeWeeklyPlanDetails()
        await loadPlans()
    } catch (err) {
        error.value = err.message || '계획을 삭제하지 못했습니다.'
    } finally {
        isDeletingPlan.value = false
    }
}

async function toggleDone(plan) {
    // 날짜별 계획의 완료 여부를 서버에 저장하고 화면 상태를 반영합니다.
    try {
        await request(`/api/studyPlan/daily/${plan.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ isDone: !plan.isDone }),
        })
        plan.isDone = !plan.isDone
    } catch (err) {
        error.value = err.message || '완료 상태를 변경하지 못했습니다.'
    }
}

async function showDatePicker() {
    // 날짜를 입력받고 실제 날짜인지 확인한 뒤 해당 날짜의 계획을 표시합니다.
    const date = window.prompt('이동할 날짜를 입력해주세요 (YYYY-MM-DD)', dateKey(selectedDate.value))
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    const parsed = new Date(`${date}T12:00:00`)
    if (Number.isNaN(parsed.getTime()) || dateKey(parsed) !== date) return
    selectedDate.value = parsed
    await loadPlans()
}

onMounted(async () => {
    // 화면 진입 시 로그인 확인 후 과목과 계획 데이터를 불러옵니다.
    try {
        if (await fetchLoginStatus()) {
            await loadSubjects()
            await loadPlans()
        }
    } catch (err) {
        error.value = err.message || '로그인 상태를 확인하지 못했습니다.'
    }
})

onUnmounted(() => {
    // 화면을 벗어날 때 열린 모달이 있으면 정리합니다.
    if (dialog.value?.open) dialog.value.close()
    if (dailyDeleteDialog.value?.open) dailyDeleteDialog.value.close()
    if (weeklyDeleteDialog.value?.open) weeklyDeleteDialog.value.close()
    if (dailyDetailDialog.value?.open) dailyDetailDialog.value.close()
    if (planDetailDialog.value?.open) planDetailDialog.value.close()
})
</script>

<template>
    <!-- 비로그인 상태 안내와 로그인 사용자용 플래너 화면을 전환합니다. -->
    <p v-if="!isLoggedIn" class="login-required-message">로그인을 해야 이용할 수 있습니다</p>
    <main v-else class="plan-page">
        <header class="plan-header">
            <div>
                <p class="eyebrow">STUDY PLANNER</p>
                <h1>플래너 계획</h1>
            </div>
            <!-- 주간 반복 계획과 특정 날짜 계획 사이를 전환합니다. -->
            <div class="view-switch" role="tablist" aria-label="계획 보기">
                <button
                    :class="{ active: view === 'weekly' }"
                    role="tab"
                    :aria-selected="view === 'weekly'"
                    @click="view = 'weekly'; loadPlans()"
                >주별 계획</button>
                <button
                    :class="{ active: view === 'daily' }"
                    role="tab"
                    :aria-selected="view === 'daily'"
                    @click="view = 'daily'; loadPlans()"
                >일별 계획</button>
            </div>
        </header>

        <section class="plan-card" :class="{ 'daily-mode': view === 'daily' }">
            <!-- 일별 보기에서만 날짜를 이동하거나 직접 선택할 수 있습니다. -->
            <div v-if="view === 'daily'" class="period-nav">
                <button class="arrow-button rainbow-btn" aria-label="이전" @click="moveDate(-1)">‹</button>
                <button class="period-title" @click="showDatePicker">
                    {{ view === 'weekly' ? weekLabel : dateLabel }}
                    <span class="calendar-mark">▦</span>
                </button>
                <button class="arrow-button rainbow-btn" aria-label="다음" @click="moveDate(1)">›</button>
                <button class="today-button rainbow-btn" @click="selectedDate = new Date(); loadPlans()">오늘</button>
            </div>

            <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
            <p v-if="loading" class="plan-empty" role="status">계획을 불러오는 중입니다.</p>

            <!-- 주간 보기: 30분 눈금의 시간표에 계획을 시간 막대로 표시합니다. -->
            <template v-else-if="view === 'weekly'">
                <div class="weekly-timetable-scroll">
                    <div class="weekly-timetable" :style="{ '--row-height': ROW_HEIGHT + 'px', '--hour-height': ROW_HEIGHT * 2 + 'px' }">
                        <div class="time-axis" :style="{ height: TRACK_HEIGHT + 'px' }">
                            <span
                                v-for="mark in timeMarks"
                                :key="mark.top"
                                class="time-mark"
                                :class="{ hour: mark.isHour }"
                                :style="{ top: mark.top + 'px' }"
                            >{{ mark.label }}</span>
                        </div>
                        <section
                            v-for="(dayPlans, index) in weeklyByDay"
                            :key="index"
                            class="timetable-day"
                            :class="{ today: index === today.getDay() }"
                            :style="{ height: TRACK_HEIGHT + 'px' }"
                        >
                            <h2>{{ days[index] }}</h2>
                            <article
                                v-for="plan in dayPlans"
                                :key="plan.id"
                                class="weekly-plan-block"
                                :style="planBlockStyle(plan)"
                                :title="`${subjectMap.get(Number(plan.subject_id))?.subject_name || plan.subject_name} · ${timeLabel(plan.start_time)}–${timeLabel(plan.end_time)}`"
                                role="button"
                                tabindex="0"
                                @click="openWeeklyPlanDetails(plan)"
                                @keydown.enter.space.prevent="openWeeklyPlanDetails(plan)"
                            >
                                <strong>{{ subjectMap.get(Number(plan.subject_id))?.subject_name || plan.subject_name }}</strong>
                                <span>{{ timeLabel(plan.start_time) }}–{{ timeLabel(plan.end_time) }}</span>
                            </article>
                        </section>
                    </div>
                </div>
            </template>

            <!-- 일간 보기: 체크박스로 완료 상태를 바꾸고 계획을 삭제할 수 있습니다. -->
            <template v-else>
                <div class="daily-list">
                    <div v-if="!dailyPlans.length" class="daily-empty">
                        <span class="empty-icon">✦</span>
                        <strong>아직 등록된 계획이 없어요</strong>
                        <span>오른쪽 아래 + 버튼을 눌러 오늘의 계획을 추가해보세요.</span>
                    </div>
                    <article
                        v-for="plan in dailyPlans"
                        :key="plan.id"
                        class="daily-item"
                        :class="{ done: plan.isDone }"
                        :style="{
                            '--plan-color': subjectMap.get(Number(plan.subject_id))?.subject_color || 'var(--primary-color)',
                        }"
                    >
                        <input
                            type="checkbox"
                            :checked="Boolean(plan.isDone)"
                            :aria-label="`${plan.subject_name} 완료`"
                            @change="toggleDone(plan)"
                        >
                        <div class="daily-subject">
                            <strong>{{ plan.subject_name }}</strong>
                            <span v-if="plan.detail">{{ plan.detail }}</span>
                        </div>
                        <button
                            type="button"
                            class="daily-edit-button"
                            :aria-label="`${plan.subject_name} 계획 수정`"
                            title="계획 수정"
                            @click="openDailyPlanDetails(plan); isEditingDailyPlan = true"
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                            </svg>
                        </button>
                        <button
                            class="delete-button"
                            aria-label="계획 삭제"
                            @click="confirmDailyPlanDeletion(plan)"
                        >×</button>
                    </article>
                </div>
            </template>

            <!-- 현재 보기 모드에 맞는 계획을 추가하는 모달을 엽니다. -->
            <button class="add-button rainbow-btn" aria-label="계획 추가" @click="openAdd">+</button>
        </section>

        <dialog
            ref="dialog"
            class="plan-dialog"
            @click="$event.target === $event.currentTarget && closeDialog()"
        >
            <form @submit.prevent="savePlan">
                <div class="dialog-heading">
                    <div>
                        <p class="eyebrow">NEW PLAN</p>
                        <h2>{{ view === 'weekly' ? `${days[selectedDate.getDay()]}요일 계획 추가` : '일별 계획 추가' }}</h2>
                    </div>
                    <button
                        type="button"
                        class="dialog-close"
                        aria-label="닫기"
                        @click="closeDialog"
                    >×</button>
                </div>

                <label>
                    과목 선택
                    <select v-model="form.subject_id" required>
                        <option value="" disabled>과목을 선택하세요</option>
                        <option v-for="subject in subjects" :key="subject.id" :value="subject.id">
                            {{ subject.subject_name }}
                        </option>
                    </select>
                </label>
                <label v-if="view === 'weekly'">
                    요일 선택
                    <div class="weekday-selector" role="group" aria-label="반복할 요일 선택">
                        <button
                            v-for="(day, index) in days"
                            :key="day"
                            type="button"
                            class="weekday-button"
                            :class="[
                                { selected: form.days_of_week.includes(index) },
                                index === 0 ? 'sunday' : index === 6 ? 'saturday' : '',
                            ]"
                            :aria-pressed="form.days_of_week.includes(index)"
                            @click="togglePlanDay(index)"
                        >{{ day }}</button>
                    </div>
                </label>
                <div v-if="view === 'weekly'" class="time-fields">
                    <label>시작 시간<input v-model="form.start_time" type="time" required></label>
                    <label>끝 시간<input v-model="form.end_time" type="time" required></label>
                </div>
                <label v-if="view === 'daily'">
                    세부 내용
                    <input
                        v-model="form.detail"
                        type="text"
                        maxlength="100"
                        placeholder="오늘 할 일을 적어주세요"
                    >
                </label>
                <p v-if="view === 'daily'" class="selected-date">{{ dateLabel }}</p>
                <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
                <div class="dialog-actions">
                    <button type="button" class="cancel-button" @click="closeDialog">취소</button>
                    <button class="save-button" :disabled="saving || !subjects.length">
                        {{ saving ? '저장 중…' : '저장' }}
                    </button>
                </div>
            </form>
        </dialog>

        <dialog
            ref="dailyDeleteDialog"
            class="plan-dialog plan-confirm-dialog"
            aria-labelledby="daily-delete-title"
            @click="$event.target === $event.currentTarget && closeDailyDeleteDialog()"
        >
            <h2 id="daily-delete-title">정말 삭제하시겠습니까?</h2>
            <p v-if="selectedDailyPlan" class="delete-plan-description">
                {{ selectedDailyPlan.subject_name }} 계획을 삭제합니다.
            </p>
            <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
            <div class="dialog-actions">
                <button class="delete-plan-button" :disabled="isDeletingDailyPlan" @click="deleteSelectedDailyPlan">
                    {{ isDeletingDailyPlan ? '삭제 중…' : '삭제' }}
                </button>
                <button class="cancel-button" :disabled="isDeletingDailyPlan" @click="closeDailyDeleteDialog">취소</button>
            </div>
        </dialog>

        <dialog
            ref="weeklyDeleteDialog"
            class="plan-dialog plan-confirm-dialog"
            aria-labelledby="weekly-delete-title"
            @click="$event.target === $event.currentTarget && closeWeeklyDeleteDialog()"
        >
            <h2 id="weekly-delete-title">정말 삭제하시겠습니까?</h2>
            <p v-if="selectedWeeklyPlan" class="delete-plan-description">
                {{ subjectMap.get(Number(selectedWeeklyPlan.subject_id))?.subject_name || selectedWeeklyPlan.subject_name }} 계획을 삭제합니다.
            </p>
            <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
            <div class="dialog-actions">
                <button class="delete-plan-button" :disabled="isDeletingPlan" @click="deleteSelectedWeeklyPlan">
                    {{ isDeletingPlan ? '삭제 중…' : '삭제' }}
                </button>
                <button class="cancel-button" :disabled="isDeletingPlan" @click="closeWeeklyDeleteDialog">취소</button>
            </div>
        </dialog>

        <dialog
            ref="dailyDetailDialog"
            class="plan-dialog plan-detail-dialog"
            aria-labelledby="daily-plan-detail-title"
            @click="$event.target === $event.currentTarget && closeDailyPlanDetails()"
        >
            <template v-if="selectedDailyDetail">
                <div class="dialog-heading">
                    <div>
                        <p class="eyebrow">DAILY PLAN</p>
                        <h2 id="daily-plan-detail-title">{{ isEditingDailyPlan ? '계획 수정' : '계획 상세 정보' }}</h2>
                    </div>
                    <div class="dialog-heading-actions">
                        <button
                            v-if="!isEditingDailyPlan"
                            type="button"
                            class="dialog-edit"
                            aria-label="계획 수정"
                            title="계획 수정"
                            @click="isEditingDailyPlan = true; error = ''"
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                            </svg>
                        </button>
                        <button type="button" class="dialog-close" aria-label="닫기" @click="closeDailyPlanDetails">×</button>
                    </div>
                </div>
                <form v-if="isEditingDailyPlan" class="weekly-plan-edit-form" @submit.prevent="saveDailyPlanEdits">
                    <label>
                        과목
                        <select v-model.number="selectedDailyDetail.subject_id" required>
                            <option v-for="subject in subjects" :key="subject.id" :value="Number(subject.id)">
                                {{ subject.subject_name }}
                            </option>
                        </select>
                    </label>
                    <label>
                        세부 내용
                        <input v-model="selectedDailyDetail.detail" type="text" maxlength="100" placeholder="오늘 할 일을 적어주세요">
                    </label>
                    <p class="selected-date">{{ dateLabel }}</p>
                    <div class="dialog-actions">
                        <button type="button" class="cancel-button" :disabled="isSavingDailyPlan" @click="cancelEditingDailyPlan">취소</button>
                        <button type="submit" class="save-button" :disabled="isSavingDailyPlan">
                            {{ isSavingDailyPlan ? '저장 중…' : '저장' }}
                        </button>
                    </div>
                </form>
                <dl v-else class="plan-details">
                    <dt>과목</dt>
                    <dd>
                        <span class="detail-subject-color" :style="{ backgroundColor: subjectMap.get(Number(selectedDailyDetail.subject_id))?.subject_color || '#4365a9' }"></span>
                        {{ subjectMap.get(Number(selectedDailyDetail.subject_id))?.subject_name || selectedDailyDetail.subject_name }}
                    </dd>
                    <dt>날짜</dt>
                    <dd>{{ dateLabel }}</dd>
                    <dt>세부 내용</dt>
                    <dd>{{ selectedDailyDetail.detail || '등록된 세부 내용이 없습니다.' }}</dd>
                </dl>
                <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
                <div v-if="!isEditingDailyPlan" class="dialog-actions">
                    <button type="button" class="cancel-button" @click="closeDailyPlanDetails">닫기</button>
                </div>
            </template>
        </dialog>

        <dialog
            ref="planDetailDialog"
            class="plan-dialog plan-detail-dialog"
            aria-labelledby="plan-detail-title"
            @click="$event.target === $event.currentTarget && closeWeeklyPlanDetails()"
        >
            <template v-if="selectedWeeklyPlan">
                <div class="dialog-heading">
                    <div>
                        <p class="eyebrow">WEEKLY PLAN</p>
                        <h2 id="plan-detail-title">{{ isEditingWeeklyPlan ? '계획 수정' : '계획 상세 정보' }}</h2>
                    </div>
                    <div class="dialog-heading-actions">
                        <button
                            v-if="!isEditingWeeklyPlan"
                            type="button"
                            class="dialog-edit"
                            aria-label="계획 수정"
                            title="계획 수정"
                            @click="startEditingWeeklyPlan"
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                            </svg>
                        </button>
                        <button type="button" class="dialog-close" aria-label="닫기" @click="closeWeeklyPlanDetails">×</button>
                    </div>
                </div>
                <form v-if="isEditingWeeklyPlan" class="weekly-plan-edit-form" @submit.prevent="saveWeeklyPlanEdits">
                    <label>
                        과목
                        <select v-model.number="selectedWeeklyPlan.subject_id" required>
                            <option v-for="subject in subjects" :key="subject.id" :value="Number(subject.id)">
                                {{ subject.subject_name }}
                            </option>
                        </select>
                    </label>
                    <label>
                        요일
                        <select v-model.number="selectedWeeklyPlan.day_of_week" required>
                            <option v-for="(day, index) in days" :key="day" :value="index">{{ day }}요일</option>
                        </select>
                    </label>
                    <div class="time-fields">
                        <label>시작 시간<input v-model="selectedWeeklyPlan.start_time" type="time" required></label>
                        <label>끝 시간<input v-model="selectedWeeklyPlan.end_time" type="time" required></label>
                    </div>
                    <div class="dialog-actions">
                        <button type="button" class="cancel-button" :disabled="isSavingWeeklyPlan" @click="cancelEditingWeeklyPlan">취소</button>
                        <button type="submit" class="save-button" :disabled="isSavingWeeklyPlan">
                            {{ isSavingWeeklyPlan ? '저장 중…' : '저장' }}
                        </button>
                    </div>
                </form>
                <dl v-else class="plan-details">
                    <dt>과목</dt>
                    <dd>
                        <span class="detail-subject-color" :style="{ backgroundColor: subjectMap.get(Number(selectedWeeklyPlan.subject_id))?.subject_color || '#4365a9' }"></span>
                        {{ subjectMap.get(Number(selectedWeeklyPlan.subject_id))?.subject_name || selectedWeeklyPlan.subject_name }}
                    </dd>
                    <dt>요일</dt>
                    <dd>{{ days[Number(selectedWeeklyPlan.day_of_week)] }}요일</dd>
                    <dt>시간</dt>
                    <dd>{{ timeLabel(selectedWeeklyPlan.start_time) }} – {{ timeLabel(selectedWeeklyPlan.end_time) }}</dd>
                </dl>
                <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
                <div v-if="!isEditingWeeklyPlan" class="dialog-actions">
                    <button class="delete-plan-button" :disabled="isDeletingPlan" @click="confirmWeeklyPlanDeletion">
                        삭제
                    </button>
                    <button class="cancel-button" :disabled="isDeletingPlan" @click="closeWeeklyPlanDetails">취소</button>
                </div>
            </template>
        </dialog>
    </main>
</template>

<style scoped>
/* 플래너 페이지의 카드와 입력 요소에만 적용되는 화면 스타일입니다. */
.plan-page {
    max-width: 1120px;
    margin: 0 auto;
    padding: 28px 24px 48px;
    color: var(--text-color);
}

.plan-header {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 24px;
}

.eyebrow {
    margin: 0 0 6px;
    color: var(--primary-color);
    font-size: 11px;
    font-weight: 800;
    letter-spacing: .14em;
}

.plan-header h1 {
    margin: 0;
    font-size: 24px;
    letter-spacing: -.04em;
}

.view-switch {
    display: flex;
    padding: 4px;
    border: 1px solid var(--border-color);
    border-radius: 12px;
    background: var(--surface-color);
}

.view-switch button {
    border: 0;
    border-radius: 9px;
    padding: 9px 16px;
    background: transparent;
    color: var(--muted-color);
    font: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
}

.view-switch button.active {
    background: var(--accent-soft);
    color: var(--primary-color);
    box-shadow: 0 8px 28px var(--ppt-shadow);
}

.view-switch button:hover {
    background: var(--accent-soft);
    color: var(--primary-color);
}

.plan-card {
    position: relative;
    min-height: 510px;
    padding: 22px;
    border: 1px solid var(--border-color);
    border-radius: 18px;
    background: var(--plan-card-surface);
    box-shadow: 0 12px 36px rgba(0, 0, 0, .09);
}

.plan-card.daily-mode {
    box-shadow: none;
    background: var(--plan-card-surface);
}

.period-nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin: 0 auto 24px;
}

.arrow-button {
    width: 36px;
    height: 36px;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: #fff;
    color: var(--primary-color);
    font-size: 25px;
    line-height: 1;
    cursor: pointer;
}

.period-title {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 12px;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: #fff;
    color: var(--primary-color);
    font-size: 18px;
    font-weight: 800;
    cursor: pointer;
}

.period-nav .arrow-button:hover,
.period-nav .period-title:hover,
.period-nav .today-button:hover,
.period-nav .arrow-button:active,
.period-nav .period-title:active,
.period-nav .today-button:active {
    background: var(--accent-soft);
    color: var(--primary-color);
}

.calendar-mark {
    color: var(--primary-color);
    font-size: 17px;
}

.today-button {
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: #fff;
    color: var(--primary-color);
}

/* 테마에 맞는 윤곽선과 기본 버튼 스타일은 공통 규칙에서 적용합니다. */
.arrow-button.rainbow-btn,
.today-button.rainbow-btn {
    box-sizing: border-box;
    padding: 3px;
    border: 1px solid var(--primary-color);
    border-radius: 10px;
    background: #fff;
    color: var(--primary-color);
}

.add-button.rainbow-btn {
    box-sizing: border-box;
    padding: 3px;
    border: 1px solid transparent;
    background: var(--theme-action-gradient);
    color: #fff;
    box-shadow: 0 8px 28px color-mix(in srgb, var(--primary-color) 18%, transparent);
}

.today-button.rainbow-btn {
    min-width: 58px;
    min-height: 40px;
    padding: 6px 14px;
}

.weekly-timetable-scroll {
    max-height: 620px;
    overflow: auto;
    border: 1px solid var(--border-color);
    border-radius: 12px;
}

.weekly-timetable {
    display: grid;
    grid-template-columns: 58px repeat(7, minmax(90px, 1fr));
    min-width: 760px;
    padding-top: 34px;
    background: var(--calendar-surface);
}

.time-axis,
.timetable-day {
    position: relative;
    background-color: transparent;
    background-image:
        repeating-linear-gradient(to bottom, var(--border-color) 0, var(--border-color) 1px, transparent 1px, transparent var(--hour-height)),
        repeating-linear-gradient(to bottom, rgba(225, 234, 252, 0.5) 0, rgba(225, 234, 252, 0.5) 1px, transparent 1px, transparent var(--row-height));
}

.time-axis {
    border-right: 1px solid var(--border-color);
}

.time-mark {
    position: absolute;
    right: 6px;
    transform: translateY(-50%);
    color: var(--muted-color);
    font-size: 10px;
    white-space: nowrap;
}

.time-mark.hour {
    color: var(--muted-color);
    font-weight: 700;
}

.timetable-day {
    border-left: 1px solid var(--border-color);
}

.timetable-day.today {
    background-color: var(--calendar-cell-today);
}

.timetable-day h2 {
    position: sticky;
    z-index: 2;
    top: 0;
    height: 34px;
    margin: -34px 0 0;
    padding-top: 9px;
    background: var(--calendar-surface);
    text-align: center;
    font-size: 13px;
}

.timetable-day:first-of-type h2 {
    color: var(--danger-color);
}

.timetable-day:last-of-type h2 {
    color: var(--primary-color);
}

.weekly-plan-block {
    position: absolute;
    right: 0;
    left: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow: hidden;
    padding: 4px;
    border: 1px solid var(--plan-color);
    border-radius: 5px;
    background: var(--plan-color);
    color: var(--text-color);
    font-size: 10px;
    line-height: 1.2;
}

.weekly-plan-block strong,
.weekly-plan-block span {
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: normal;
}

.weekly-plan-block:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 1px;
}

.delete-button {
    flex: none;
    border: 0;
    background: transparent;
    color: var(--muted-color);
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
}

.delete-button:hover {
    color: var(--danger-color);
}

.daily-list {
    display: grid;
    gap: 10px;
    max-width: 760px;
    margin: 0 auto;
    padding: 8px 0 60px;
    border-radius: 12px;
    background: var(--plan-card-surface);
}

.daily-empty {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 90px 20px;
    color: var(--muted-color);
    text-align: center;
}

.daily-empty strong {
    color: var(--text-color);
    font-size: 17px;
}

.daily-empty > span:last-child {
    font-size: 13px;
}

.empty-icon {
    color: var(--primary-color);
    font-size: 30px;
}

.daily-item {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 15px 16px;
    border: 1px solid var(--border-color);
    border-left: 4px solid var(--plan-color);
    border-radius: 12px;
    background: color-mix(in srgb, var(--plan-color) 16%, var(--surface-color));
}

.daily-item input {
    width: 18px;
    height: 18px;
    accent-color: var(--primary-color);
}

.daily-subject {
    display: grid;
    flex: 1;
    gap: 4px;
    min-width: 0;
}

.daily-edit-button {
    display: grid;
    width: 34px;
    height: 34px;
    flex: none;
    place-items: center;
    border: 1px solid var(--border-color);
    border-radius: 9px;
    background: var(--bg-color);
    color: var(--text-color);
    cursor: pointer;
}

.daily-edit-button svg {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
}

.daily-edit-button:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
}

.daily-subject strong {
    font-size: 14px;
}

.daily-subject span {
    overflow: hidden;
    color: var(--muted-color);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.daily-time {
    color: var(--muted-color);
    font-size: 12px;
    white-space: nowrap;
}

.daily-item.done .daily-subject {
    text-decoration: line-through;
    opacity: .55;
}

.add-button {
    position: absolute;
    z-index: 5;
    right: 24px;
    bottom: 22px;
    width: 52px;
    height: 52px;
    border: 0;
    border-radius: 17px;
    color: #fff;
    font-size: 31px;
    line-height: 1;
    box-shadow: 0 8px 28px var(--ppt-shadow);
    cursor: pointer;
    transition: transform .15s;
}

.add-button:hover {
    transform: translateY(-2px);
}

.plan-error {
    margin: 0 0 14px;
    color: var(--danger-color);
    font-size: 13px;
}

.plan-dialog {
    width: min(440px, calc(100vw - 32px));
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    margin: auto;
    padding: 0;
    border: 1px solid var(--popup-border);
    border-radius: 18px;
    background: var(--popup-surface);
    color: var(--popup-text);
    box-shadow: 0 24px 70px rgba(0, 0, 0, .3);
}

.plan-dialog .eyebrow {
    color: var(--popup-muted);
}

.plan-dialog::backdrop {
    background: var(--popup-backdrop);
    backdrop-filter: blur(3px);
}

.plan-dialog form {
    padding: 24px;
}

.dialog-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    margin-bottom: 24px;
}

.dialog-heading h2 {
    margin: 0;
    font-size: 21px;
}

.dialog-close {
    border: 0;
    background: transparent;
    color: var(--text-color);
    font-size: 26px;
    cursor: pointer;
}

.dialog-heading-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.dialog-edit {
    display: grid;
    width: 36px;
    height: 36px;
    place-items: center;
    border: 1px solid var(--border-color);
    border-radius: 10px;
    background: var(--bg-color);
    color: var(--text-color);
    cursor: pointer;
}

.dialog-edit svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
}

.weekly-plan-edit-form > label {
    display: grid;
    gap: 8px;
    margin-bottom: 18px;
    font-size: 13px;
    font-weight: 700;
}

.weekly-plan-edit-form select,
.weekly-plan-edit-form input {
    box-sizing: border-box;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border: 1px solid var(--popup-border);
    border-radius: 9px;
    background: var(--popup-field-surface);
    color: var(--popup-text);
    font: inherit;
}

.plan-dialog label {
    display: grid;
    gap: 8px;
    margin-bottom: 18px;
    font-size: 13px;
    font-weight: 700;
}

.plan-dialog select,
.plan-dialog input {
    box-sizing: border-box;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border: 1px solid var(--popup-border);
    border-radius: 9px;
    background: var(--popup-field-surface);
    color: var(--popup-text);
    font: inherit;
}

.weekday-selector {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
}

.weekday-button {
    min-width: 0;
    height: 40px;
    padding: 0;
    border: 1px solid var(--border-color);
    border-radius: 10px;
    background: var(--bg-color);
    color: var(--text-color);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
}

.weekday-button.selected {
    border-color: var(--primary-color);
    background: var(--primary-color);
    color: #fff;
}

.weekday-button.sunday {
    color: var(--danger-color);
}

.weekday-button.saturday {
    color: var(--primary-color);
}

.weekday-button.selected.sunday,
.weekday-button.selected.saturday {
    color: #fff;
}

.weekday-button:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
}

.time-fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
}

.selected-date {
    margin: -4px 0 16px;
    color: var(--muted-color);
    font-size: 12px;
}

.dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 22px;
}

.dialog-actions button {
    min-width: 90px;
    height: 40px;
    border-radius: 9px;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
}

.plan-details {
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    gap: 12px 10px;
    margin: 0;
}

.plan-detail-dialog {
    padding: 24px;
}

.plan-confirm-dialog {
    padding: 24px;
}

.plan-confirm-dialog h2 {
    margin: 0;
    font-size: 20px;
}

.delete-plan-description {
    margin: 12px 0 0;
    color: var(--muted-color);
}

.plan-details dt {
    color: var(--muted-color);
    font-weight: 700;
}

.plan-details dd {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
}

.detail-subject-color {
    width: 12px;
    height: 12px;
    flex: none;
    border-radius: 50%;
}

.delete-plan-button {
    border: 0;
    background: var(--danger-color);
    color: #fff;
}

.dialog-actions button:disabled {
    cursor: wait;
    opacity: .6;
}

.cancel-button {
    border: 1px solid var(--border-color);
    background: var(--bg-color);
    color: var(--text-color);
}

.save-button {
    border: 0;
    background: var(--primary-color);
    color: white;
}

.save-button:disabled {
    opacity: .55;
    cursor: not-allowed;
}

@media (max-width: 760px) {
    .plan-page {
        padding: 20px 12px 36px;
    }

    .plan-header {
        align-items: flex-start;
        flex-direction: column;
    }

    .plan-header h1 {
        font-size: 26px;
    }

    .plan-card {
        min-height: 460px;
        padding: 16px 12px;
    }

    .weekly-timetable-scroll {
        max-height: 70vh;
    }

    .weekly-timetable {
        grid-template-columns: 34px repeat(7, minmax(0, 1fr));
        min-width: 0;
    }

    .time-mark {
        right: 3px;
        font-size: 8px;
    }

    .timetable-day h2 {
        font-size: 11px;
    }

    .weekly-plan-block {
        padding: 2px;
        font-size: clamp(6px, 1.6vw, 8px);
        line-height: 1.1;
    }

    .period-nav {
        gap: 8px;
    }

    .period-title {
        font-size: 14px;
    }

    .today-button {
        padding: 8px 10px;
    }

    .daily-item {
        gap: 9px;
        padding: 12px 10px;
    }

    .daily-time {
        font-size: 10px;
    }

    .add-button {
        right: 16px;
        bottom: 16px;
    }
}
</style>
