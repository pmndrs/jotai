import {
  StrictMode,
  Suspense,
  startTransition,
  use,
  useEffect,
  useState,
  useTransition,
} from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAtom, useAtomValue, useAtomValueRaw, useSetAtom } from 'jotai/react'
import { atom } from 'jotai/vanilla'
import { sleep } from '../test-utils.js'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useTransition', () => {
  it('no extra commit with useTransition (#1125)', async () => {
    const countAtom = atom(0)
    const delayedAtom = atom(async (get) => {
      await sleep(100)
      return get(countAtom)
    })

    const committed: { pending: boolean; delayed: number }[] = []

    const Counter = () => {
      const setCount = useSetAtom(countAtom)
      const delayed = useAtomValue(delayedAtom)
      const [pending, startTransition] = useTransition()
      useEffect(() => {
        committed.push({ pending, delayed })
      })
      return (
        <>
          <div>delayed: {delayed}</div>
          <button onClick={() => startTransition(() => setCount((c) => c + 1))}>
            button
          </button>
        </>
      )
    }

    await act(() =>
      render(
        <>
          <Suspense fallback="loading">
            <Counter />
          </Suspense>
        </>,
      ),
    )

    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('delayed: 0')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByText('button'))
    })
    expect(screen.getByText('delayed: 0')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('delayed: 1')).toBeInTheDocument()

    expect(committed).toEqual([
      { pending: false, delayed: 0 },
      { pending: true, delayed: 0 },
      { pending: false, delayed: 1 },
    ])
  })

  it('can update normal atom with useTransition (#1151)', async () => {
    const countAtom = atom(0)
    const toggleAtom = atom(false)
    const pendingAtom = atom((get) => {
      if (get(toggleAtom)) {
        return new Promise(() => {})
      }
      return false
    })

    const Counter = () => {
      const [count, setCount] = useAtom(countAtom)
      const toggle = useSetAtom(toggleAtom)
      useAtomValue(pendingAtom)
      const [pending, startTransition] = useTransition()
      return (
        <>
          <div>count: {count}</div>
          <button onClick={() => setCount((c) => c + 1)}>increment</button>
          {pending && 'pending'}
          <button onClick={() => startTransition(() => toggle((x) => !x))}>
            toggle
          </button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <Suspense fallback="loading">
            <Counter />
          </Suspense>
        </StrictMode>,
      ),
    )

    expect(screen.getByText('count: 0')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('toggle')))
    expect(screen.getByText('pending')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('increment')))
    expect(screen.getByText('count: 1')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('increment')))
    expect(screen.getByText('count: 2')).toBeInTheDocument()
  })

  it('keeps the value on a re-render while a new promise is pending', async () => {
    const idAtom = atom(0)
    const userAtom = atom(async (get) => {
      const id = get(idAtom)
      await sleep(100)
      return id
    })

    const User = ({ count }: { count: number }) => {
      const user = useAtomValue(userAtom)
      return (
        <div>
          user: {user}, count: {count}
        </div>
      )
    }

    const App = () => {
      const [count, setCount] = useState(0)
      const setId = useSetAtom(idAtom)
      return (
        <>
          <Suspense fallback="loading">
            <User count={count} />
          </Suspense>
          <button onClick={() => startTransition(() => setId(1))}>next</button>
          <button onClick={() => setCount((c) => c + 1)}>increment</button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <App />
        </StrictMode>,
      ),
    )
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('user: 0, count: 0')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('next')))
    await act(() => fireEvent.click(screen.getByText('increment')))
    expect(screen.queryByText('loading')).not.toBeInTheDocument()
    expect(screen.getByText('user: 0, count: 1')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('user: 1, count: 1')).toBeInTheDocument()
  })

  it.skipIf(!use)(
    'shows the latest value after a re-render with an old promise',
    async () => {
      const delays = [200, 400, 400]
      const idAtom = atom(0)
      const userAtom = atom(async (get) => {
        const id = get(idAtom)
        await sleep(delays[id]!)
        return id
      })
      const pageAtom = atom(0)
      const asyncPageAtom = atom(async (get) => {
        const page = get(pageAtom)
        await sleep(page ? 400 : 100)
        return page
      })

      const UserName = ({ promise }: { promise: Promise<number> }) => (
        <div>user: {use(promise)}</div>
      )

      const Page = ({ count }: { count: number }) => {
        const page = useAtomValue(asyncPageAtom)
        const promise = useAtomValueRaw(userAtom)
        return (
          <>
            <div>
              page: {page}, count: {count}
            </div>
            <Suspense fallback="loading">
              <UserName promise={promise} />
            </Suspense>
          </>
        )
      }

      const App = () => {
        const [count, setCount] = useState(0)
        const setId = useSetAtom(idAtom)
        const setPage = useSetAtom(pageAtom)
        const next = () =>
          startTransition(() => {
            setPage(1)
            setId((prev) => prev + 1)
          })
        return (
          <>
            <Suspense fallback="loading page">
              <Page count={count} />
            </Suspense>
            <button onClick={next}>next</button>
            <button onClick={() => setCount((c) => c + 1)}>increment</button>
          </>
        )
      }

      await act(() =>
        render(
          <StrictMode>
            <App />
          </StrictMode>,
        ),
      )
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('page: 0, count: 0')).toBeInTheDocument()
      expect(screen.getByText('loading')).toBeInTheDocument()

      await act(() => fireEvent.click(screen.getByText('next')))
      await act(() => fireEvent.click(screen.getByText('increment')))
      expect(screen.getByText('page: 0, count: 1')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.getByText('user: 0')).toBeInTheDocument()

      await act(() => fireEvent.click(screen.getByText('next')))
      await act(() => vi.advanceTimersByTimeAsync(400))
      expect(screen.getByText('page: 1, count: 1')).toBeInTheDocument()
      expect(screen.getByText('user: 2')).toBeInTheDocument()
    },
  )
})
