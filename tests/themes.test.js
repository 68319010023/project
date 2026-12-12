import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APP_THEMES,
  CUSTOM_CSS_VAR_KEYS,
  CUSTOM_THEME_STARTERS,
  CUSTOM_VARS_STORAGE_KEY,
  THEME_STORAGE_KEY,
  applyThemeToDom,
  buildCustomThemeTokens,
  contrastRatio,
  getThemeMeta,
  hexToRgb,
  isValidHexColor,
  normalizeThemeConfigPayload,
  readStoredCustomTheme,
  readStoredTheme,
  writeStoredCustomTheme,
  writeStoredTheme,
} from '../src/lib/themes.js'

function checkPalette({ preview, vars, themeColor }) {
  assert.equal(themeColor, preview.nav)
  assert.deepEqual(Object.keys(vars).sort(), [...CUSTOM_CSS_VAR_KEYS].sort())
  for (const [name, key] of Object.entries({
    nav: 'nav-bg', bg: 'gray-light', surface: 'surface', ink: 'dark', gray: 'gray',
    primary: 'purple', primaryLight: 'purple-light', primaryDark: 'purple-dark',
    accent: 'orange', accentSoft: 'accent-soft', accentDark: 'orange-dark',
    border: 'border', control: 'control-dark',
  })) {
    assert.ok(isValidHexColor(preview[name]))
    assert.equal(vars[`--${key}-rgb`], hexToRgb(preview[name]).join(' '))
  }
  assert.equal(vars['--accent-ink'], preview.accentInk)

  function readable(fg, bg) {
    const ratio = contrastRatio(hexToRgb(fg), hexToRgb(bg))
    assert.ok(ratio >= 4.5, `${fg} on ${bg} has contrast ${ratio}`)
  }
  readable('#ffffff', preview.nav)
  readable('#ffffff', preview.control)
  readable(preview.accentInk, preview.accent)
  readable(preview.ink, preview.primary)
  readable(preview.ink, preview.primaryLight)
  readable(preview.ink, preview.accentSoft)
  for (const background of [preview.bg, preview.surface]) {
    for (const foreground of [preview.ink, preview.gray, preview.primaryDark, preview.accentDark]) {
      readable(foreground, background)
    }
  }
}

test('every preset matches its preview and has readable text and controls', () => {
  assert.deepEqual(APP_THEMES.map(t => t.id), [
    'classic', 'ocean', 'matcha', 'warm', 'rose', 'lavender', 'midnight', 'dusk',
  ])
  for (const theme of APP_THEMES) {
    checkPalette(theme)
    assert.equal(getThemeMeta(theme.id), theme)
    assert.equal(normalizeThemeConfigPayload({ id: theme.id }).id, theme.id)
  }
  assert.deepEqual(APP_THEMES.filter(t => t.isDark).map(t => t.id), ['midnight', 'dusk'])
  assert.equal(getThemeMeta('classic').preview.primary, '#c4a7d6')
  assert.equal(getThemeMeta('classic').preview.accent, '#ff9800')
})

test('theme changes and resets populate every CSS variable without relying on preset stylesheets', () => {
  const vars = {}
  const root = {
    dataset: { fontScale: 'lg' },
    style: { setProperty(key, value) { vars[key] = value } },
  }
  const meta = { setAttribute(key, value) { this[key] = value } }
  const doc = {
    documentElement: root,
    querySelector: selector => selector === 'meta[name="theme-color"]' ? meta : null,
  }
  const custom = CUSTOM_THEME_STARTERS.find(t => t.mode === 'dark')
  for (const id of ['classic', 'custom', 'classic', 'dusk', 'rose', 'slate', 'unknown']) {
    const expected = getThemeMeta(id, custom)
    const applied = applyThemeToDom(id, custom, doc)
    assert.deepEqual(applied, expected)
    assert.deepEqual(vars, expected.vars)
    assert.equal(root.dataset.theme, expected.isDefault ? undefined : expected.id)
    assert.equal(root.dataset.colorMode, expected.isDark ? 'dark' : undefined)
    assert.equal(root.style.colorScheme, expected.isDark ? 'dark' : 'light')
    assert.equal(root.dataset.fontScale, 'lg')
    assert.equal(meta.content, expected.themeColor)
  }
})

test('custom themes keep the chosen accent readable even on midtones or extreme colors', () => {
  for (const starter of CUSTOM_THEME_STARTERS) checkPalette(buildCustomThemeTokens(starter))
  for (const mode of ['dark', 'light']) {
    for (const bg of ['#000000', '#ffffff', '#777777', '#ffff00', '#151436']) {
      for (const accent of ['#000000', '#ffffff', '#767676', '#777777', '#ff0000', '#00ff00']) {
        const theme = buildCustomThemeTokens({ mode, bg, nav: bg, primary: accent, accent })
        checkPalette(theme)
        assert.equal(theme.preview.accent, accent)
      }
    }
  }
})

test('theme selection survives reload, supports legacy ids and works without storage', () => {
  const values = new Map()
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
  }
  for (const id of [...APP_THEMES.map(t => t.id), 'custom']) {
    assert.equal(writeStoredTheme(storage, id), id)
    assert.equal(readStoredTheme(storage), id)
    assert.equal(writeStoredTheme(null, id), id)
  }
  for (const [id, expected] of [['academic', 'ocean'], ['slate', 'midnight'], ['invalid', 'classic']]) {
    storage.setItem(THEME_STORAGE_KEY, id)
    assert.equal(readStoredTheme(storage), expected)
  }
  const draft = writeStoredCustomTheme(storage, CUSTOM_THEME_STARTERS[0])
  writeStoredTheme(storage, 'rose')
  assert.deepEqual(readStoredCustomTheme(storage), draft)
  assert.deepEqual(JSON.parse(values.get(CUSTOM_VARS_STORAGE_KEY)).vars, buildCustomThemeTokens(draft).vars)
})
