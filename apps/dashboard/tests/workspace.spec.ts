import { test, expect } from '@playwright/test'
import { createServer } from 'vite'
import { once } from 'node:events'
import { MongoMemoryServer } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'
import { createApp } from '../../api/src/app.js'
import { createStore } from '../../api/src/store.js'
import { dashboard } from '../../api/src/projects.js'

test('account to project to event, settings and logout', async ({ page }) => {
  test.setTimeout(900000)
  page.setDefaultTimeout(15000)
  const mongo = await MongoMemoryServer.create()
  const db = await mongoose.createConnection(mongo.getUri()).asPromise()
  const app = createApp('legacy', await createStore(db, 'demo'), await dashboard(db))
  const api = app.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const address = api.address()
  if (!address || typeof address === 'string') throw new Error('Missing test address')
  const vite = await createServer({
    server: { port: 0, strictPort: false, proxy: { '/api/v1/': 'http://127.0.0.1:' + address.port } },
  })
  try {
    await vite.listen()
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 10000 })
    await page.goto(vite.resolvedUrls!.local[0]!)
    await click('Create an account')
    const fill = async () => {
      await page.getByLabel('Email address').fill('dev@example.test')
      await page.getByLabel('Password').fill('Synthetic-password-123')
    }
    await fill()
    await click('Create account')
    await page.getByLabel('Project name').fill('Storefront')
    await click('Create project')
    await expect(page.getByText('No events yet')).toBeVisible()
    await click('Send test event')
    await expect(page.locator('.recharts-bar-rectangle').last()).toBeVisible()
    await page.locator('summary').click({ timeout: 10000 })
    await expect(page.locator('pre')).toContainText('RangeError')
    await page.getByLabel('Environment').selectOption('development')
    await page.getByLabel('Release').selectOption('1.0.0')
    await expect(page.locator('summary')).toContainText('Demo cart is empty')
    await click('Settings')
    const key = await page.locator('pre').innerText()
    await page.getByLabel('Project name').fill('Checkout')
    await click('Save name')
    await expect(page.getByText('Project updated.')).toBeVisible()
    page.once('dialog', dialog => dialog.accept())
    await click('Rotate key')
    await expect(page.locator('pre')).not.toHaveText(key)
    await page.reload()
    await expect(page.locator('summary')).toHaveCount(1)
    await click('New project')
    await page.getByLabel('Project name').fill('Other')
    await click('Create project')
    await expect(page.getByText('No events yet')).toBeVisible()
    await page.getByRole('combobox', { name: 'Project' }).selectOption({ label: 'Checkout' })
    await expect(page.locator('summary')).toHaveCount(1)
    await click('Sign out')
    await expect(page.getByText('Welcome back')).toBeVisible()
    await fill()
    await click('Sign in')
    await expect(page.getByText('Event overview')).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    await expect(page.getByRole('application')).toBeVisible()
    await expect.poll(() => page.getByRole('application').evaluate(el => el.getBoundingClientRect().width))
      .toBeLessThanOrEqual(315)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  } finally {
    await vite.close()
    api.close()
    await db.close()
    await mongo.stop()
  }
})
