import {
  INTERNAL_getBuildingBlocksRev4 as INTERNAL_getBuildingBlocks,
  INTERNAL_KEY_registerAbortHandler as KEY_registerAbortHandler,
} from '../vanilla/internals.js'
import type { INTERNAL_Store as Store } from '../vanilla/internals.js'

export const isPromiseLike = (x: unknown): x is PromiseLike<unknown> =>
  typeof (x as PromiseLike<unknown>)?.then === 'function'

const continuablePromiseMap = new WeakMap<
  PromiseLike<unknown>,
  Promise<unknown>
>()

export const createContinuablePromise = <T>(
  store: Store,
  promise: PromiseLike<T>,
  getValue: () => PromiseLike<T> | T,
): Promise<unknown> => {
  const buildingBlocks = INTERNAL_getBuildingBlocks(store)
  const registerAbortHandler = buildingBlocks[KEY_registerAbortHandler]
  let continuablePromise = continuablePromiseMap.get(promise)
  if (!continuablePromise) {
    continuablePromise = new Promise<T>((resolve, reject) => {
      let curr: PromiseLike<T> | undefined = promise
      const onFulfilled = (me: PromiseLike<T>) => (v: T) => {
        if (curr === me) {
          curr = undefined
          resolve(v)
        }
      }
      const onRejected = (me: PromiseLike<T>) => (e: unknown) => {
        if (curr === me) {
          curr = undefined
          reject(e)
        }
      }
      const onAbort = () => {
        if (!curr) {
          return
        }
        continuablePromiseMap.delete(curr)
        curr = undefined
        try {
          const nextValue = getValue()
          if (isPromiseLike(nextValue)) {
            continuablePromiseMap.set(nextValue, continuablePromise!)
            curr = nextValue
            nextValue.then(onFulfilled(nextValue), onRejected(nextValue))
            registerAbortHandler(buildingBlocks, store, nextValue, onAbort)
          } else {
            resolve(nextValue)
          }
        } catch (e) {
          reject(e)
        }
      }
      promise.then(onFulfilled(promise), onRejected(promise))
      registerAbortHandler(buildingBlocks, store, promise, onAbort)
    })
    continuablePromiseMap.set(promise, continuablePromise)
  }
  return continuablePromise
}
