// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import './styles/main.css'
import './styles/themes.css'

import { i18n } from "./i18n"
import { createApp } from "vue"
import { createPinia } from "pinia"
import App from "./App.vue"

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(i18n)
app.mount("#app");

