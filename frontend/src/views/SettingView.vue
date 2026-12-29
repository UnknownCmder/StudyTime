<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { useAuth } from '../composables/useAuth'

const { isLoggedIn, fetchLoginStatus, requestEmailVerification, verifyEmail } = useAuth()
const isAuthLoading = ref(true)
const settingsError = ref('')
const profile = ref({
  displayName: '',
  userId: '',
  email: '',
})

const draftProfileName = ref(profile.value.displayName)
const draftUserId = ref(profile.value.userId)
const profileError = ref('')
const newEmail = ref('')
const emailCode = ref('')
const emailCodeSent = ref(false)
const isSendingEmailCode = ref(false)
const isChangingEmail = ref(false)
const emailChangeError = ref('')
const emailChangeMessage = ref('')
const themeMode = ref(localStorage.getItem('studytime_theme') === 'dark' ? 'dark' : 'light')
const accentThemes = [
  { id: 'blue', label: '파랑' },
  { id: 'green', label: '초록' },
  { id: 'purple', label: '보라' },
  { id: 'orange', label: '주황' },
  { id: 'red', label: '빨강' },
]
const accentTheme = ref(accentThemes.some(theme => theme.id === localStorage.getItem('studytime_accent'))
  ? localStorage.getItem('studytime_accent')
  : 'blue')

const editProfileDialog = ref(null)
const subjectDialog = ref(null)
const deleteSubjectDialog = ref(null)
const isDeletingSubject = ref(false)
const isSavingSubject = ref(false)

const subjects = ref([])

const subjectForm = ref({
  id: null,
  subject_name: '',
  subject_color: '#4365a9',
})
const subjectError = ref('')

async function loadSubjects() {
  const response = await fetch('/api/studyRecord/subjects', { credentials: 'include' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || '과목을 불러오지 못했습니다.')
  subjects.value = Array.isArray(data) ? data : []
}

async function loadSettings() {
  isAuthLoading.value = true
  settingsError.value = ''
  try {
    if (!await fetchLoginStatus()) return

    const response = await fetch('/api/settings', { credentials: 'include' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      if (response.status === 401) isLoggedIn.value = false
      throw new Error(data.message || '설정을 불러오지 못했습니다.')
    }

    profile.value = {
      displayName: data.nickname || data.user_text_id,
      userId: data.user_text_id,
      email: data.email,
    }
    draftProfileName.value = profile.value.displayName
    draftUserId.value = profile.value.userId
    themeMode.value = data.dark_mode ? 'dark' : 'light'
    const colorIndex = Number(data.theme_color)
    accentTheme.value = accentThemes[colorIndex]?.id || 'blue'
    document.documentElement.dataset.mode = themeMode.value
    document.documentElement.dataset.accent = accentTheme.value
    localStorage.setItem('studytime_theme', themeMode.value)
    localStorage.setItem('studytime_accent', accentTheme.value)
    await loadSubjects()
  } catch (error) {
    settingsError.value = error.message || '설정을 불러오지 못했습니다.'
  } finally {
    isAuthLoading.value = false
  }
}

watch(newEmail, () => {
  emailCode.value = ''
  emailCodeSent.value = false
  emailChangeError.value = ''
  emailChangeMessage.value = ''
})

async function sendEmailChangeCode() {
  const email = newEmail.value.trim().toLowerCase()
  if (!email) {
    emailChangeError.value = '변경할 이메일 주소를 입력해주세요.'
    return
  }

  newEmail.value = email
  emailChangeError.value = ''
  emailChangeMessage.value = ''
  isSendingEmailCode.value = true
  try {
    await requestEmailVerification(email)
    emailCodeSent.value = true
    emailChangeMessage.value = '인증 코드를 보냈습니다. 10분 안에 입력해주세요.'
  } catch (error) {
    emailChangeError.value = error.message || '인증 코드를 보내지 못했습니다.'
  } finally {
    isSendingEmailCode.value = false
  }
}

async function verifyAndChangeEmail() {
  const email = newEmail.value.trim().toLowerCase()
  const code = emailCode.value.trim()
  if (!emailCodeSent.value || !/^\d{6}$/.test(code)) {
    emailChangeError.value = '이메일로 받은 6자리 인증 코드를 입력해주세요.'
    return
  }

  emailChangeError.value = ''
  emailChangeMessage.value = ''
  isChangingEmail.value = true
  try {
    await verifyEmail(email, code)
    const response = await fetch('/api/settings/email', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.message || '이메일을 변경하지 못했습니다.')

    profile.value.email = data.email
    newEmail.value = ''
    emailCode.value = ''
    emailCodeSent.value = false
    await nextTick()
    emailChangeMessage.value = '이메일 주소가 변경되었습니다.'
  } catch (error) {
    emailChangeError.value = error.message || '이메일을 변경하지 못했습니다.'
  } finally {
    isChangingEmail.value = false
  }
}

function openAddSubject() {
  subjectError.value = ''
  subjectForm.value = { id: null, subject_name: '', subject_color: '#4365a9' }
  subjectDialog.value?.showModal()
}

function openEditSubject(subject) {
  subjectError.value = ''
  subjectForm.value = {
    id: subject.id,
    subject_name: subject.subject_name,
    subject_color: subject.subject_color,
  }
  subjectDialog.value?.showModal()
}

function closeSubjectDialog() {
  subjectDialog.value?.close()
}

async function saveSubject() {
  if (isSavingSubject.value) return
  const name = subjectForm.value.subject_name.trim()
  if (!name) {
    subjectError.value = '과목 이름을 입력해주세요.'
    return
  }
  if (name.length > 20) {
    subjectError.value = '과목 이름은 20자 이하로 입력해주세요.'
    return
  }

  const existing = subjects.value.find(subject =>
    subject.subject_name === name && String(subject.id) !== String(subjectForm.value.id),
  )
  if (existing) {
    subjectError.value = '이미 등록된 과목 이름입니다.'
    return
  }

  isSavingSubject.value = true
  subjectError.value = ''
  try {
    if (subjectForm.value.id) {
      const subjectId = subjectForm.value.id
      const response = await fetch(`/api/studyRecord/subjects/${subjectForm.value.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subject_name: name,
          subject_color: subjectForm.value.subject_color,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.ok) {
        const index = subjects.value.findIndex(subject => String(subject.id) === String(subjectId))
        if (index >= 0) subjects.value[index] = { ...subjects.value[index], ...data }
        else subjects.value.push(data)
      } else {
        throw new Error(data.message || '과목을 수정하지 못했습니다.')
      }
    } else {
      const response = await fetch('/api/studyRecord/subjects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subject_name: name,
          subject_color: subjectForm.value.subject_color,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.ok) {
        subjects.value.push(data)
      } else {
        throw new Error(data.message || '과목을 추가하지 못했습니다.')
      }
    }
    subjectError.value = ''
    closeSubjectDialog()
  } catch (error) {
    subjectError.value = error.message
  } finally {
    isSavingSubject.value = false
  }
}

const selectedSubjectForDelete = ref(null)

function openDeleteSubject(subject) {
  selectedSubjectForDelete.value = subject
  deleteSubjectDialog.value?.showModal()
}

function closeDeleteSubject() {
  deleteSubjectDialog.value?.close()
  selectedSubjectForDelete.value = null
  subjectError.value = ''
}

async function deleteSubject() {
  const subject = selectedSubjectForDelete.value
  if (!subject || isDeletingSubject.value) return

  isDeletingSubject.value = true
  try {
    const response = await fetch(`/api/studyRecord/subjects/${subject.id}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(data.message || '과목을 삭제하지 못했습니다.')
    }

    subjects.value = subjects.value.filter(item => item.id !== subject.id)
    closeDeleteSubject()
  } catch (error) {
    subjectError.value = error.message
  } finally {
    isDeletingSubject.value = false
  }
}

onMounted(loadSettings)

function openEditProfile() {
  draftProfileName.value = profile.value.displayName
  draftUserId.value = profile.value.userId
  newEmail.value = ''
  emailCode.value = ''
  emailCodeSent.value = false
  emailChangeError.value = ''
  emailChangeMessage.value = ''
  editProfileDialog.value?.showModal()
}

function closeEditProfile() {
  draftProfileName.value = profile.value.displayName
  draftUserId.value = profile.value.userId
  profileError.value = ''
  newEmail.value = ''
  emailCode.value = ''
  emailCodeSent.value = false
  emailChangeError.value = ''
  emailChangeMessage.value = ''
  editProfileDialog.value?.close()
}

async function saveAppearance() {
  const response = await fetch('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      dark_mode: themeMode.value === 'dark',
      theme_color: accentThemes.findIndex(theme => theme.id === accentTheme.value),
    }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || '화면 설정을 저장하지 못했습니다.')
}

async function setTheme(mode) {
  const previousMode = themeMode.value
  themeMode.value = mode
  document.documentElement.dataset.mode = mode
  try {
    await saveAppearance()
    localStorage.setItem('studytime_theme', mode)
    settingsError.value = ''
  } catch (error) {
    themeMode.value = previousMode
    document.documentElement.dataset.mode = previousMode
    settingsError.value = error.message
  }
}

async function setAccentTheme(theme) {
  const previousTheme = accentTheme.value
  accentTheme.value = theme
  document.documentElement.dataset.accent = theme
  try {
    await saveAppearance()
    localStorage.setItem('studytime_accent', theme)
    settingsError.value = ''
  } catch (error) {
    accentTheme.value = previousTheme
    document.documentElement.dataset.accent = previousTheme
    settingsError.value = error.message
  }
}

async function saveProfile() {
  const displayName = draftProfileName.value.trim()
  const userId = draftUserId.value.trim()
  if (!displayName) {
    profileError.value = '닉네임을 입력해주세요.'
    return
  }
  if (!/^[A-Za-z0-9_]{1,20}$/.test(userId)) {
    profileError.value = '아이디는 1자 이상 20자 이하이며, 영문자·숫자·밑줄(_)만 사용할 수 있습니다.'
    return
  }

  try {
    const response = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ nickname: displayName, user_text_id: userId }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.message || '프로필을 저장하지 못했습니다.')

    profile.value.displayName = data.nickname || data.user_text_id
    profile.value.userId = data.user_text_id
    draftUserId.value = data.user_text_id
    localStorage.setItem('studytime_profile_name', profile.value.displayName)
    settingsError.value = ''
    closeEditProfile()
  } catch (error) {
    profileError.value = error.message || '프로필을 저장하지 못했습니다.'
  }
}
</script>

<template>
  <section class="settings-view" aria-labelledby="settings-title">
    <div class="settings-header">
      <p class="settings-eyebrow">계정 관리</p>
      <h1 id="settings-title">설정</h1>
    </div>

    <p v-if="isAuthLoading" class="login-required-message" role="status">로그인 상태를 확인하고 있습니다.</p>
    <div v-else-if="!isLoggedIn" class="login-required-message" role="alert">
      <p>설정을 보려면 로그인이 필요합니다.</p>
      <a class="primary-button" href="/signin">로그인하기</a>
    </div>

    <template v-else>
      <p v-if="settingsError" class="form-error" role="alert">{{ settingsError }}</p>

    <section class="settings-section" aria-labelledby="profile-title">
      <div class="section-heading">
        <div>
          <p class="section-label">프로필</p>
          <h2 id="profile-title">내 정보</h2>
        </div>
        <button class="secondary-button" type="button" @click="openEditProfile">수정</button>
      </div>

      <div class="profile-summary">
        <div class="profile-avatar">
          <span aria-hidden="true">{{ profile.displayName.charAt(0) }}</span>
        </div>
        <dl class="profile-details">
          <div>
            <dt>닉네임</dt>
            <dd>{{ profile.displayName }}</dd>
          </div>
          <div>
            <dt>아이디</dt>
            <dd>{{ profile.userId }}</dd>
          </div>
          <div>
            <dt>이메일</dt>
            <dd>{{ profile.email }}</dd>
          </div>
        </dl>
      </div>

    </section>

    <section class="settings-section" aria-labelledby="theme-title">
      <div class="section-heading">
        <div>
          <p class="section-label">테마 및 화면</p>
          <h2 id="theme-title">화면 모드</h2>
        </div>
      </div>

      <div class="theme-picker" role="radiogroup" aria-label="화면 모드">
        <button
          type="button"
          role="radio"
          :aria-checked="themeMode === 'dark'"
          :class="{ active: themeMode === 'dark' }"
          @click="setTheme('dark')"
        >
          <span class="theme-preview dark-preview" aria-hidden="true">
            <span></span>
            <span></span>
          </span>
          <strong>다크 모드</strong>
        </button>

        <button
          type="button"
          role="radio"
          :aria-checked="themeMode === 'light'"
          :class="{ active: themeMode === 'light' }"
          @click="setTheme('light')"
        >
          <span class="theme-preview light-preview" aria-hidden="true">
            <span></span>
            <span></span>
          </span>
          <strong>라이트 모드</strong>
        </button>
      </div>

      <div class="accent-picker-wrap">
        <h3>강조 색상</h3>
        <div class="accent-picker" role="radiogroup" aria-label="강조 색상">
          <button
            v-for="theme in accentThemes"
            :key="theme.id"
            type="button"
            role="radio"
            :aria-label="`${theme.label} 테마`"
            :aria-checked="accentTheme === theme.id"
            :class="['accent-swatch', `accent-${theme.id}`, { active: accentTheme === theme.id }]"
            @click="setAccentTheme(theme.id)"
          >
            <span aria-hidden="true"></span>
            <small>{{ theme.label }}</small>
          </button>
        </div>
      </div>
    </section>

    <section class="settings-section" aria-labelledby="subject-title">
      <div class="section-heading">
        <div>
          <p class="section-label">과목 관리</p>
          <h2 id="subject-title">학습 과목</h2>
        </div>
        <button class="primary-button" type="button" @click="openAddSubject">과목 추가</button>
      </div>

      <div v-if="subjects.length" class="subject-list">
        <div v-for="subject in subjects" :key="subject.id" class="subject-row">
          <span class="subject-color" :style="{ backgroundColor: subject.subject_color }" aria-hidden="true"></span>
          <div class="subject-name">
            <strong>{{ subject.subject_name }}</strong>
          </div>
          <button class="icon-action" type="button" aria-label="과목 수정" @click="openEditSubject(subject)">편집</button>
          <button class="icon-action danger-action" type="button" aria-label="과목 삭제" @click="openDeleteSubject(subject)">삭제</button>
        </div>
      </div>
      <p v-else class="empty-state">등록된 과목이 없습니다.</p>
    </section>

    <section class="settings-section" aria-labelledby="account-title">
      <div class="section-heading">
        <div>
          <p class="section-label">계정 설정</p>
          <h2 id="account-title">보안 및 계정</h2>
        </div>
      </div>

      <div class="account-list">
        <button class="account-row" type="button">
          <span>
            <strong>비밀번호 변경</strong>
            <small>계정 비밀번호를 새로 설정합니다.</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>

        <button class="account-row" type="button">
          <span>
            <strong>로그아웃</strong>
            <small>이 기기에서 로그인 상태를 종료합니다.</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>

        <button class="account-row danger-row" type="button">
          <span>
            <strong>회원 탈퇴</strong>
            <small>계정과 모든 학습 기록을 삭제합니다.</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </section>

  <dialog ref="subjectDialog" class="profile-dialog">
    <form @submit.prevent="saveSubject">
      <div class="dialog-heading">
        <h2>{{ subjectForm.id ? '과목 수정' : '과목 추가' }}</h2>
        <button class="icon-button" type="button" aria-label="닫기" @click="closeSubjectDialog">×</button>
      </div>

      <label class="field">
        <span>과목 이름</span>
        <input v-model="subjectForm.subject_name" type="text" maxlength="20" placeholder="예: 수학" />
      </label>

      <label class="field">
        <span>과목 색상</span>
        <input v-model="subjectForm.subject_color" type="color" />
      </label>

      <p v-if="subjectError" class="form-error" role="alert">{{ subjectError }}</p>

      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="closeSubjectDialog">취소</button>
        <button class="primary-button" type="submit" :disabled="isSavingSubject">
          {{ isSavingSubject ? '저장 중...' : '저장' }}
        </button>
      </div>
    </form>
  </dialog>

  <dialog ref="deleteSubjectDialog" class="profile-dialog">
    <form>
      <div class="dialog-heading">
        <h2>과목 삭제</h2>
        <button class="icon-button" type="button" aria-label="닫기" @click="closeDeleteSubject">×</button>
      </div>
      <p>“{{ selectedSubjectForDelete?.subject_name }}” 과목을 삭제할까요?</p>
      <p class="delete-warning">이 과목을 사용한 공부 기록과 계획도 함께 삭제됩니다.</p>
      <p v-if="subjectError" class="form-error" role="alert">{{ subjectError }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="closeDeleteSubject">취소</button>
        <button class="primary-button danger-button" type="button" :disabled="isDeletingSubject" @click="deleteSubject">
          {{ isDeletingSubject ? '삭제 중...' : '삭제' }}
        </button>
      </div>
    </form>
  </dialog>

  <dialog ref="editProfileDialog" class="profile-dialog">
    <form method="dialog" @submit.prevent="saveProfile">
      <div class="dialog-heading">
        <h2>프로필 수정</h2>
        <button class="icon-button" type="button" aria-label="닫기" @click="closeEditProfile">×</button>
      </div>

      <p v-if="profileError" class="form-error" role="alert">{{ profileError }}</p>

      <div class="email-change">
        <label for="new-profile-email">이메일 주소</label>
        <div class="email-change-row">
          <input
            id="new-profile-email"
            v-model.trim="newEmail"
            type="email"
            autocomplete="email"
            :placeholder="profile.email"
          />
          <button
            class="secondary-button"
            type="button"
            :disabled="isSendingEmailCode || !newEmail.trim()"
            @click="sendEmailChangeCode"
          >
            {{ isSendingEmailCode ? '발송 중...' : emailCodeSent ? '인증 코드 재발송' : '인증 코드 받기' }}
          </button>
        </div>

        <div v-if="emailCodeSent" class="email-change-row email-code-row">
          <input
            v-model.trim="emailCode"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            placeholder="6자리 인증 코드"
          />
          <button
            class="primary-button"
            type="button"
            :disabled="isChangingEmail || emailCode.length !== 6"
            @click="verifyAndChangeEmail"
          >
            {{ isChangingEmail ? '인증 중...' : '인증하고 변경' }}
          </button>
        </div>
        <p v-if="emailChangeError" class="form-error" role="alert">{{ emailChangeError }}</p>
        <p v-if="emailChangeMessage" class="email-change-message" role="status">{{ emailChangeMessage }}</p>
      </div>

      <label class="field">
        <span>닉네임</span>
        <input v-model="draftProfileName" type="text" maxlength="20" required />
      </label>

      <label class="field">
        <span>아이디</span>
        <input
          v-model.trim="draftUserId"
          type="text"
          autocomplete="username"
          maxlength="20"
          pattern="[A-Za-z0-9_]{1,20}"
          title="영문자, 숫자, 밑줄(_)만 사용할 수 있습니다."
          required
        />
        <small class="field-hint">영문자, 숫자, 밑줄(_)만 사용할 수 있습니다.</small>
      </label>

      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="closeEditProfile">취소</button>
        <button class="primary-button" type="submit">저장</button>
      </div>
    </form>
  </dialog>
    </template>
  </section>
</template>

<style scoped>
.settings-view {
  max-width: 860px;
  margin: 0 auto;
  padding-bottom: 32px;
}

.settings-header {
  margin-bottom: 18px;
}

.settings-header h1 {
  margin: 2px 0 0;
  font-size: 24px;
}

.settings-eyebrow,
.section-label {
  margin: 0;
  color: var(--muted-color);
  font-size: 12px;
  font-weight: 700;
}

.settings-section {
  margin-top: 12px;
  padding: 20px;
  border: 1px solid var(--border-color);
  border-radius: 20px;
  background: var(--surface-color);
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-heading h2,
.dialog-heading h2 {
  margin: 3px 0 0;
  font-size: 18px;
}

.profile-summary {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  gap: 20px;
}

.profile-avatar {
  display: grid;
  width: 88px;
  height: 88px;
  place-items: center;
  border: 1px solid color-mix(in srgb, var(--primary-color) 60%, transparent);
  border-radius: 50%;
  background: color-mix(in srgb, var(--primary-color) 18%, var(--surface-color));
  color: var(--text-color);
  font-size: 34px;
  font-weight: 800;
}

.profile-details {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
}

.profile-details div {
  min-width: 0;
  padding: 12px;
  border-radius: 6px;
  background: var(--surface-soft);
}

.profile-details dt {
  margin-bottom: 5px;
  color: var(--muted-color);
  font-size: 12px;
}

.profile-details dd {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 700;
}

.email-change {
  display: grid;
  gap: 8px;
  margin-top: 18px;
}

.email-change > label {
  font-size: 13px;
  font-weight: 700;
}

.email-change-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}

.email-change-row input {
  min-width: 0;
  border: 1px solid color-mix(in srgb, var(--text-color) 24%, transparent);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--bg-color);
  color: var(--text-color);
  font: inherit;
}

.email-change-row input::placeholder {
  color: var(--muted-color);
  opacity: 1;
}

.email-change-message {
  margin: 0;
  color: var(--primary-color);
  font-size: 13px;
}

.account-list {
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--text-color) 14%, transparent);
  border-radius: 8px;
}

.account-row {
  display: flex;
  width: 100%;
  min-height: 68px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--text-color) 12%, transparent);
  border-radius: 0;
  padding: 12px 16px;
  background: transparent;
  color: var(--text-color);
  text-align: left;
  cursor: pointer;
}

.account-row:last-child {
  border-bottom: 0;
}

.account-row:hover {
  background: var(--bg-color);
}

.account-row span:first-child {
  display: grid;
  gap: 4px;
}

.account-row strong {
  font-size: 14px;
}

.account-row small {
  color: var(--muted-color);
  font-size: 12px;
}

.account-row > span:last-child {
  font-size: 24px;
}

.danger-row strong,
.danger-row > span:last-child {
  color: var(--danger-color);
}

.secondary-button,
.primary-button,
.icon-button {
  border: 1px solid color-mix(in srgb, var(--text-color) 18%, transparent);
  border-radius: 6px;
  padding: 9px 14px;
  background: var(--surface-color);
  color: var(--text-color);
  font: inherit;
  cursor: pointer;
}

.primary-button {
  border-color: var(--primary-color);
  background: var(--primary-color);
  color: white;
}

.profile-dialog {
  width: min(480px, calc(100vw - 32px));
  border: 1px solid var(--popup-border);
  border-radius: 8px;
  padding: 20px;
  background: var(--popup-surface);
  color: var(--popup-text);
}

.profile-dialog .profile-avatar {
  border-color: var(--popup-border);
  background: var(--surface-soft);
}

.profile-dialog::backdrop {
  background: var(--popup-backdrop);
}

.delete-warning {
  color: var(--danger-color);
  font-size: 13px;
}

.dialog-heading,
.dialog-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.icon-button {
  width: 36px;
  height: 36px;
  padding: 0;
  font-size: 22px;
}

.field {
  display: grid;
  gap: 7px;
  margin-top: 16px;
  font-size: 13px;
  font-weight: 700;
}

.field-hint {
  color: var(--muted-color);
  font-size: 12px;
  font-weight: 400;
}

.field input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--popup-border);
  border-radius: 6px;
  padding: 10px 12px;
  background: var(--popup-field-surface);
  color: var(--popup-text);
  font: inherit;
}

.field input:disabled {
  opacity: 0.65;
}

.dialog-actions {
  justify-content: flex-end;
  margin-top: 20px;
}

.subject-list {
  overflow: hidden;
  border: 1px solid var(--popup-border);
  border-radius: 8px;
}

.subject-row {
  display: grid;
  grid-template-columns: 14px minmax(120px, 1fr) 52px 52px;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--popup-border);
}

.subject-row:last-child {
  border-bottom: 0;
}

.subject-color {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}

.subject-name {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.subject-name strong {
  overflow-wrap: anywhere;
  font-size: 14px;
}

.icon-action {
  min-height: 36px;
  border: 1px solid color-mix(in srgb, var(--text-color) 16%, transparent);
  border-radius: 6px;
  padding: 7px 9px;
  background: transparent;
  color: var(--text-color);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.icon-action:hover {
  background: var(--bg-color);
}

.danger-action {
  color: var(--danger-color);
}

.danger-button {
  border-color: var(--danger-color);
  background: var(--danger-color);
}

.form-error {
  margin: 12px 0 0;
  color: var(--danger-color);
  font-size: 13px;
}

.empty-state {
  margin: 0;
  color: var(--muted-color);
}

.field input[type='color'] {
  width: 72px;
  height: 44px;
  padding: 4px;
  cursor: pointer;
}

.theme-picker {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.theme-picker button {
  display: grid;
  gap: 10px;
  justify-items: start;
  border: 1px solid color-mix(in srgb, var(--text-color) 16%, transparent);
  border-radius: 8px;
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  padding: 12px;
  background: var(--bg-color);
  color: var(--text-color);
  cursor: pointer;
}

.theme-picker button.active {
  border: 2px solid var(--primary-color);
  padding: 11px;
}

.theme-picker button strong {
  font-size: 13px;
}

.theme-preview {
  display: grid;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  height: 70px;
  overflow: hidden;
  grid-template-columns: minmax(54px, 28%) minmax(0, 1fr);
  grid-template-rows: 20px 1fr;
  gap: 5px;
  border: 1px solid color-mix(in srgb, var(--text-color) 16%, transparent);
  border-radius: 6px;
  padding: 6px;
}

.theme-preview span:first-child {
  grid-row: 1 / 3;
  border-radius: 3px;
}

.theme-preview span:last-child {
  grid-column: 2;
  grid-row: 1 / 3;
  border-radius: 3px;
  margin-top: 0;
}

.dark-preview {
  background: #171c26;
}

.dark-preview span {
  background: rgba(245, 248, 255, .12);
}

.dark-preview span:last-child {
  background: rgba(225, 234, 252, .2);
}

.light-preview {
  background: #ffffff;
}

.light-preview span {
  background: #e1eafc;
}

.light-preview span:last-child {
  background: #f5f8ff;
}

@media (max-width: 640px) {
  .profile-summary {
    grid-template-columns: 72px minmax(0, 1fr);
  }

  .profile-avatar {
    width: 72px;
    height: 72px;
  }

  .profile-details {
    grid-template-columns: 1fr;
  }

  .email-change-row {
    grid-template-columns: 1fr;
  }

  .theme-picker {
    grid-template-columns: 1fr;
  }

  .subject-row {
    grid-template-columns: 14px minmax(100px, 1fr) auto;
  }

  .subject-row .icon-action {
    grid-row: 1;
  }
}
</style>
