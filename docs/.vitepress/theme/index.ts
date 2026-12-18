import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import BlueprintHome from './BlueprintHome.vue'
import './blueprint.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('BlueprintHome', BlueprintHome)
  },
} satisfies Theme
