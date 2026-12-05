import { expect, test, type Page } from '@playwright/test'
import { setup } from './helpers'

const rows = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((res) => {
        const r = indexedDB.open('winter-gym')
        r.onsuccess = () => {
          const q = r.result.transaction('sessions').objectStore('sessions').getAll()
          q.onsuccess = () =>
            res(
              q.result.map(
                (s: { type: string; date: string; status: string }) =>
                  `${s.type} ${s.date} ${s.status}`,
              ),
            )
        }
      }),
  )

async function logSquatWithoutSaving(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: /Squat, pull, rotate/ }).click()
  await page.getByRole('button', { name: /Start lifting/ }).click()
  await page.getByRole('spinbutton', { name: 'kg', exact: true }).fill('100')
  for (let n = 1; n <= 4; n++) await page.getByRole('button', { name: `Done set ${n}` }).click()
  await page.waitForTimeout(300) // let IndexedDB commit
}

test('starting another session saves the open one instead of deleting it', async ({ page }) => {
  await setup(page, { time: '2026-12-01T17:30:00', seed: false })
  await logSquatWithoutSaving(page)
  await page.goto('/#/')
  await page.getByRole('button', { name: /Hinge, press, carry/ }).click()
  await expect.poll(() => rows(page)).toEqual(['A 2026-12-01 done', 'B 2026-12-01 active'])
})

test('an unsaved session from yesterday is saved when the app opens', async ({ page }) => {
  await setup(page, { time: '2026-12-01T17:30:00', seed: false })
  await logSquatWithoutSaving(page)
  await page.clock.setSystemTime(new Date('2026-12-02T17:30:00'))
  await page.reload()
  await expect.poll(() => rows(page)).toEqual(['A 2026-12-01 done'])
  await expect(page.getByText('Continue session A')).toHaveCount(0)
  // And it now drives progression: all sets at 8, so the next A adds weight.
  await page.getByRole('button', { name: /Squat, pull, rotate/ }).click()
  await page.getByRole('button', { name: /Start lifting/ }).click()
  await expect(page.getByRole('spinbutton', { name: 'kg', exact: true })).toHaveValue('102.5')
})

test('an empty session is dropped, not saved', async ({ page }) => {
  await setup(page, { time: '2026-12-01T17:30:00', seed: false })
  await page.goto('/#/session/C')
  await page.getByRole('heading', { name: 'Warm-up' }).waitFor()
  await page.goto('/#/')
  await page.getByRole('button', { name: /Squat, pull, rotate/ }).click()
  await expect.poll(() => rows(page)).toEqual(['A 2026-12-01 active'])
})

test.describe('on a phone browser tab', () => {
  test.use({ isMobile: true, hasTouch: true })
  test('warns that the log may not stay, and Settings says why', async ({ page }) => {
    await setup(page, { seed: false })
    await page.goto('/#/')
    await expect(page.getByText('Your log may not stay here')).toBeVisible()
    await page.goto('/#/settings')
    await expect(page.getByText('Browser tab')).toBeVisible()
  })
})
