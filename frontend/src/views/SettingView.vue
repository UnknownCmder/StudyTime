<script setup>
import { onMounted, ref } from 'vue'

const profile = ref({
  displayName: localStorage.getItem('studytime_profile_name') || 'StudyTime 사용자',
  userId: 'study_user',
  email: 'study@example.com',
})

const draftProfileName = ref(profile.value.displayName)
const profileImage = ref(localStorage.getItem('studytime_profile_image') || '')
const draftProfileImage = ref(profileImage.value)
const profileImageError = ref('')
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

const subjects = ref([
  { id: 1, subject_name: '수학', subject_color: '#4365a9' },
  { id: 2, subject_name: '영어', subject_color: '#94b5f5' },
  { id: 3, subject_name: '코딩', subject_color: '#afc6f6' },
])

const subjectForm = ref({
  id: null,
  subject_name: '',
  subject_color: '#4365a9',
})
const subjectError = ref('')
const defaultSubjectId = ref(Number(localStorage.getItem('studytime_default_subject') || 1))

async function loadSubjects() {
  try {
    const response = await fetch('/api/studyRecord/subjects', { credentials: 'include' })
    if (!response.ok) return
    const data = await response.json()
    if (Array.isArray(data) && data.length) subjects.value = data
  } catch {
    // 로그인 서버가 준비되지 않은 개발 단계에서는 기본 예시 과목을 유지합니다.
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
    subject.subject_name === name && subject.id !== subjectForm.value.id,
  )
  if (existing) {
    subjectError.value = '이미 등록된 과목 이름입니다.'
    return
  }

  try {
    if (subjectForm.value.id) {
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
        const index = subjects.value.findIndex(subject => subject.id === subjectForm.value.id)
        if (index >= 0) subjects.value[index] = { ...subjects.value[index], ...data }
      } else if (response.status !== 401) {
        throw new Error(data.message || '과목을 수정하지 못했습니다.')
      } else {
        const index = subjects.value.findIndex(subject => subject.id === subjectForm.value.id)
        if (index >= 0) subjects.value[index] = {
          ...subjects.value[index],
          subject_name: name,
          subject_color: subjectForm.value.subject_color,
        }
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
      } else if (response.status === 401) {
        subjects.value.push({
          id: Date.now(),
          subject_name: name,
          subject_color: subjectForm.value.subject_color,
        })
      } else {
        throw new Error(data.message || '과목을 추가하지 못했습니다.')
      }
    }
    subjectError.value = ''
    closeSubjectDialog()
  } catch (error) {
    subjectError.value = error.message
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
}

async function deleteSubject() {
  const subject = selectedSubjectForDelete.value
  if (!subject) return

  try {
    const response = await fetch(`/api/studyRecord/subjects/${subject.id}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok && response.status !== 401) {
      throw new Error(data.message || '과목을 삭제하지 못했습니다.')
    }

    subjects.value = subjects.value.filter(item => item.id !== subject.id)
    if (defaultSubjectId.value === subject.id) {
      defaultSubjectId.value = subjects.value[0]?.id || null
      localStorage.setItem('studytime_default_subject', String(defaultSubjectId.value || ''))
    }
    closeDeleteSubject()
  } catch (error) {
    subjectError.value = error.message
  }
}

function setDefaultSubject(subjectId) {
  defaultSubjectId.value = subjectId
  localStorage.setItem('studytime_default_subject', String(subjectId))
}

onMounted(loadSubjects)

function openEditProfile() {
  draftProfileName.value = profile.value.displayName
  draftProfileImage.value = profileImage.value
  editProfileDialog.value?.showModal()
}

function closeEditProfile() {
  draftProfileName.value = profile.value.displayName
  draftProfileImage.value = profileImage.value
  profileImageError.value = ''
  editProfileDialog.value?.close()
}

function handleProfileImage(event) {
  const file = event.target.files?.[0]
  if (!file) return

  if (!file.type.startsWith('image/')) {
    profileImageError.value = '이미지 파일만 선택할 수 있습니다.'
    event.target.value = ''
    return
  }

  if (file.size > 2 * 1024 * 1024) {
    profileImageError.value = '프로필 사진은 2MB 이하로 선택해주세요.'
    event.target.value = ''
    return
  }

  const reader = new FileReader()
  reader.onload = () => {
    draftProfileImage.value = String(reader.result)
    profileImageError.value = ''
  }
  reader.onerror = () => {
    profileImageError.value = '이미지를 읽지 못했습니다.'
  }
  reader.readAsDataURL(file)
}

function removeProfileImage() {
  draftProfileImage.value = ''
  profileImageError.value = ''
}

function setTheme(mode) {
  themeMode.value = mode
  document.documentElement.dataset.mode = mode
  localStorage.setItem('studytime_theme', mode)
}

function setAccentTheme(theme) {
  accentTheme.value = theme
  document.documentElement.dataset.accent = theme
  localStorage.setItem('studytime_accent', theme)
}

function saveProfile() {
  const displayName = draftProfileName.value.trim()
  if (!displayName) {
    profileImageError.value = '이름을 입력해주세요.'
    return
  }

  profile.value.displayName = displayName
  localStorage.setItem('studytime_profile_name', displayName)
  profileImage.value = draftProfileImage.value
  if (profileImage.value) {
    localStorage.setItem('studytime_profile_image', profileImage.value)
  } else {
    localStorage.removeItem('studytime_profile_image')
  }
  closeEditProfile()
}
</script>

<template>
  <section class="settings-view" aria-labelledby="settings-title">
    <div class="settings-header">
      <p class="settings-eyebrow">계정 관리</p>
      <h1 id="settings-title">설정</h1>
    </div>

    <section class="settings-section" aria-labelledby="profile-title">
      <div class="section-heading">
        <div>
          <p class="section-label">프로필</p>
          <h2 id="profile-title">내 정보</h2>
        </div>
        <button class="secondary-button" type="button" @click="openEditProfile">수정</button>
      </div>

      <div class="profile-summary">
        <div class="profile-avatar" :class="{ 'has-image': profileImage }">
          <img v-if="profileImage" :src="profileImage" alt="프로필 사진" />
          <span v-else aria-hidden="true">{{ profile.displayName.charAt(0) }}</span>
        </div>
        <dl class="profile-details">
          <div>
            <dt>이름</dt>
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
            <small v-if="defaultSubjectId === subject.id">기본 과목</small>
          </div>
          <button
            class="subject-default"
            type="button"
            :disabled="defaultSubjectId === subject.id"
            @click="setDefaultSubject(subject.id)"
          >
            {{ defaultSubjectId === subject.id ? '사용 중' : '기본 설정' }}
          </button>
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
            <strong>이메일 변경</strong>
            <small>현재 이메일 인증 상태와 변경 주소를 관리합니다.</small>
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
  </section>

  <dialog ref="subjectDialog" class="profile-dialog">
    <form method="dialog" @submit.prevent="saveSubject">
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
        <button class="primary-button" type="submit">저장</button>
      </div>
    </form>
  </dialog>

  <dialog ref="deleteSubjectDialog" class="profile-dialog">
    <form method="dialog" @submit.prevent="deleteSubject">
      <div class="dialog-heading">
        <h2>과목 삭제</h2>
        <button class="icon-button" type="button" aria-label="닫기" @click="closeDeleteSubject">×</button>
      </div>
      <p>“{{ selectedSubjectForDelete?.subject_name }}” 과목을 삭제할까요?</p>
      <p v-if="subjectError" class="form-error" role="alert">{{ subjectError }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="closeDeleteSubject">취소</button>
        <button class="primary-button danger-button" type="submit">삭제</button>
      </div>
    </form>
  </dialog>

  <dialog ref="editProfileDialog" class="profile-dialog">
    <form method="dialog" @submit.prevent="saveProfile">
      <div class="dialog-heading">
        <h2>프로필 수정</h2>
        <button class="icon-button" type="button" aria-label="닫기" @click="closeEditProfile">×</button>
      </div>

      <div class="profile-image-editor">
        <div class="profile-avatar dialog-avatar" :class="{ 'has-image': draftProfileImage }">
          <img v-if="draftProfileImage" :src="draftProfileImage" alt="선택한 프로필 사진 미리보기" />
          <span v-else aria-hidden="true">{{ profile.displayName.charAt(0) }}</span>
        </div>
        <div class="profile-image-actions">
          <label class="secondary-button file-button">
            사진 선택
            <input type="file" accept="image/*" @change="handleProfileImage" />
          </label>
          <button v-if="draftProfileImage" class="text-button" type="button" @click="removeProfileImage">사진 제거</button>
        </div>
      </div>

      <p v-if="profileImageError" class="form-error" role="alert">{{ profileImageError }}</p>

      <label class="field">
        <span>이름</span>
        <input v-model="draftProfileName" type="text" maxlength="20" />
      </label>

      <label class="field">
        <span>아이디</span>
        <input :value="profile.userId" type="text" disabled />
      </label>

      <div class="dialog-actions">
        <button class="secondary-button" type="button" @click="closeEditProfile">취소</button>
        <button class="primary-button" type="submit">저장</button>
      </div>
    </form>
  </dialog>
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

.profile-avatar.has-image {
  overflow: hidden;
  background: var(--bg-color);
}

.profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile-image-editor {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 16px;
}

.dialog-avatar {
  width: 72px;
  height: 72px;
  flex: 0 0 72px;
  font-size: 26px;
}

.profile-image-actions {
  display: grid;
  justify-items: start;
  gap: 8px;
}

.file-button {
  position: relative;
  overflow: hidden;
  cursor: pointer;
}

.file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.text-button {
  border: 0;
  padding: 4px 0;
  background: transparent;
  color: var(--danger-color);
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
  grid-template-columns: 14px minmax(120px, 1fr) auto 52px 52px;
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

.subject-name small {
  color: var(--primary-color);
  font-size: 11px;
  font-weight: 700;
}

.profile-dialog .subject-name small {
  color: var(--popup-muted);
}


.subject-default,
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

.subject-default:disabled {
  cursor: default;
  opacity: 0.68;
}

.icon-action:hover,
.subject-default:not(:disabled):hover {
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

  .theme-picker {
    grid-template-columns: 1fr;
  }

  .subject-row {
    grid-template-columns: 14px minmax(100px, 1fr) auto;
  }

  .subject-row .subject-default {
    grid-column: 2;
    justify-self: start;
  }

  .subject-row .icon-action {
    grid-row: 1;
  }
}
</style>
