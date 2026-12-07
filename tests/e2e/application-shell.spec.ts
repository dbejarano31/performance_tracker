import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

async function enter(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open demo workspace' }).click()
  await expect(page.getByRole('heading', { name: 'The bigger picture.' })).toBeVisible()
}

test('reads workout details and keeps missing values explicit', async ({ page }) => {
  await enter(page)
  await page.getByRole('link', { name: 'Workout history' }).click()
  await page.getByRole('button', { name: /Upper body/ }).first().click()
  const detail = page.getByRole('region', { name: 'Workout details' })
  await expect(detail.getByText('App reference: demo-one-workout-1')).toBeVisible()
  await expect(detail.getByText('Not recorded').first()).toBeVisible()
  await page.getByRole('link', { name: 'Connections & settings' }).click()
  await expect(page.getByRole('button', { name: 'Connect Hevy · not available yet' })).toBeDisabled()
})

test('identity switching and sign-out remove previous record details', async ({ page }) => {
  await enter(page)
  await page.getByRole('link', { name: 'Workout history' }).click()
  await page.getByRole('button', { name: /Upper body/ }).first().click()
  await page.getByLabel('Preview identity').selectOption('two')
  await expect(page.getByRole('button', { name: /Full body/ }).first()).toBeVisible()
  await expect(page.getByText('App reference: demo-one-workout-1')).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Open demo workspace' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Full body/ })).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }))).not.toContain('demo-one-workout')
})

test('empty, denied, degraded and reconnect states are explicit', async ({ page }) => {
  await enter(page)
  await page.getByLabel('Preview state').selectOption('empty')
  await expect(page.getByText('No workouts in this interval')).toBeVisible()
  await page.getByLabel('Preview state').selectOption('stale')
  await expect(page.getByText('Stale data', { exact: true })).toBeVisible()
  await page.getByLabel('Preview state').selectOption('partial')
  await expect(page.getByText('Import in progress', { exact: true })).toBeVisible()
  await page.getByLabel('Preview state').selectOption('reconnect')
  await expect(page.getByText('Reconnect needed', { exact: true })).toBeVisible()
  await page.getByLabel('Preview state').selectOption('denied')
  await expect(page.getByRole('heading', { name: 'Access not granted' })).toBeVisible()
  await expect(page.getByText('The bigger picture.')).toHaveCount(0)
})

test('date and exercise filters expose only matching records', async ({ page }) => {
  await enter(page)
  await page.getByRole('link', { name: 'Workout history' }).click()
  await page.getByRole('button', { name: '7 days', exact: true }).click()
  await expect(page.getByRole('button', { name: /recorded exercises/ })).toHaveCount(2)
  await page.getByRole('combobox', { name: 'Filter by exercise' }).selectOption('demo-one-pullup')
  await page.getByRole('button', { name: 'Custom', exact: true }).click()
  await page.getByLabel('Start date (inclusive)').fill('2020-01-01')
  await page.getByLabel('End date (exclusive)').fill('2020-01-02')
  await expect(page.getByRole('alert')).toContainText('within retained coverage')
  await expect(page.getByRole('button', { name: /recorded exercises/ })).toHaveCount(0)
})

test('source notes remain visible in workout details', async ({ page }) => {
  // The actual Supabase projection is tested independently; fixture mode has no provider input.
  await enter(page)
  await page.getByRole('link', { name: 'Workout history' }).click()
  await page.getByRole('button', { name: /Upper body/ }).first().click()
  await expect(page.getByText('Synthetic example. Source notes are displayed as plain text.')).toBeVisible()
})

test('PWA reopens offline with shell only and caches no data routes', async ({ page, context }) => {
  await enter(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible()
  await expect(page.getByText('The bigger picture.')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible()
  const urls = await page.evaluate(async () => {
    const requests = await Promise.all((await caches.keys()).map(async key => (await (await caches.open(key)).keys()).map(r => r.url)))
    return requests.flat()
  })
  expect(urls.length).toBeGreaterThan(0)
  expect(urls.every(url => !/\/(rest|auth|functions|v1)\//.test(url))).toBe(true)
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: 'Open demo workspace' })).toBeVisible()
})

test('layout fits the viewport without horizontal scrolling', async ({ page }) => {
  await enter(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: join(tmpdir(), `performance-tracker-${test.info().project.name}.png`), fullPage: true })
})

test('shows defined volume, duration and date-based frequency with working-set selection', async ({ page }) => {
  await enter(page)
  await page.getByRole('button', { name: '7 days', exact: true }).click()
  const totals = page.locator('.training-totals')
  await expect(totals.getByText('550 kg × reps', { exact: true })).toBeVisible()
  await expect(totals.getByText('1h 23m', { exact: true })).toBeVisible()
  await page.getByLabel('Include warmups in volume').check()
  await expect(totals.getByText('790 kg × reps', { exact: true })).toBeVisible()
  await page.getByLabel('Workout trend metric').selectOption('duration')
  await expect(page.getByRole('group', { name: 'Workout duration by session' })).toBeVisible()
  await page.locator('.calendar-day.has-workout').first().click()
  await expect(page.getByRole('heading', { name: 'Every session, recorded.' })).toBeVisible()
  await expect(page.getByRole('button', { name: /recorded exercises/ })).toHaveCount(1)
  await page.getByRole('button', { name: /recorded exercises/ }).click()
  const details = page.getByRole('region', { name: 'Workout details' })
  await expect(details.getByText('494 kg × reps', { exact: true }).first()).toBeVisible()
  await expect(details.getByText('43 min', { exact: true })).toBeVisible()
  await expect(details.getByText(/bodyweight \/ assisted \/ unsupported load/)).toBeVisible()
})
