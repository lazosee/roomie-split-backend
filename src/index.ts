import { Hono } from "hono/quick";
import type { IVariables, SyncMutation } from "./types.js";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { customPrint } from "./lib/logger.js";
import onboardingRouter from "./routes/onboarding.router.js";

const app = new Hono<{ Bindings: Cloudflare.Env; Variables: IVariables }>();

// Middleware
app.use("*", cors({}));
app.use("*", logger(customPrint));

app.route("/", onboardingRouter);

app.post("/api/sync", async (c) => {
  const { mutations }: { mutations: SyncMutation[] } = await c.req.json();

  console.log(mutations);

  if (!mutations || !Array.isArray(mutations)) {
    return c.json({ error: "Invalid payload structure" }, 400);
  }

  const processedMutationIds: string[] = [];

  // We process mutations sequentially or group them inside a batch transaction.
  // To perform Last-Write-Wins validation in a pure D1 serverless environment,
  // we check the existing database timestamp before writing.
  for (const mutation of mutations) {
    const { action, payload, id: mutationId } = mutation;

    try {
      if (action === "CREATE_EXPENSE") {
        // Insert if it doesn't exist. If it exists, do nothing (handled by update)
        await c.env.DB.prepare(
          `INSERT INTO expenses (id, house_id, payer_id, amount, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        )
          .bind(
            payload.id,
            payload.house_id,
            payload.payer_id,
            payload.amount,
            payload.description,
            payload.created_at ?? payload.updated_at,
            payload.updated_at,
          )
          .run();

        processedMutationIds.push(mutationId);
      } else if (action === "UPDATE_EXPENSE" || action === "DELETE_EXPENSE") {
        // Fetch the current version on the server to handle conflict check
        const currentRecord = await c.env.DB.prepare(
          "SELECT updated_at FROM expenses WHERE id = ? LIMIT 1",
        )
          .bind(payload.id)
          .first<{ updated_at: number }>();

        // Conflict checking: If the server record exists AND its timestamp is
        // newer than the incoming client modification, discard the incoming change.
        if (currentRecord && currentRecord.updated_at > payload.updated_at) {
          // log conflict but mark it as processed so the client clears its outbox loop queue
          console.info(
            `Conflict detected for record ${payload.id}. Server version is newer. Dropping mutation.`,
          );
          processedMutationIds.push(mutationId);
          continue;
        }

        if (action === "UPDATE_EXPENSE") {
          await c.env.DB.prepare(
            `UPDATE expenses
                        SET amount = COALESCE(?, amount),
                            description = COALESCE(?, description),
                            updated_at = ?
                        WHERE id = ?`,
          )
            .bind(
              payload.amount,
              payload.description,
              payload.updated_at,
              payload.id,
            )
            .run();
        } else {
          // Soft delete to propagate deletion back down to other offline clients
          await c.env.DB.prepare(
            "UPDATE expenses SET deleted = 1, updated_at = ? WHERE id = ?",
          )
            .bind(payload.updated_at, payload.id)
            .run();
        }

        processedMutationIds.push(mutationId);
      }
    } catch (err) {
      console.error(`Failed to process mutation ${mutationId}:`, err);
      //   Skip appending to processedMutationIds so the client retries this specific item later
    }
  }

  //   Return the list of sync IDs the client can safely delete from its local outbox
  return c.json({
    success: true,
    processed_ids: processedMutationIds,
  });
});

export default app;
