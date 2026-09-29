import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { apiResponseError, apiResponseSuccess } from "../../lib";
import {
  classifyLedgerEventRequestBodySchema,
  type LedgerEventResponse,
  type LedgerEventsResponse,
  ledgerEventParamSchema,
  ledgerEventsQuerySchema,
  pairLedgerEventRequestBodySchema,
} from "./ledger.schema";
import {
  classifyLedgerEvent,
  listLedgerEvents,
  pairLedgerEvent,
  unpairLedgerEvent,
} from "./ledger.service";

const validateLedgerEventsQuery = zValidator(
  "query",
  ledgerEventsQuerySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid ledger query", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

const validateLedgerEventParam = zValidator(
  "param",
  ledgerEventParamSchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid ledger event id", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

const validatePairLedgerEventBody = zValidator(
  "json",
  pairLedgerEventRequestBodySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid pairing payload", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

const validateClassifyLedgerEventBody = zValidator(
  "json",
  classifyLedgerEventRequestBodySchema,
  (result, c) => {
    if (!result.success) {
      return c.json(
        apiResponseError("VALIDATION_ERROR", "Invalid classification payload", {
          issues: result.error.issues,
        }),
        400,
      );
    }
  },
);

export const ledgerRoutes = new Hono()
  .get("/events", validateLedgerEventsQuery, async (c) => {
    const query = c.req.valid("query");
    const page: LedgerEventsResponse = listLedgerEvents(query);

    return c.json(apiResponseSuccess(page), 200);
  })
  .post(
    "/events/:id/pair",
    validateLedgerEventParam,
    validatePairLedgerEventBody,
    async (c) => {
      const { id } = c.req.valid("param");
      const { counterpartId } = c.req.valid("json");
      const events: LedgerEventResponse[] = pairLedgerEvent(id, counterpartId);

      return c.json(apiResponseSuccess(events), 200);
    },
  )
  .delete("/events/:id/pair", validateLedgerEventParam, async (c) => {
    const { id } = c.req.valid("param");
    const events: LedgerEventResponse[] = unpairLedgerEvent(id);

    return c.json(apiResponseSuccess(events), 200);
  })
  .patch(
    "/events/:id/classification",
    validateLedgerEventParam,
    validateClassifyLedgerEventBody,
    async (c) => {
      const { id } = c.req.valid("param");
      const { classification, basisMinor } = c.req.valid("json");
      const event: LedgerEventResponse = classifyLedgerEvent(
        id,
        classification,
        basisMinor,
      );

      return c.json(apiResponseSuccess(event), 200);
    },
  );
