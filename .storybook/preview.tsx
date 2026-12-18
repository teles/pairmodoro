import addonA11y from '@storybook/addon-a11y'
import addonDocs from '@storybook/addon-docs'
import { definePreview } from '@storybook/react-vite'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { I18nProvider } from '../src/i18n'
import type { Locale } from '../src/i18n'
import '../src/index.css'

export default definePreview({
  addons: [addonA11y(), addonDocs()],
  parameters: {
    layout: 'centered',
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    options: {
      storySort: { order: ['Design', 'Telas'] },
    },
  },
  globalTypes: {
    locale: {
      description: 'Idioma da interface',
      toolbar: {
        title: 'Idioma',
        icon: 'globe',
        items: [
          { value: 'pt-BR', title: 'Português' },
          { value: 'en', title: 'English' },
          { value: 'es', title: 'Español' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { locale: 'pt-BR' },
  decorators: [
    (Story, context) => {
      // Cada história tem sua própria "barra de endereço": nenhum link sai do Storybook.
      const { hook } = memoryLocation({ path: '/' })
      return (
        <I18nProvider locale={context.globals.locale as Locale}>
          <Router hook={hook}>
            <Story />
          </Router>
        </I18nProvider>
      )
    },
  ],
})
