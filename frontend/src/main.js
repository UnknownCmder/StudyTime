import './assets/main.css'
import designColors from './assets/design-colors.json'

const savedTheme = localStorage.getItem('studytime_theme') === 'dark' ? 'dark' : 'light'
const accents = ['blue', 'green', 'purple', 'orange', 'red']
const savedAccent = localStorage.getItem('studytime_accent')
const root = document.documentElement
root.dataset.mode = savedTheme
root.dataset.accent = accents.includes(savedAccent) ? savedAccent : 'blue'

Object.entries(designColors.cssVariables).forEach(([name, value]) => root.style.setProperty(name, value))
const gradientAliases = ['45', '76-82745', '77-59258', '87-54597', '75-96375', '90', '72-3777', '90-soft', '74-57783', '39-31202']
designColors.gradients.forEach((gradient, index) => {
  const stops = gradient.stops.map(([position, color]) => `${color} ${position / 1000}%`).join(', ')
  const value = `linear-gradient(${gradient.angleDegrees}deg, ${stops})`
  root.style.setProperty(`--ppt-gradient-${gradientAliases[index]}`, value)
})
root.style.setProperty('--ppt-gradient-cta', 'var(--ppt-gradient-77-59258)')

const savedTheme = localStorage.getItem('studytime_theme')
document.documentElement.classList.toggle('light-mode', savedTheme === 'light')

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'

const app = createApp(App)

app.use(router) //라우터 등록

app.mount('#app') //Vue 앱을 #app 요소에 마운트
