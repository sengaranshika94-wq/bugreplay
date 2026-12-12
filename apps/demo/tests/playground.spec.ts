import { expect, test } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'

let server: ViteDevServer
test.beforeAll(async () => {
  server = await createServer({
    server: { host: '127.0.0.1', port: 0 },
    define: { 'import.meta.env.VITE_BUGREPLAY_KEY': JSON.stringify('br_public_test_project') },
  })
  await server.listen()
})
test.afterAll(async () => { await server?.close() })

test('only button examples appear, once each, without diagnostic traffic', async ({ page }) => {
  const traffic: string[] = []
  page.on('request', req => traffic.push(req.url() + (req.postData() ?? '')))
  page.on('websocket', socket => socket.on('framesent', frame => traffic.push(String(frame.payload))))
  await page.goto(server.resolvedUrls!.local[0]!)
  const click = (name: string) => page.getByRole('button', { name }).click()
  const rows = page.locator('details')
  await expect(page.getByText('Listening')).toBeVisible()
  await page.evaluate(() => {
    setTimeout(() => { throw new TypeError('Demo cart is undefined') })
    void Promise.reject(new Error('unrelated failure'))
  })
  await click('Runtime error')
  await expect(rows).toHaveCount(1)
  await click('Promise rejection')
  await expect(rows).toHaveCount(2)
  await click('Manual exception')
  await expect(rows).toHaveCount(3)
  for (const [i, message] of ['Demo quantity', 'Demo order', 'Demo cart'].entries()) {
    const row = rows.nth(i)
    await row.locator('summary').click()
    await expect(row.locator('pre')).toContainText(message)
    await expect(row.locator('article')).toContainText('Event ID')
  }
  await click('Destroy SDK')
  await expect(page.getByRole('button', { name: /Runtime error/ })).toBeDisabled()
  await click('Clear')
  await click('Initialize SDK')
  await click('Manual exception')
  await expect(rows).toHaveCount(1)
  expect(traffic.join(' ')).not.toMatch(/Demo( |%20)(order|quantity|cart)|unrelated failure/)
  await page.reload()
  await expect(page.getByText('Waiting for events')).toBeVisible()
})

test('requires explicit send and reuses the event ID on retry', async ({ page }) => {
  const ids: string[] = []
  await page.route('**/api/v1/events', async route => {
    const req = route.request()
    expect(req.headers()['x-bugreplay-key']).toBe('br_public_test_project')
    const body = req.postDataJSON()
    expect(body).toMatchObject({ schemaVersion: 1, event: { type: 'manual' } })
    ids.push(body.event.id)
    await route.fulfill(ids.length === 1 ? { status: 503 } :
      { status: 201, json: { id: body.event.id, created: true } })
  })
  await page.goto(server.resolvedUrls!.local[0]!)
  await page.getByRole('button', { name: /Manual exception/ }).click()
  await page.locator('summary').click()
  expect(ids).toEqual([])
  await page.getByText('Send to local API').click()
  await page.getByText('Send failed · Retry').click()
  await expect(page.getByText('Saved locally')).toBeDisabled()
  expect(ids).toHaveLength(2)
  expect(ids[0]).toBe(ids[1])
})
