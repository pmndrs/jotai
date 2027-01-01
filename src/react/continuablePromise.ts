import {
  INTERNAL_getBuildingBlocksRev5 as INTERNAL_getBuildingBlocks,
  INTERNAL_KEY_registerAbortHandler as KEY_registerAbortHandler,
} from '../vanilla/internals.js'
import type { INTERNAL_Store as Store } from '../vanilla/internals.js'
import type { Atom } from '../vanilla.js'

export const isPromiseLike = (x: unknown): x is PromiseLike<unknown> =>
  typeof (x as PromiseLike<unknown>)?.then === 'function'

type ContinuablePromiseMap = WeakMap<PromiseLike<unknown>, Promise<unknown>>

const storeMap = new WeakMap<
  Store,
  WeakMap<Atom<unknown>, ContinuablePromiseMap>
>()

const getContinuablePromiseMap = (
  store: Store,
  atom: Atom<unknown>,
): ContinuablePromiseMap => {
  let atomMap = storeMap.get(store)
  if (!atomMap) {
    atomMap = new WeakMap()
    storeMap.set(store, atomMap)
  }
  let continuablePromiseMap = atomMap.get(atom)
  if (!continuablePromiseMap) {
    continuablePromiseMap = new WeakMap()
    atomMap.set(atom, continuablePromiseMap)
  }
  return continuablePromiseMap
}

export const createContinuablePromise = <T>(
  store: Store,
  atom: Atom<PromiseLike<T> | T>,
  promise: PromiseLike<T>,
): Promise<unknown> => {
  const buildingBlocks = INTERNAL_getBuildingBlocks(store)
  const registerAbortHandler = buildingBlocks[KEY_registerAbortHandler]
  const continuablePromiseMap = getContinuablePromiseMap(store, atom)
  let continuablePromise = continuablePromiseMap.get(promise)
  if (!continuablePromise) {
    continuablePromise = new Promise<T>((resolve, reject) => {
      let curr = promise
      const onFulfilled = (me: PromiseLike<T>) => (v: T) => {
        if (curr === me) {
          resolve(v)
        }
      }
      const onRejected = (me: PromiseLike<T>) => (e: unknown) => {
        if (curr === me) {
          reject(e)
        }
      }
      const onAbort = () => {
        continuablePromiseMap.delete(curr)
        try {
          const nextValue = store.get(atom)
          if (isPromiseLike(nextValue)) {
            continuablePromiseMap.set(nextValue, continuablePromise!)
            curr = nextValue
            nextValue.then(onFulfilled(nextValue), onRejected(nextValue))
            registerAbortHandler(
              buildingBlocks,
              store,
              atom,
              nextValue,
              onAbort,
            )
          } else {
            resolve(nextValue)
          }
        } catch (e) {
          reject(e)
        }
      }
      promise.then(onFulfilled(promise), onRejected(promise))
      registerAbortHandler(buildingBlocks, store, atom, promise, onAbort)
    })
    continuablePromiseMap.set(promise, continuablePromise)
  }
  return continuablePromise
}
