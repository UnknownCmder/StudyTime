import './assets/main.css'

const savedTheme = localStorage.getItem('studytime_theme')
document.documentElement.classList.toggle('light-mode', savedTheme === 'light')

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/main.css'

const app = createApp(App)

app.use(router) //라우터 등록

app.mount('#app') //Vue 앱을 #app 요소에 마운트