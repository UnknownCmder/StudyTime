<script setup>
import { onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useAuth } from './composables/useAuth'
import { isStudyDemo } from './utils/studyDemo'
// [DB 전환] 이 파일의 메뉴·세션·로그인 버튼을 아래 안내대로 교체한 뒤 위 import 한 줄을 삭제합니다.

const sidebarList = [
    { name: '홈', path: '/' },
    { name: '스탑워치', path: '/stopwatch' },
    { name: '공부기록', path: '/record' },
    { name: '공부통계', path: '/stats' },
    { name: '공부계획', path: '/plan' },
    { name: '설정', path: '/setting' },
]

const isSidebarOpen = ref(true)
// DB 없이 작동하는 예시 모드에서는 배열로 확인할 수 있는 두 화면만 메뉴에 표시합니다.
const visibleMenu = isStudyDemo ? sidebarList.filter(item => ['홈', '공부통계', '설정'].includes(item.name)) : sidebarList
// [DB 전환] 위 visibleMenu 선언을 다음 줄로 교체합니다.
// const visibleMenu = sidebarList // 서버 모드에서는 전체 메뉴를 사이드바에 표시합니다.
const sidebarRef = ref(null)
const router = useRouter()
const { isLoggedIn, isLoginLoading, fetchLoginStatus, logout } = useAuth()

function toggleSidebar() {
  // 현재 화면 너비 확인
    const isMobile = window.innerWidth <= 768;

    if (isMobile) {
        // 모바일: 'mobile-open' 클래스를 토글하여 메뉴를 보여주거나 숨김
        sidebarRef.value?.classList.toggle('mobile-open');
    } else {
        // 데스크탑: 'closed' 클래스를 토글하여 메뉴를 옆으로 밀어넣거나 뺌
        isSidebarOpen.value = !isSidebarOpen.value;
    }
}

function closeMobileSidebar() {
    if (window.innerWidth <= 768) sidebarRef.value?.classList.remove('mobile-open')
}

async function handleAuthButtonClick() {
    if (!isLoggedIn.value) {
        router.push('/signin')
        return
    }

    try {
        const isLoggedOut = await logout()

        if (isLoggedOut) {
            router.push('/')
        }
    } catch (error) {
        console.error('로그아웃 실패:', error)
    }
}

// 배열 예시에서는 인증 서버에 접속할 필요가 없습니다.
if (!isStudyDemo) onMounted(fetchLoginStatus)
// [DB 전환] 위 조건문을 다음 줄로 교체하면 앱 시작 시 로그인 세션을 확인합니다.
// onMounted(fetchLoginStatus)
</script>

<template>
    <div class="app">
    <header class="header">
        <div class="header-content">
        <button id="btnSidebar" class="btn-sidebar" @click="toggleSidebar">
            ☰ </button>
        <h1 class="logo">StudyTime</h1>
        </div>
        <button v-if="!isStudyDemo" id="btnLogin" type="button" :disabled="isLoginLoading" @click="handleAuthButtonClick">
            <!-- [DB 전환] 위 button 시작 태그만 다음 줄로 교체합니다.
            <button id="btnLogin" type="button" :disabled="isLoginLoading" @click="handleAuthButtonClick">
            -->
            {{ isLoggedIn ? '로그아웃' : '로그인' }}
        </button>
    </header>

    <nav id="sidebar" ref="sidebarRef" class="sidebar" :class="{ closed: !isSidebarOpen }">
        <ul class="menu-list">
        <li v-for="site in visibleMenu" :key="site.name">
            <RouterLink :to="site.path" @click="closeMobileSidebar">{{ site.name }}</RouterLink>
        </li>
        </ul>
    </nav>

    <main class="main-content">
        <RouterView />
    </main>
    </div>
</template>

<style scoped>
/* 기본 초기화 */
.app {
    width: 100vw;
    height: 100vh;
    max-width: none;
    margin: 0;
    padding: 0;
    box-sizing: border-box;
    color: var(--text-color);
    font-family: inherit;
  overflow: hidden; /* 스크롤바 관리 */

    display: grid;
    grid-template-columns: 250px 1fr;
    grid-template-rows: 60px 1fr;
    transition: grid-template-columns 0.3s ease;
}

/* --- 상단 헤더 스타일 --- */
.header {
    grid-column: 1 / -1;
    grid-row: 1 / 2;

    display: flex;
    background-color: var(--sidebar-surface);
    color: var(--text-color);
    border-bottom: 1px solid var(--border-color);
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
    z-index: 1000; /* 항상 최상위 */
}

.header-content {
    display: flex;
    align-items: center;
    gap: 15px;
}

.logo {
    margin: 0;
    font-size: 24px;
    font-weight: bold;
}

#btnLogin {
    appearance: none;
    -webkit-appearance: none;
    border: none;
    outline: none;
    color: var(--text-color);
    cursor: pointer;
    font: inherit;
    font-weight: bold;
    padding: 8px 15px;
    border-radius: 4px;
    background-color: var(--bg-color);
    text-decoration: none;
    transition: none;
}

#btnLogin:hover {
    background-color: var(--bg-color);
}

#btnLogin:disabled {
    cursor: default;
    opacity: 0.6;
}


.btn-sidebar {
    background: none;
    border: none;
    color: var(--text-color);
    font-size: 24px;
    cursor: pointer;
    padding: 5px;
}

.btn-sidebar:hover {
    color: var(--primary-color);
}



/* --- 왼쪽 사이드바 스타일 --- */
.sidebar {
    grid-column: 1 / 2;
    grid-row: 2 / 3;
    height: 100%;
    background-color: var(--sidebar-surface);
    border-right: 1px solid var(--border-color);
    transition: transform 0.3s ease; /* 부드러운 이동 효과 */
    overflow-y: auto;
    
    /* 사이드바가 접혔을 때를 위한 설정 */
    transform: translateX(0); 
}

/* 사이드바 메뉴 스타일 */
.menu-list {
    list-style: none;
    padding: 20px 0;
}

.menu-list li a {
    display: block;
    padding: 15px 20px;
    text-decoration: none;
    color: var(--text-color);
    font-weight: bold;
    border-bottom: 1px solid var(--border-color);
}

.menu-list li a:hover {
    color: var(--text-color);
    background-color: var(--surface-soft);
}

.menu-list li a.router-link-active,
.menu-list li a.router-link-active:hover {
    color: #ffffff;
    background: var(--sidebar-gradient);
}

/* --- 메인 콘텐츠 스타일 --- */
.main-content {
    grid-row: 2 / 3;
    grid-column: 2 / 3;
    padding: 20px;
    overflow-y: auto; /* 내용이 많으면 스크롤 */
    background-color: var(--bg-color);
    min-width: 0;
    transition: padding 0.3s ease;
}

@media (min-width: 769px) {
    .app:has(.sidebar.closed) {
        grid-template-columns: 0px minmax(0, 1fr);
    }

    .sidebar.closed {
        transform: translateX(-100%);
    }

    .sidebar.closed .menu-list {
        visibility: hidden;
    }

    .main-content {
        grid-column: 2;
    }
}

.login-required-message {
    min-height: 100%;
    margin: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-color);
    text-align: center;
    font-size: 1.25rem;
    font-weight: 600;
}

/* --- [핵심 기능] 사이드바 토글 상태 --- */

/* 1. 사이드바가 닫혔을 때 */
.sidebar.closed {
    transform: translateX(-100%);
}

/* --- 반응형 (모바일) --- */
@media (max-width: 768px) {
    .app {
        height: 100dvh;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: 56px minmax(0, 1fr);
    }

    .header {
        padding: 0 10px;
    }

    .header-content {
        gap: 8px;
    }

    .logo {
        font-size: 20px;
    }

    #btnLogin {
        padding: 7px 10px;
        white-space: nowrap;
    }

    /* 모바일에서는 기본적으로 사이드바를 숨깁니다 */
    .sidebar {
        position: fixed;
        top: 56px;
        bottom: 0;
        left: 0;
        width: min(230px, 78vw);
        height: auto;
        margin-left: 0;
        z-index: 999;
        box-shadow: 2px 0 5px rgba(0,0,0,0.2);
        transform: translateX(-100%);
    }

    /* 모바일에서는 'closed' 클래스가 없을 때가 아니라
        오히려 'active' 클래스가 붙어야 열리도록 로직을 반대로 활용하거나
       JS에서 처리를 돕기 위해 아래와 같이 설정합니다. */
    
    /* 모바일에서 열렸을 때 */
    .sidebar.closed {
        transform: translateX(-100%);
    }

    .sidebar.mobile-open,
    .sidebar.closed.mobile-open {
        transform: translateX(0);
    }

    .main-content {
        grid-column: 1;
        grid-row: 2;
        min-width: 0;
        padding: 10px;
    }

    .menu-list li a {
        padding: 12px 16px;
    }
}

/* --- 로그인 박스 --- */
.box-login {
    width: 600px;
    margin: 100px auto;
    padding: 30px;
    background-color: var(--surface-color);
    border-radius: 8px;
    box-shadow: 0 0 10px color-mix(in srgb, var(--text-color) 24%, transparent);
}

.box-login .input-group input {
    width: 100%;
    padding: 10px;
    margin-top: 5px;
    border-radius: 4px;
    border: none;
    background-color: var(--bg-color);
    color: var(--text-color);
}
</style>
