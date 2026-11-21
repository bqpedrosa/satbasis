import type { Page } from "@playwright/test";

const DEFAULT_DELAY_MS = 700;

export const slowClear = (page: Page, delayMs = DEFAULT_DELAY_MS) =>
  page.addInitScript((delay: number) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      IDBTransaction.prototype,
      "oncomplete",
    );
    const setCompletion = descriptor?.set;

    if (!setCompletion) {
      throw new Error("IDBTransaction.oncomplete has no setter to wrap");
    }

    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: descriptor.get,
      set(handler: ((this: IDBTransaction, event: Event) => void) | null) {
        if (typeof handler !== "function") {
          setCompletion.call(this, handler);
          return;
        }

        const transaction = this as IDBTransaction;

        setCompletion.call(
          transaction,
          function (this: IDBTransaction, event: Event) {
            if (transaction.mode !== "readwrite") {
              handler.call(transaction, event);
              return;
            }

            setTimeout(() => {
              handler.call(transaction, event);
            }, delay);
          },
        );
      },
    });
  }, delayMs);
