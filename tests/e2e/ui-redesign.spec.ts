import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

async function enter(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open demo workspace' }).click()
  await expect(page.getByRole('region', { name: 'Training overview', exact: true })).toBeVisible()
}
async function setState(page: Page, state: string) {
  const tools = page.locator('.demo-tools')
  if (!await tools.evaluate(e => (e as HTMLDetailsElement).open)) await tools.locator('summary').click()
  await page.getByLabel('Preview state').selectOption(state)
}

test('fixture Overview has one primary chart, fits the screen and makes a review image', async ({ page }) => {
  const forbidden: string[] = []
  page.on('request', r => { if (/54321|hevy\.com|supabase\.(co|com)|ouraring\.com/.test(r.url())) forbidden.push('external-data-request') })
  await enter(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('8 workouts in the last 28 days')
  await expect(page.locator('.summary-card > strong')).toHaveText(['8', '24', '5h 55m'])
  await expect(page.getByLabel('Signed-in account')).toContainText('Alex')
  await expect(page.getByRole('region', { name: 'Weekly workout frequency', exact: true })).toHaveCount(1)
  await expect(page.locator('.workout-calendar')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const summaryBottom = await page.locator('.athlete-summary-grid').evaluate(e => e.getBoundingClientRect().bottom)
  if (page.viewportSize()!.height >= 768 && page.viewportSize()!.width >= 1024) expect(summaryBottom).toBeLessThan(page.viewportSize()!.height)
  const nav = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox()
  if (page.viewportSize()!.width < 768) {
    expect(nav!.y + nav!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
    expect(nav!.y).toBeGreaterThan(page.viewportSize()!.height - 100)
  }
  const directory = join(tmpdir(), 'performance-tracker-ui-review')
  await mkdir(directory, { recursive: true })
  await page.screenshot({ path: join(directory, `after-${page.viewportSize()!.width}.png`), fullPage: true })
  expect(forbidden).toEqual([])
})

test('date filters, exercise semantics and weekly drilldown retain source records', async ({ page }) => {
  await enter(page)
  await page.getByRole('button', { name: '7 days', exact: true }).click()
  await expect(page.locator('.summary-card > strong')).toHaveText(['2', '6', '1h 23m'])
  await page.getByLabel('Filter by exercise').selectOption('demo-one-pullup')
  await expect(page.locator('.sets-summary > strong')).toHaveText('2')
  const exercise = page.getByRole('region', { name: 'Exercise history', exact: true })
  await expect(exercise.locator('.observation-readout > strong')).toHaveText('Not available')
  await expect(exercise).toContainText('Bodyweight, assisted and unknown loads stay unavailable')
  await exercise.getByRole('button', { name: 'Reps', exact: true }).click()
  await expect(exercise.locator('.observation-readout > strong')).toHaveText('5 reps')
  await exercise.getByRole('button', { name: 'Sets', exact: true }).click()
  await expect(exercise.locator('.observation-readout > strong')).toHaveText('1 set')
  await page.locator('.week-column').last().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Workout history')
  await expect(page.getByRole('button', { name: 'Custom', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /recorded exercises/ }).first().click()
  await expect(page.getByRole('region', { name: 'Workout details' })).toContainText('App reference: demo-one-workout-1')
})

test('missing repetitions stay missing and a complete empty interval stays distinct from a partial one', async ({ page }) => {
  await enter(page)
  const exercise = page.getByRole('region', { name: 'Exercise history', exact: true })
  await exercise.getByRole('button', { name: 'Reps', exact: true }).click()
  await expect(exercise.locator('.missing-point')).toHaveCount(1)
  await exercise.locator('.chart-data > summary').click()
  await expect(exercise.getByRole('cell', { name: 'Not available', exact: true })).toHaveCount(1)
  await setState(page, 'empty')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training overview')
  await expect(page.locator('.summary-card > strong')).toHaveText(['0', '0', '—'])
  await setState(page, 'partial')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training history is still importing')
  await expect(page.locator('.unknown-week').first()).toHaveAttribute('aria-label', /unknown/)
  await setState(page, 'stale')
  await expect(page.getByText('Stale data', { exact: true })).toBeVisible()
  await expect(page.locator('.summary-card > strong').first()).toHaveText('8')
  await setState(page, 'reconnect')
  await expect(page.getByText('Reconnect needed', { exact: true })).toBeVisible()
})

test('keyboard chart access, reduced motion and semantic text contrast', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await enter(page)
  await page.getByRole('link', { name: 'Skip to content' }).focus()
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeVisible()
  await page.getByRole('link', { name: 'Skip to content' }).press('Enter')
  const point = page.locator('.observation-point').first()
  await point.focus()
  await point.press('Enter')
  await expect(point).toHaveAttribute('aria-pressed', 'true')
  expect(await point.evaluate(e => getComputedStyle(e).outlineStyle)).not.toBe('none')
  const sizes = await page.locator('.observation-point, nav a, .identity button').evaluateAll(nodes => nodes.map(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height })))
  expect(sizes.every(s => s.width >= 44 && s.height >= 44)).toBe(true)
  expect(await point.evaluate(e => getComputedStyle(e).transitionDuration)).toBe('0s')
  const contrast = await page.locator('.athlete-app').evaluate(e => {
    const style = getComputedStyle(e)
    const luminance = (token: string) => {
      const hex = style.getPropertyValue(token).trim().slice(1)
      const c = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      return c[0] * .2126 + c[1] * .7152 + c[2] * .0722
    }
    return ['--text', '--text-secondary', '--text-muted', '--accent', '--warning'].flatMap(text => ['--bg', '--surface', '--surface-inset'].map(bg => {
      const a = luminance(text), b = luminance(bg)
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
    }))
  })
  expect(contrast.every(ratio => ratio >= 4.5)).toBe(true)
})

test('identity change, denied access, offline and sign-out clear the redesigned records', async ({ page, context }) => {
  await enter(page)
  await page.locator('.demo-tools > summary').click()
  await page.getByLabel('Preview identity').selectOption('two')
  await expect(page.getByLabel('Signed-in account')).toContainText('Sam')
  await expect(page.locator('.summary-card > strong').first()).toHaveText('5')
  await expect(page.getByRole('button', { name: /Upper body/ })).toHaveCount(0)
  await setState(page, 'denied')
  await expect(page.getByRole('heading', { name: 'Access not granted' })).toBeVisible()
  await expect(page.locator('.athlete-overview')).toHaveCount(0)
  await setState(page, 'ready')
  await expect(page.locator('.summary-card > strong').first()).toHaveText('5')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible()
  await expect(page.locator('.athlete-overview')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible()
  await expect(page.locator('.athlete-overview')).toHaveCount(0)
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: 'Open demo workspace' })).toBeVisible()
  await page.getByRole('button', { name: 'Open demo workspace' }).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.locator('.athlete-overview')).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))
  expect(stored).not.toContain('demo-')
  expect(stored).not.toContain('workout_exercises')
})
