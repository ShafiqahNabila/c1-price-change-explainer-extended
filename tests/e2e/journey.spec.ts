// Main journey on the production build: a supplier submits a price, the item manager
// approves it, procurement re-costs the product and gets the explanation. Plus route-level
// access checks: a supplier is refused manager, procurement and admin routes.
import { expect, test, type Page } from '@playwright/test'

const PW = 'Demo-Password-2026'
const eff = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)

async function signIn(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PW)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
}

test('health check reports the app and database', async ({ request }) => {
  const r = await request.get('/api/health')
  expect(r.ok()).toBe(true)
  const body = await r.json()
  expect(body.status).toBe('ok')
  expect(body.database.status).toBe('ok')
  expect(r.headers()['x-request-id']).toBeTruthy()
  expect(r.headers()['x-frame-options']).toBe('DENY')
})

test('routes refuse anonymous and wrong-role callers', async ({ page }) => {
  expect((await page.request.get('/api/products')).status()).toBe(401)
  expect((await page.request.get('/api/submissions')).status()).toBe(401)
  await signIn(page, 'dongguan@demo.test')
  await expect(page).toHaveURL(/\/supplier/)
  const me = await (await page.request.get('/api/auth/me')).json()
  const h = { 'x-csrf-token': me.csrf }
  expect((await page.request.get('/api/products')).status()).toBe(403)
  expect((await page.request.get('/api/admin/users')).status()).toBe(403)
  expect((await page.request.get('/api/export/sap')).status()).toBe(403)
  expect((await page.request.post('/api/submissions/1/decision', { headers: h, data: { decision: 'approve' } })).status()).toBe(403)
  // cannot submit for an item another supplier holds alone
  const other = await page.request.post('/api/submissions', { headers: h, data: { material: '100013', price: '1.00', currency: 'MYR', per: 1, effectiveDate: eff, reason: 'Not my item at all, should fail' } })
  expect(other.status()).toBe(403)
  // missing CSRF token is refused
  expect((await page.request.post('/api/submissions', { data: { material: '100018' } })).status()).toBe(403)
})

test('supplier submits, item manager approves, procurement gets the explanation', async ({ page }) => {
  await signIn(page, 'bintang@demo.test')
  await expect(page.getByRole('heading', { name: 'Submit a new price' })).toBeVisible()
  await page.getByLabel('Item').selectOption('100018')
  await page.getByLabel('New price').fill('12.40')
  await page.getByLabel('Effective date').fill(eff)
  await page.getByLabel('Reason for the change (required)').fill('Stainless steel coil up 8% at the mill since October')
  await page.getByRole('button', { name: 'Submit price' }).click()
  await expect(page.getByRole('status')).toContainText('sent')
  // a supplier only ever sees its own submissions
  const mine = await (await page.request.get('/api/submissions')).json()
  expect(mine.every((s: { vendor_id: string }) => s.vendor_id === '100003')).toBe(true)
  await signOut(page)

  await signIn(page, 'manager@demo.test')
  await expect(page.getByRole('heading', { name: /waiting for a decision/ })).toBeVisible()
  await expect(page.getByText('Stainless steel coil up 8% at the mill since October')).toBeVisible()
  await page.screenshot({ path: 'docs/img/manager-queue.png', fullPage: true })
  await page.getByRole('button', { name: 'Approve' }).first().click()
  await expect(page.getByRole('status')).toContainText('approved')
  const csv = await page.request.get('/api/export/sap?all=1')
  expect(await csv.text()).toContain('000000000000100018')
  await signOut(page)

  await signIn(page, 'procurement@demo.test')
  await page.getByLabel('Product').selectOption('200001')
  await page.getByLabel('Re-cost on date').fill(eff)
  await expect(page.getByText(/reproduces SAP's cost/)).toBeVisible()
  await expect(page.getByText('+0.2200 (0.36%)')).toBeVisible()
  await page.getByRole('button', { name: 'Explain with AI' }).click()
  await expect(page.getByText('reason given').first()).toBeVisible()
  await expect(page.getByText(/^#\d+ BINTANG/).first()).toBeVisible()
  await expect(page.getByText('Stainless steel coil up 8% at the mill since October').first()).toBeVisible()
  await page.screenshot({ path: 'docs/img/procurement-answer.png', fullPage: true })
})

test('works at phone width and with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, 'harmoni@demo.test')
  await expect(page.getByRole('heading', { name: 'Submit a new price' })).toBeVisible()
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(400) // no sideways scrolling of the page itself
  await page.goto('/supplier')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.getByRole('button', { name: 'Submit price' }).click()
  await expect(page.getByText('Choose an item.')).toBeVisible() // plain-language error
  await page.screenshot({ path: 'docs/img/supplier-phone.png', fullPage: true })
})
