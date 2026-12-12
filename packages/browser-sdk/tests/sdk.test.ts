import { afterEach, expect, test, vi } from 'vitest'
import { BugReplay, type ReplayEvent } from '../src/index'

function setup() {
  const browser = new EventTarget()
  vi.stubGlobal('window', browser)
  const onEvent = vi.fn<(event: ReplayEvent) => void>()
  const config = { environment: 'test', release: '1', onEvent }
  return { browser, onEvent, config }
}

afterEach(() => {
  BugReplay.destroy()
  vi.unstubAllGlobals()
})

test('initializes once and updates the observer and metadata', () => {
  const { browser, config, onEvent } = setup()
  const add = vi.spyOn(browser, 'addEventListener')
  expect(BugReplay.init(config)).toBe(true)
  const updated = vi.fn()
  BugReplay.init({ ...config, release: '2', onEvent: updated })
  expect(add).toHaveBeenCalledTimes(2)
  browser.dispatchEvent(Object.assign(new Event('error'), { message: 'fallback' }))
  expect(onEvent).not.toHaveBeenCalled()
  expect(updated).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    type: 'runtime', message: 'fallback', release: '2',
  }))
})

test('preserves runtime error details and browser default behavior', () => {
  const { browser, config, onEvent } = setup()
  BugReplay.init(config)
  const error = new TypeError('synthetic')
  const event = Object.assign(new Event('error', { cancelable: true }), {
    error, message: error.message,
  })
  expect(browser.dispatchEvent(event)).toBe(true)
  expect(onEvent).toHaveBeenCalledWith({
    type: 'runtime', errorType: 'TypeError', message: 'synthetic', stack: error.stack,
    environment: 'test', release: '1', id: expect.any(String),
    timestamp: expect.stringMatching(/^\d{4}-.*Z$/),
  })
})

test('normalizes rejection reasons without serializing objects', () => {
  const { browser, config, onEvent } = setup()
  BugReplay.init(config)
  for (const reason of ['failed', { secret: 'private' }, null, new Error('oops')]) {
    browser.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
  }
  expect(onEvent.mock.calls.map(([e]) => [e.type, e.message])).toEqual([
    ['rejection', 'failed'], ['rejection', 'Non-Error value'],
    ['rejection', 'Non-Error value'], ['rejection', 'oops'],
  ])
})

test('manual reports have distinct IDs and require initialization', () => {
  const { config, onEvent } = setup()
  BugReplay.captureException('ignored')
  BugReplay.init(config)
  BugReplay.captureException(new RangeError('demo'))
  BugReplay.captureException('demo')
  expect(onEvent).toHaveBeenCalledTimes(2)
  const first = onEvent.mock.calls[0]![0]
  expect(first).toMatchObject({ type: 'manual', errorType: 'RangeError', message: 'demo' })
  expect(first.id).not.toBe(onEvent.mock.calls[1]![0].id)
})

test('destroy removes both listeners and allows restart', () => {
  const { browser, config, onEvent } = setup()
  const remove = vi.spyOn(browser, 'removeEventListener')
  BugReplay.init(config)
  BugReplay.destroy()
  BugReplay.destroy()
  expect(remove.mock.calls.map(([name]) => name)).toEqual(['error', 'unhandledrejection'])
  BugReplay.captureException('ignored')
  BugReplay.init(config)
  browser.dispatchEvent(Object.assign(new Event('error'), { message: 'once' }))
  expect(onEvent).toHaveBeenCalledTimes(1)
})

test('works safely without a window', () => {
  vi.stubGlobal('window', undefined)
  expect(BugReplay.init({ environment: 'test', release: '1', onEvent: vi.fn() })).toBe(false)
  BugReplay.captureException(new Error())
  BugReplay.destroy()
})

test('rolls back a partial listener installation', () => {
  const { browser, config } = setup()
  const remove = vi.spyOn(browser, 'removeEventListener')
  vi.spyOn(browser, 'addEventListener').mockImplementationOnce(() => {})
    .mockImplementationOnce(() => { throw new Error('unavailable') })
  expect(BugReplay.init(config)).toBe(false)
  expect(remove).toHaveBeenCalledWith('error', expect.any(Function))
})

test('contains observer failures and synchronous recursion', () => {
  const { config, onEvent } = setup()
  onEvent.mockImplementationOnce(() => {
    BugReplay.captureException('nested')
    throw new Error('observer failed')
  }).mockImplementationOnce(async () => { throw new Error('async failure') })
  BugReplay.init(config)
  BugReplay.captureException('first')
  BugReplay.captureException('second')
  BugReplay.captureException('third')
  expect(onEvent).toHaveBeenCalledTimes(3)
})
