import { expect, it, vi } from 'vitest'
import { atom, createStore } from 'jotai/vanilla'
import { selectAtom } from 'jotai/vanilla/utils'

it('recovers after the selector throws', () => {
  const store = createStore()
  const baseAtom = atom(0)
  const selectedAtom = selectAtom(baseAtom, (value) => {
    if (value === 0) {
      throw new Error('zero not allowed')
    }
    return value * 2
  })

  expect(() => store.get(selectedAtom)).toThrow('zero not allowed')

  store.set(baseAtom, 1)
  expect(store.get(selectedAtom)).toBe(2)

  store.set(baseAtom, 2)
  expect(store.get(selectedAtom)).toBe(4)
})

it('notifies subscribers when it recovers after the selector throws', () => {
  const store = createStore()
  const baseAtom = atom(0)
  const selectedAtom = selectAtom(baseAtom, (value) => {
    if (value === 0) {
      throw new Error('zero not allowed')
    }
    return value * 2
  })
  const listener = vi.fn()
  const unsubscribe = store.sub(selectedAtom, listener)

  store.set(baseAtom, 1)
  expect(store.get(selectedAtom)).toBe(2)
  expect(listener).toHaveBeenCalled()

  store.set(baseAtom, 3)
  expect(store.get(selectedAtom)).toBe(6)

  unsubscribe()
})
