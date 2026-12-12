import { expect, test } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'

let server: ViteDevServer
test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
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
