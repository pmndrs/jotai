import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atom, createStore } from 'jotai/vanilla'
import type { Atom } from 'jotai/vanilla'
import { sleep } from '../test-utils.js'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

it('can propagate updates with async atom chains', async () => {
  const store = createStore()

  const countAtom = atom(1)
  const asyncAtom = atom(async (get) => {
    const count = get(countAtom)
    await sleep(100)
    return count
  })
  const async2Atom = atom((get) => get(asyncAtom))
  const async3Atom = atom((get) => get(async2Atom))

  expect(store.get(async3Atom) instanceof Promise).toBeTruthy()
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(async3Atom)).resolves.toBe(1)

  store.set(countAtom, (c) => c + 1)
  expect(store.get(async3Atom) instanceof Promise).toBeTruthy()
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(async3Atom)).resolves.toBe(2)

  store.set(countAtom, (c) => c + 1)
  expect(store.get(async3Atom) instanceof Promise).toBeTruthy()
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(async3Atom)).resolves.toBe(3)
})

it('can get async atom with deps more than once before resolving (#1668)', async () => {
  const countAtom = atom(0)
  const asyncAtom = atom(async (get) => {
    const count = get(countAtom)
    await sleep(100)
    return count
  })
  const store = createStore()

  store.set(countAtom, (c) => c + 1)
  store.get(asyncAtom)
  store.set(countAtom, (c) => c + 1)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(asyncAtom)).resolves.toBe(2)
})

it('correctly updates async derived atom after get/set update', async () => {
  const baseAtom = atom(0)
  const derivedAsyncAtom = atom(
    async (get) => get(baseAtom) + 1,
    async (_get, set, val) => set(baseAtom, val as number),
  )

  const store = createStore()

  // NOTE: Have to .set() straight after await on .get(), so that it executes
  // in the same JS event loop cycle!
  let derived = await store.get(derivedAsyncAtom)
  await store.set(derivedAsyncAtom, 2)

  expect(derived).toBe(1)
  expect(store.get(baseAtom)).toBe(2)

  derived = await store.get(derivedAsyncAtom)
  expect(derived).toBe(3)
})

it('correctly handles the same promise being returned twice from an atom getter (#2151)', async () => {
  const asyncDataAtom = atom(async () => {
    return 'Asynchronous Data'
  })

  const counterAtom = atom(0)

  const derivedAtom = atom((get) => {
    get(counterAtom) // depending on sync data
    return get(asyncDataAtom) // returning a promise from another atom
  })

  const store = createStore()

  store.get(derivedAtom)
  // setting the `counterAtom` dependency on the same JS event loop cycle, before
  // the `derivedAtom` promise resolves.
  store.set(counterAtom, 1)
  await expect(store.get(derivedAtom)).resolves.toBe('Asynchronous Data')
})

it('keeps atoms mounted between recalculations', async () => {
  const metrics1 = {
    mounted: 0,
    unmounted: 0,
  }
  const atom1 = atom(0)
  atom1.onMount = () => {
    ++metrics1.mounted
    return () => {
      ++metrics1.unmounted
    }
  }

  const metrics2 = {
    mounted: 0,
    unmounted: 0,
  }
  const atom2 = atom(0)
  atom2.onMount = () => {
    ++metrics2.mounted
    return () => {
      ++metrics2.unmounted
    }
  }

  const derivedAtom = atom(async (get) => {
    get(atom1)
    await sleep(100)
    get(atom2)
  })

  const unrelatedAtom = atom(0)

  const store = createStore()

  store.sub(derivedAtom, () => {})
  await vi.advanceTimersByTimeAsync(100)
  store.set(unrelatedAtom, (c) => c + 1)
  expect(metrics1).toEqual({
    mounted: 1,
    unmounted: 0,
  })
  expect(metrics2).toEqual({
    mounted: 1,
    unmounted: 0,
  })

  store.set(atom1, (c) => c + 1)
  await vi.advanceTimersByTimeAsync(100)
  expect(metrics1).toEqual({
    mounted: 1,
    unmounted: 0,
  })
  expect(metrics2).toEqual({
    mounted: 1,
    unmounted: 0,
  })
})

it('should not provide stale values to conditional dependents', () => {
  const dataAtom = atom<number[]>([100])
  const hasFilterAtom = atom(false)
  const filteredAtom = atom((get) => {
    const data = get(dataAtom)
    const hasFilter = get(hasFilterAtom)
    if (hasFilter) {
      return []
    } else {
      return data
    }
  })
  const stageAtom = atom((get) => {
    const hasFilter = get(hasFilterAtom)
    if (hasFilter) {
      const filtered = get(filteredAtom)
      return filtered.length === 0 ? 'is-empty' : 'has-data'
    } else {
      return 'no-filter'
    }
  })

  const store = createStore()
  store.sub(filteredAtom, () => undefined)
  store.sub(stageAtom, () => undefined)

  expect(store.get(stageAtom), 'should start without filter').toBe('no-filter')
  store.set(hasFilterAtom, true)
  expect(store.get(stageAtom), 'should update').toBe('is-empty')
})

it('settles never resolving async derivations with deps picked up sync', async () => {
  const resolve: ((value: number) => void)[] = []

  const syncAtom = atom({
    promise: new Promise<number>((r) => resolve.push(r)),
  })

  const asyncAtom = atom(async (get) => {
    return await get(syncAtom).promise
  })

  const store = createStore()

  let sub = 0
  const values: unknown[] = []
  store.get(asyncAtom).then((value) => values.push(value))
  store.sub(asyncAtom, () => {
    sub++
    store.get(asyncAtom).then((value) => values.push(value))
  })

  store.set(syncAtom, {
    promise: new Promise<number>((r) => resolve.push(r)),
  })
  resolve[1]?.(1)

  await vi.advanceTimersByTimeAsync(0)
  expect(values).toEqual([1])
  expect(sub).toBe(1)
})

it('settles never resolving async derivations with deps picked up async', async () => {
  const resolve: ((value: number) => void)[] = []

  const syncAtom = atom({
    promise: new Promise<number>((r) => resolve.push(r)),
  })

  const asyncAtom = atom(async (get) => {
    // we want to pick up `syncAtom` as an async dep
    await sleep(100)
    return await get(syncAtom).promise
  })

  const store = createStore()

  let sub = 0
  const values: unknown[] = []
  store.get(asyncAtom).then((value) => values.push(value))
  store.sub(asyncAtom, () => {
    sub++
    store.get(asyncAtom).then((value) => values.push(value))
  })

  await vi.advanceTimersByTimeAsync(100)
  store.set(syncAtom, {
    promise: new Promise<number>((r) => resolve.push(r)),
  })
  resolve[1]?.(1)

  await vi.advanceTimersByTimeAsync(100)
  expect(values).toEqual([1])
  expect(sub).toBe(1)
})

it('refreshes deps for each async read', async () => {
  const countAtom = atom(0)
  const depAtom = atom(false)
  const values: number[] = []
  const asyncAtom = atom(async (get) => {
    const count = get(countAtom)
    values.push(count)
    if (count === 0) {
      get(depAtom)
    }
    await sleep(100)
    return count
  })
  const store = createStore()

  store.get(asyncAtom)
  store.set(countAtom, (c) => c + 1)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(asyncAtom)).resolves.toBe(1)

  store.set(depAtom, true)
  store.get(asyncAtom)
  await vi.advanceTimersByTimeAsync(0)
  expect(values).toEqual([0, 1])
})

it('should not re-evaluate stable derived atom values in situations where dependencies are re-ordered (#2738)', () => {
  const callCounter = vi.fn()
  const countAtom = atom(0)
  const rootAtom = atom(false)
  const stableDep = atom((get) => {
    get(rootAtom)
    return 1
  })
  const stableDepDep = atom((get) => {
    get(stableDep)
    callCounter()
    return 2 + get(countAtom)
  })

  const newAtom = atom((get) => {
    if (get(rootAtom) || get(countAtom) > 0) {
      return get(stableDepDep)
    }

    return get(stableDep)
  })

  const store = createStore()
  store.sub(stableDepDep, () => {})
  store.sub(newAtom, () => {})
  expect(store.get(stableDepDep)).toBe(2)
  expect(callCounter).toHaveBeenCalledTimes(1)

  store.set(rootAtom, true)
  expect(store.get(newAtom)).toBe(2)
  expect(callCounter).toHaveBeenCalledTimes(1)

  store.set(rootAtom, false)
  store.set(countAtom, 1)
  expect(store.get(newAtom)).toBe(3)
  expect(callCounter).toHaveBeenCalledTimes(2)
})

it('handles complex dependency chains', async () => {
  const baseAtom = atom(1)
  const derived1 = atom((get) => get(baseAtom) * 2)
  const derived2 = atom((get) => get(derived1) + 1)
  const asyncDerived = atom(async (get) => {
    const value = get(derived2)
    await sleep(100)
    return value * 2
  })
  const store = createStore()

  store.get(asyncDerived)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(asyncDerived)).resolves.toBe(6)

  store.set(baseAtom, 2)
  store.get(asyncDerived)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(asyncDerived)).resolves.toBe(10)
})

it('can read sync derived atom in write without initializing', () => {
  const store = createStore()
  const a = atom(0)
  const b = atom((get) => get(a) + 1)
  const c = atom(null, (get, set) => set(a, get(b)))
  store.set(c)
  expect(store.get(a)).toBe(1)
  store.set(c)
  // note: this is why write get needs to update deps
  expect(store.get(a)).toBe(2)
})

it('can read in write function without changing dependencies', () => {
  // https://github.com/pmndrs/jotai/discussions/2789
  const a = atom(0)
  let bReadCount = 0
  const b = atom(
    (get) => {
      ++bReadCount
      return get(a)
    },
    () => {},
  )
  let bIsMounted = false
  b.onMount = () => {
    bIsMounted = true
  }
  const c = atom((get) => get(a))
  const w = atom(null, (get, set) => {
    expect(bReadCount).toBe(0)
    const bValue = get(b)
    expect(bReadCount).toBe(1)
    set(a, bValue + 1)
    expect(bReadCount).toBe(1)
  })

  const store = createStore()
  store.sub(c, () => {}) // mounts c,a
  store.set(w)
  expect(bIsMounted).toBe(false)
})

it('can cache reading an atom in write function (without mounting)', () => {
  let aReadCount = 0
  const a = atom(() => {
    ++aReadCount
    return 'a'
  })
  const w = atom(null, (get) => get(a))
  const store = createStore()
  store.set(w)
  expect(aReadCount).toBe(1)
  store.set(w)
  expect(aReadCount).toBe(1)
})

it('can cache reading an atom in write function (with mounting)', () => {
  let aReadCount = 0
  const a = atom(() => {
    ++aReadCount
    return 'a'
  })
  const w = atom(null, (get) => get(a))
  const store = createStore()
  store.sub(a, () => {}) // mounts a
  store.set(w)
  expect(aReadCount).toBe(1)
  store.set(w)
  expect(aReadCount).toBe(1)
})

it('batches sync writes', () => {
  const a = atom(0)
  const b = atom((get) => get(a))
  const fetch = vi.fn()
  const c = atom((get) => fetch(get(a)))
  const w = atom(null, (get, set) => {
    set(a, 1)
    expect(get(b)).toBe(1)
    expect(fetch).toHaveBeenCalledTimes(0)
  })
  const store = createStore()
  store.sub(b, () => {})
  store.sub(c, () => {})
  fetch.mockClear()
  store.set(w)
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch).toBeCalledWith(1)
  expect(store.get(a)).toBe(1)
})

it('reconciles dynamic dependencies changed by an eager read in write', () => {
  const base = atom(1)
  const derived = atom((get) => get(atom((get) => get(base))))
  const w = atom(null, (get, set) => {
    set(base, 2)
    expect(get(derived)).toBe(2)
  })
  const store = createStore()
  const listener = vi.fn()
  store.sub(derived, listener)
  store.set(w)
  expect(store.get(derived)).toBe(2)
  expect(listener).toHaveBeenCalledTimes(1)
  store.set(base, 3)
  expect(store.get(derived)).toBe(3)
  expect(listener).toHaveBeenCalledTimes(2)
  store.set(base, 4)
  expect(store.get(derived)).toBe(4)
  expect(listener).toHaveBeenCalledTimes(3)
})

it('reconciles dynamic dependencies even if the derived value is unchanged', () => {
  const base = atom(1)
  const derived = atom((get) =>
    get(atom((get) => get(base))) > 10 ? 'big' : 'small',
  )
  const w = atom(null, (get, set) => {
    set(base, 2)
    expect(get(derived)).toBe('small')
  })
  const store = createStore()
  const listener = vi.fn()
  store.sub(derived, listener)
  store.set(w)
  expect(listener).not.toHaveBeenCalled()
  store.set(base, 20)
  expect(store.get(derived)).toBe('big')
  expect(listener).toHaveBeenCalledOnce()
})

it('mounts and unmounts dependencies added and removed asynchronously', async () => {
  const cond = atom(true)
  const a = atom(0)
  const b = atom(0)
  const onUnmountA = vi.fn()
  const onMountB = vi.fn()
  a.onMount = () => onUnmountA
  b.onMount = onMountB
  const derived = atom(async (get) => {
    const c = get(cond)
    await sleep(100)
    return c ? get(a) : get(b)
  })
  const store = createStore()
  store.sub(derived, () => {})
  await vi.advanceTimersByTimeAsync(100)
  expect(onMountB).not.toHaveBeenCalled()
  store.set(cond, false)
  await vi.advanceTimersByTimeAsync(100)
  expect(onUnmountA).toHaveBeenCalledOnce()
  expect(onMountB).toHaveBeenCalledOnce()
  store.set(b, 1)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derived)).resolves.toBe(1)
})

it('unmounts the last dependency when it is removed', () => {
  const base = atom(1)
  const onUnmount = vi.fn()
  base.onMount = () => onUnmount
  let useBase = true
  const derived = atom((get) => (useBase ? get(base) : 0))
  const store = createStore()
  store.sub(derived, () => {})
  useBase = false
  store.set(base, 2)
  expect(store.get(derived)).toBe(0)
  expect(onUnmount).toHaveBeenCalledOnce()
})

it('keeps dependencies of a newer read when an older promise settles', async () => {
  const store = createStore()
  const countAtom = atom(0)
  const useAsyncAtom = atom(false)
  const asyncAtom = atom(async () => {
    await sleep(100)
    return 'async'
  })
  const derivedAtom = atom((get) =>
    get(useAsyncAtom) ? get(asyncAtom) : get(countAtom),
  )
  store.sub(derivedAtom, () => {})
  expect(store.get(derivedAtom)).toBe(0)

  store.set(useAsyncAtom, true)
  expect(store.get(derivedAtom)).toBeInstanceOf(Promise)
  store.set(useAsyncAtom, false)
  expect(store.get(derivedAtom)).toBe(0)

  await vi.advanceTimersByTimeAsync(100)
  store.set(countAtom, 1)
  expect(store.get(derivedAtom)).toBe(1)
})

it('drops dependencies that are no longer read when a read throws', () => {
  const store = createStore()
  const failAtom = atom(false)
  const valueAtom = atom(0)
  const onUnmount = vi.fn()
  valueAtom.onMount = () => onUnmount
  const read = vi.fn()
  const derivedAtom = atom((get) => {
    read()
    if (get(failAtom)) {
      throw new Error('fail')
    }
    return get(valueAtom)
  })
  const unsub = store.sub(derivedAtom, () => {})
  store.set(failAtom, true)
  expect(() => store.get(derivedAtom)).toThrow('fail')
  expect(onUnmount).toHaveBeenCalledOnce()

  unsub()
  store.set(valueAtom, 1)
  read.mockClear()
  expect(() => store.get(derivedAtom)).toThrow('fail')
  expect(read).not.toHaveBeenCalled()
})

it('keeps a dependency up to date after a superseded read adds it back to a failed read', async () => {
  const store = createStore()
  const modeAtom = atom<'value' | 'async' | 'fail'>('value')
  const valueAtom = atom(0)
  const derivedAtom = atom((get) => {
    const mode = get(modeAtom)
    if (mode === 'fail') {
      throw new Error('fail')
    }
    return mode === 'async'
      ? sleep(100).then(() => get(valueAtom))
      : get(valueAtom)
  })
  store.sub(derivedAtom, () => {})
  store.set(modeAtom, 'async')
  const supersededValue = store.get(derivedAtom)
  store.set(modeAtom, 'fail')
  expect(() => store.get(derivedAtom)).toThrow('fail')
  await vi.advanceTimersByTimeAsync(100)
  await expect(supersededValue).resolves.toBe(0)

  store.set(modeAtom, 'value')
  store.set(valueAtom, 1)
  expect(store.get(derivedAtom)).toBe(1)
})

it('keeps a dependency up to date after a superseded read adds it back', async () => {
  const store = createStore()
  const modeAtom = atom<'value' | 'async' | 'none'>('value')
  const valueAtom = atom(0)
  const derivedAtom = atom((get) => {
    const mode = get(modeAtom)
    if (mode === 'async') {
      return sleep(100).then(() => get(valueAtom))
    }
    return mode === 'value' ? get(valueAtom) : null
  })
  store.sub(derivedAtom, () => {})
  store.set(modeAtom, 'async')
  store.set(modeAtom, 'none')
  await vi.advanceTimersByTimeAsync(100)

  store.set(modeAtom, 'value')
  store.set(valueAtom, 1)
  expect(store.get(derivedAtom)).toBe(1)
})

it('keeps an old dependency mounted until the latest promise settles', async () => {
  const store = createStore()
  const oldAtom = atom(0)
  const onUnmount = vi.fn()
  oldAtom.onMount = () => onUnmount
  const rowAtoms: Atom<unknown>[] = [
    oldAtom,
    atom(sleep(100)),
    atom(sleep(200)),
    atom(sleep(300)),
  ]
  const indexAtom = atom(0)
  const read = vi.fn()
  const derivedAtom = atom((get) => {
    read()
    return get(rowAtoms[get(indexAtom)]!)
  })
  store.sub(derivedAtom, () => {})
  store.set(indexAtom, 1)
  store.set(indexAtom, 2)
  await vi.advanceTimersByTimeAsync(100)
  store.set(indexAtom, 3)
  await vi.advanceTimersByTimeAsync(100)
  expect(onUnmount).not.toHaveBeenCalled()
  read.mockClear()
  store.set(oldAtom, 1)
  expect(read).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(100)
  expect(onUnmount).toHaveBeenCalledOnce()
})

it('keeps dependencies of a newer read that returns the same promise', async () => {
  const store = createStore()
  const promise = sleep(100)
  const aAtom = atom<unknown>(promise)
  const bAtom = atom<unknown>(promise)
  const useAAtom = atom(true)
  const derivedAtom = atom((get) => get(get(useAAtom) ? aAtom : bAtom))
  store.sub(derivedAtom, () => {})
  store.set(useAAtom, false)
  store.set(useAAtom, true)
  await vi.advanceTimersByTimeAsync(100)
  store.set(aAtom, 'updated')
  expect(store.get(derivedAtom)).toBe('updated')
})

it('does not remount a dependency that every read gets after an await', async () => {
  const store = createStore()
  const countAtom = atom(0)
  const valueAtom = atom(0)
  const onMount = vi.fn()
  valueAtom.onMount = onMount
  const derivedAtom = atom(async (get) => {
    const count = get(countAtom)
    await sleep(100)
    return count + get(valueAtom)
  })
  store.sub(derivedAtom, () => {})
  await vi.advanceTimersByTimeAsync(100)
  store.set(countAtom, 1)
  await vi.advanceTimersByTimeAsync(50)
  store.set(countAtom, 2)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe(2)
  expect(onMount).toHaveBeenCalledOnce()
})

it('does not remount a dependency when a superseded read settles before a newer read gets it', async () => {
  const store = createStore()
  const countAtom = atom(0)
  const valueAtom = atom(0)
  const onMount = vi.fn()
  valueAtom.onMount = onMount
  const derivedAtom = atom(async (get) => {
    const count = get(countAtom)
    await sleep(100)
    const value = get(valueAtom)
    await sleep(100)
    return count + value
  })
  store.sub(derivedAtom, () => {})
  await vi.advanceTimersByTimeAsync(200)
  store.set(countAtom, 1)
  await vi.advanceTimersByTimeAsync(150)
  store.set(countAtom, 2)
  await vi.advanceTimersByTimeAsync(200)
  await expect(store.get(derivedAtom)).resolves.toBe(2)
  expect(onMount).toHaveBeenCalledOnce()
})

it('does not restart a pending read when a dependency it has yet to get changes', async () => {
  const store = createStore()
  const countAtom = atom(0)
  const valueAtom = atom(0)
  const read = vi.fn()
  const derivedAtom = atom(async (get) => {
    read()
    const count = get(countAtom)
    await sleep(100)
    return count + get(valueAtom)
  })
  store.sub(derivedAtom, () => {})
  await vi.advanceTimersByTimeAsync(100)
  store.set(countAtom, 1)
  read.mockClear()
  store.set(valueAtom, 10)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe(11)
  expect(read).not.toHaveBeenCalled()
})

it('tracks a dependency that a superseded read gets for a newer read', async () => {
  const store = createStore()
  const triggerAtom = atom(0)
  const valueAtom = atom('a')
  let cache: Promise<string> | undefined
  const derivedAtom = atom(async (get) => {
    get(triggerAtom)
    cache ||= sleep(100).then(() => {
      cache = undefined
      return get(valueAtom)
    })
    return cache
  })
  store.sub(derivedAtom, () => {})
  store.set(triggerAtom, 1)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe('a')
  store.set(valueAtom, 'b')
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe('b')
})

it('keeps an existing dependency that an older read gets for a reused promise', async () => {
  const store = createStore()
  const modeAtom = atom(0)
  const valueAtom = atom('a')
  let cache: Promise<string> | undefined
  const derivedAtom = atom((get) => {
    if (get(modeAtom) === 0) {
      return get(valueAtom)
    }
    cache ||= sleep(100).then(() => {
      cache = undefined
      return get(valueAtom)
    })
    return cache
  })
  store.sub(derivedAtom, () => {})
  store.set(modeAtom, 1)
  store.set(modeAtom, 2)
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe('a')
  store.set(valueAtom, 'b')
  await vi.advanceTimersByTimeAsync(100)
  await expect(store.get(derivedAtom)).resolves.toBe('b')
})

it('does not hide a change that a superseded read gets first', async () => {
  const store = createStore()
  const isAsyncAtom = atom(true)
  const baseAtom = atom('a')
  const valueAtom = atom((get) => get(baseAtom))
  const derivedAtom = atom((get) =>
    get(isAsyncAtom) ? sleep(100).then(() => get(valueAtom)) : get(valueAtom),
  )
  store.get(derivedAtom)
  store.set(isAsyncAtom, false)
  expect(store.get(derivedAtom)).toBe('a')
  store.set(baseAtom, 'b')
  await vi.advanceTimersByTimeAsync(100)
  expect(store.get(derivedAtom)).toBe('b')
})

it('does not call onMount for a dependency mounted and unmounted within one write', () => {
  const sel = atom(true)
  const a = atom(0)
  const b = atom(1)
  const onMount = vi.fn()
  const onUnmount = vi.fn()
  b.onMount = () => {
    onMount()
    return onUnmount
  }
  const derived = atom((get) => (get(sel) ? get(a) : get(b)))
  const w = atom(null, (get, set) => {
    set(sel, false)
    expect(get(derived)).toBe(1)
    set(sel, true)
    expect(get(derived)).toBe(0)
  })
  const store = createStore()
  store.sub(derived, () => {})
  store.set(w)
  expect(onMount).not.toHaveBeenCalled()
  expect(onUnmount).not.toHaveBeenCalled()
})

it('calls onMount once for a dependency removed and re-added within one write', () => {
  const sel = atom(true)
  const a = atom(0)
  const b = atom(1)
  const onMount = vi.fn()
  const onUnmount = vi.fn()
  b.onMount = () => {
    onMount()
    return onUnmount
  }
  const derived = atom((get) => (get(sel) ? get(a) : get(b)))
  const w = atom(null, (get, set) => {
    set(sel, false)
    expect(get(derived)).toBe(1)
    set(sel, true)
    expect(get(derived)).toBe(0)
    set(sel, false)
    expect(get(derived)).toBe(1)
  })
  const store = createStore()
  const unsub = store.sub(derived, () => {})
  store.set(w)
  expect(onMount).toHaveBeenCalledOnce()
  expect(onUnmount).not.toHaveBeenCalled()
  unsub()
  expect(onUnmount).toHaveBeenCalledOnce()
})

it('does not call onMount for a dependency unmounted by a listener before callbacks flush', () => {
  const sel = atom(true)
  const a = atom(0)
  const b = atom(1)
  const onMount = vi.fn()
  const onUnmount = vi.fn()
  b.onMount = () => {
    onMount()
    return onUnmount
  }
  const derived = atom((get) => (get(sel) ? get(a) : get(b)))
  const store = createStore()
  const unsub = store.sub(derived, () => unsub())
  store.set(sel, false)
  expect(onMount).not.toHaveBeenCalled()
  expect(onUnmount).not.toHaveBeenCalled()
})

// Using `store` in a write function is unsupported and may change.
// This test only checks internal behavior.
it('keeps a dependent up to date after an unsubscribe inside a write', () => {
  const base = atom(0)
  const derived = atom((get) => get(base))
  const outer = atom((get) => get(derived))
  const store = createStore()
  const unsub = store.sub(derived, () => {})
  store.set(
    atom(null, (_get, set) => {
      set(base, 1)
      unsub()
    }),
  )
  store.set(base, 0)
  store.sub(outer, () => {})
  store.set(base, 5)
  expect(store.get(outer)).toBe(5)
})

// Using `store` in a write function is unsupported and may change.
// This test only checks internal behavior.
it('does not notify a listener subscribed after a write that unsubscribed', () => {
  const base = atom(0)
  const derived = atom((get) => get(base))
  const store = createStore()
  const unsub = store.sub(derived, () => {})
  const w = atom(null, (_get, set) => {
    set(base, 1)
    unsub()
  })
  store.set(w)
  const listener = vi.fn()
  store.sub(derived, listener)
  expect(listener).not.toHaveBeenCalled()
  store.set(base, 2)
  expect(listener).toHaveBeenCalledOnce()
})

// Using `store` in a write function is unsupported and may change.
// This test only checks internal behavior.
it('keeps the invalidation of a pending atom unmounted inside a write', async () => {
  const base = atom(0)
  const signals: AbortSignal[] = []
  const derived = atom(async (get, { signal }) => {
    const value = get(base)
    signals.push(signal)
    await Promise.resolve()
    return value
  })
  const store = createStore()
  const unsub = store.sub(derived, () => {})
  store.set(
    atom(null, (_get, set) => {
      set(base, 1)
      unsub()
    }),
  )
  expect(signals).toHaveLength(2)
  expect(signals[0]!.aborted).toBe(true)
  await expect(store.get(derived)).resolves.toBe(1)
})

// Using `store` in a write function is unsupported and may change.
// The `store.get` cases only check internal behavior.
describe.each(['get', 'store.get'] as const)(
  'eager read in write with %s',
  (reader) => {
    it('keeps a dependent up to date', () => {
      const base = atom(1)
      const derived = atom((get) => get(atom((get) => get(base))))
      const dependent = atom((get) => get(derived))
      const store = createStore()
      store.sub(derived, () => {})
      store.sub(dependent, () => {})
      const w = atom(null, (get, set) => {
        const read = reader === 'get' ? get : store.get
        set(base, 2)
        read(derived)
        set(base, 3)
      })
      store.set(w)
      expect(store.get(derived)).toBe(3)
      expect(store.get(dependent)).toBe(3)
    })

    it('propagates through a dependency that is dropped and added back', () => {
      const a = atom(1)
      const b = atom(1)
      const sel = atom(true)
      const inner = atom((get) => get(a) + get(b))
      const outer = atom((get) => (get(sel) ? get(inner) : 0))
      const store = createStore()
      store.sub(outer, () => {})
      const w = atom(null, (get, set) => {
        const read = reader === 'get' ? get : store.get
        set(a, 2)
        set(sel, false)
        read(outer)
      })
      store.set(w)
      store.set(sel, true)
      store.set(b, 5)
      expect(store.get(outer)).toBe(7)
    })

    it('recomputes a newly mounted dependency that changes later', () => {
      const base = atom(0)
      const useMiddle = atom(false)
      const source = atom((get) => get(base) + 1)
      const middle = atom((get) => get(source) * 10)
      const outer = atom((get) => (get(useMiddle) ? get(middle) : 0))
      const store = createStore()
      store.sub(source, () => {})
      store.sub(outer, () => {})
      const w = atom(null, (get, set) => {
        const read = reader === 'get' ? get : store.get
        set(base, 1)
        set(useMiddle, true)
        read(outer)
        set(base, 2)
      })
      store.set(w)
      expect(store.get(outer)).toBe(30)
    })
  },
)
