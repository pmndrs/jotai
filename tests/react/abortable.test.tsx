import { StrictMode, Suspense, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Provider, useAtomValue, useSetAtom } from 'jotai/react'
import { atom, createStore } from 'jotai/vanilla'
import type { Atom } from 'jotai/vanilla'
import { sleep } from '../test-utils.js'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('abortable atom test', () => {
  it('can abort with signal.aborted', async () => {
    const countAtom = atom(0)
    let abortedCount = 0
    const derivedAtom = atom(async (get, { signal }) => {
      const count = get(countAtom)
      await sleep(100)
      if (signal.aborted) {
        ++abortedCount
      }
      return count
    })

    const Component = () => {
      const count = useAtomValue(derivedAtom)
      return <div>count: {count}</div>
    }

    const Controls = () => {
      const setCount = useSetAtom(countAtom)
      return (
        <>
          <button onClick={() => setCount((c) => c + 1)}>button</button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <Suspense fallback="loading">
            <Component />
            <Controls />
          </Suspense>
        </StrictMode>,
      ),
    )

    expect(screen.getByText('loading')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 0')).toBeInTheDocument()

    expect(abortedCount).toBe(0)

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 2')).toBeInTheDocument()

    expect(abortedCount).toBe(1)

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 3')).toBeInTheDocument()

    expect(abortedCount).toBe(1)
  })

  it('can abort with event listener', async () => {
    const countAtom = atom(0)
    let abortedCount = 0
    const derivedAtom = atom(async (get, { signal }) => {
      const count = get(countAtom)
      const callback = () => {
        ++abortedCount
      }
      signal.addEventListener('abort', callback)
      await sleep(100)
      signal.removeEventListener('abort', callback)
      return count
    })

    const Component = () => {
      const count = useAtomValue(derivedAtom)
      return <div>count: {count}</div>
    }

    const Controls = () => {
      const setCount = useSetAtom(countAtom)
      return (
        <>
          <button onClick={() => setCount((c) => c + 1)}>button</button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <Suspense fallback="loading">
            <Component />
            <Controls />
          </Suspense>
        </StrictMode>,
      ),
    )

    expect(screen.getByText('loading')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 0')).toBeInTheDocument()

    expect(abortedCount).toBe(0)

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 2')).toBeInTheDocument()

    expect(abortedCount).toBe(1)

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 3')).toBeInTheDocument()

    expect(abortedCount).toBe(1)
  })

  it('does not abort on unmount', async () => {
    const countAtom = atom(0)
    let abortedCount = 0
    const derivedAtom = atom(async (get, { signal }) => {
      const count = get(countAtom)
      await sleep(100)
      if (signal.aborted) {
        ++abortedCount
      }
      return count
    })

    const Component = () => {
      const count = useAtomValue(derivedAtom)
      return <div>count: {count}</div>
    }

    const Parent = () => {
      const setCount = useSetAtom(countAtom)
      const [show, setShow] = useState(true)
      return (
        <>
          {show ? <Component /> : 'hidden'}
          <button onClick={() => setCount((c) => c + 1)}>button</button>
          <button onClick={() => setShow((x) => !x)}>toggle</button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <Suspense fallback="loading">
            <Parent />
          </Suspense>
        </StrictMode>,
      ),
    )

    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 0')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => fireEvent.click(screen.getByText('toggle')))
    expect(screen.getByText('hidden')).toBeInTheDocument()

    expect(abortedCount).toBe(0)
  })

  it('throws aborted error (like fetch)', async () => {
    const countAtom = atom(0)
    const derivedAtom = atom(async (get, { signal }) => {
      const count = get(countAtom)
      await sleep(100)
      if (signal.aborted) {
        throw new Error('aborted')
      }
      return count
    })

    const Component = () => {
      const count = useAtomValue(derivedAtom)
      return <div>count: {count}</div>
    }

    const Controls = () => {
      const setCount = useSetAtom(countAtom)
      return (
        <>
          <button onClick={() => setCount((c) => c + 1)}>button</button>
        </>
      )
    }

    await act(() =>
      render(
        <StrictMode>
          <Suspense fallback="loading">
            <Component />
            <Controls />
          </Suspense>
        </StrictMode>,
      ),
    )

    expect(screen.getByText('loading')).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 0')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 2')).toBeInTheDocument()

    await act(() => fireEvent.click(screen.getByText('button')))
    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(screen.getByText('count: 3')).toBeInTheDocument()
  })

  describe('with a cached promise for each id', () => {
    const renderUser = () => {
      const delays = [300, 100, 200]
      const userAtoms = delays.map((delay, id) =>
        atom(async () => {
          await sleep(delay)
          return id
        }),
      )
      const idAtom = atom(0)
      const userAtom = atom((get) => get(userAtoms[get(idAtom)]!))

      const Component = () => {
        const user = useAtomValue(userAtom)
        return <div>user: {user}</div>
      }

      const Controls = () => {
        const setId = useSetAtom(idAtom)
        return (
          <>
            <button onClick={() => setId(0)}>0</button>
            <button onClick={() => setId(1)}>1</button>
            <button
              onClick={() => {
                setId(0)
                setId(2)
              }}
            >
              0 and 2
            </button>
          </>
        )
      }

      return act(() =>
        render(
          <StrictMode>
            <Suspense fallback="loading">
              <Component />
            </Suspense>
            <Controls />
          </StrictMode>,
        ),
      )
    }

    it('shows the right value after going back to a pending promise', async () => {
      await renderUser()
      await act(() => fireEvent.click(screen.getByText('1')))
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('user: 1')).toBeInTheDocument()

      await act(() => fireEvent.click(screen.getByText('0')))
      expect(screen.getByText('loading')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.getByText('user: 0')).toBeInTheDocument()
    })

    it('shows the right value after passing through a pending promise', async () => {
      await renderUser()
      await act(() => fireEvent.click(screen.getByText('1')))
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('user: 1')).toBeInTheDocument()

      await act(() => fireEvent.click(screen.getByText('0 and 2')))
      expect(screen.getByText('loading')).toBeInTheDocument()
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(screen.getByText('user: 2')).toBeInTheDocument()
    })
  })

  describe('with a shared promise', () => {
    const UserName = ({ userAtom }: { userAtom: Atom<Promise<string>> }) => (
      <>{useAtomValue(userAtom)}</>
    )

    it('shows the right value after another atom moves to a new promise', async () => {
      const aliceAtom = atom(async () => {
        await sleep(100)
        return 'Alice'
      })
      const bobAtom = atom(async () => {
        await sleep(200)
        return 'Bob'
      })
      const isBobAtom = atom(false)
      const currentUserAtom = atom((get) =>
        get(get(isBobAtom) ? bobAtom : aliceAtom),
      )

      const Controls = () => {
        const setIsBob = useSetAtom(isBobAtom)
        return <button onClick={() => setIsBob(true)}>button</button>
      }

      await act(() =>
        render(
          <StrictMode>
            <div>
              current:{' '}
              <Suspense fallback="loading">
                <UserName userAtom={currentUserAtom} />
              </Suspense>
            </div>
            <div>
              first:{' '}
              <Suspense fallback="loading">
                <UserName userAtom={aliceAtom} />
              </Suspense>
            </div>
            <Controls />
          </StrictMode>,
        ),
      )

      await act(() => fireEvent.click(screen.getByText('button')))
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('current: loading')).toBeInTheDocument()
      expect(screen.getByText('first: Alice')).toBeInTheDocument()

      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('current: Bob')).toBeInTheDocument()
      expect(screen.getByText('first: Alice')).toBeInTheDocument()
    })

    it('shows the right value after another store moves to a new promise', async () => {
      const alicePromise = sleep(100).then(() => 'Alice')
      const bobPromise = sleep(200).then(() => 'Bob')
      const isBobAtom = atom(false)
      const userAtom = atom((get) =>
        get(isBobAtom) ? bobPromise : alicePromise,
      )
      const store1 = createStore()
      const store2 = createStore()

      await act(() =>
        render(
          <StrictMode>
            {[store1, store2].map((store, index) => (
              <Provider key={index} store={store}>
                <div>
                  store{index + 1}:{' '}
                  <Suspense fallback="loading">
                    <UserName userAtom={userAtom} />
                  </Suspense>
                </div>
              </Provider>
            ))}
          </StrictMode>,
        ),
      )

      await act(() => store1.set(isBobAtom, true))
      await act(() => vi.advanceTimersByTimeAsync(100))
      expect(screen.getByText('store1: loading')).toBeInTheDocument()
      expect(screen.getByText('store2: Alice')).toBeInTheDocument()
    })
  })
})
