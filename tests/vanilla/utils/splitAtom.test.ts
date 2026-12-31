import { expect, it, vi } from 'vitest'
import { atom, createStore } from 'jotai/vanilla'
import { splitAtom } from 'jotai/vanilla/utils'

it('recovers after the key extractor throws', () => {
  const store = createStore()
  const arrAtom = atom([{ id: 0 }])
  const splittedAtom = splitAtom(arrAtom, (item) => {
    if (item.id === 0) {
      throw new Error('zero not allowed')
    }
    return item.id
  })

  expect(() => store.get(splittedAtom)).toThrow('zero not allowed')

  store.set(arrAtom, [{ id: 1 }])
  expect(store.get(splittedAtom).map(store.get)).toEqual([{ id: 1 }])

  store.set(arrAtom, [{ id: 1 }, { id: 2 }])
  expect(store.get(splittedAtom).map(store.get)).toEqual([{ id: 1 }, { id: 2 }])
})

it('notifies subscribers when it recovers after the array atom throws', () => {
  const store = createStore()
  const countAtom = atom(1)
  const arrAtom = atom((get) => {
    const count = get(countAtom)
    if (count === 0) {
      throw new Error('zero not allowed')
    }
    return Array.from({ length: count }, (_, index) => index)
  })
  const splittedAtom = splitAtom(arrAtom)
  const listener = vi.fn()
  store.sub(splittedAtom, listener)
  expect(store.get(splittedAtom)).toHaveLength(1)

  store.set(countAtom, 0)
  expect(() => store.get(splittedAtom)).toThrow('zero not allowed')
  listener.mockClear()

  store.set(countAtom, 2)
  expect(listener).toHaveBeenCalledTimes(1)
  expect(store.get(splittedAtom)).toHaveLength(2)

  store.set(countAtom, 3)
  expect(listener).toHaveBeenCalledTimes(2)
  expect(store.get(splittedAtom)).toHaveLength(3)
})
