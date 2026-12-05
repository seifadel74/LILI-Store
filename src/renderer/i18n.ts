import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './i18n/en.json'
import ar from './i18n/ar.json'

const saved = localStorage.getItem('lili.lang') || 'ar'

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ar: { translation: ar }
  },
  lng: saved,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }
})

export default i18n
