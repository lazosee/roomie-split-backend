import { Hono } from "hono/tiny";
import type { UserPayload, IVariables } from "../types.js";
import { generateSecureCode } from "../lib/codes.js";

const onboarding = new Hono<{
  Bindings: Cloudflare.Env;
  Variables: IVariables;
}>();

// 1. CREATE A NEW HOUSE
//  Initiated by the first roommate who sets up the space
onboarding.post("/api/houses", async (c) => {
  const { id, name } = await c.req.json<{ id: string; name: string }>();

  if (!id || !name) {
    return c.json({ error: "Missing house id or name" }, 400);
  }

  const now = Date.now();

  let inviteCode = generateSecureCode();
  let isUnique = false;

  try {
    // Ensure the invite code is unique
    while (!isUnique) {
      const exists = await c.env.DB.prepare(
        "SELECT id FROM houses WHERE invite_code = ?",
      )
        .bind(inviteCode)
        .first<{ id: string }>();
      if (!exists) {
        isUnique = true;
      } else {
        inviteCode = generateSecureCode();
      }
    }

    // Create the new house
    await c.env.DB.prepare(
      `INSERT INTO houses (id, name, invite_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(id, name, inviteCode, now, now)
      .run();

    return c.json({ success: true, id, invite_code: inviteCode });
  } catch (err) {
    console.error("Error creating house:", err);
    return c.json({ error: "Database transaction execution failed" }, 500);
  }
});

// 2. REGISTER OR UPDATE A USER
// Handles standard profile setup on the mobile device.
onboarding.post("/api/users", async (c) => {
  const payload = await c.req.json<UserPayload>();

  if (!payload.id || !payload.house_id || !payload.name) {
    return c.json({ error: "Missing required user parameters" }, 400);
  }

  const now = Date.now();

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, house_id, name, email, avatar_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET 
            name = excluded.name,
            email = COALESCE(excluded.email, email)
            avatar_url = COALESCE(excluded.avatar_url, avatar_url)
            updated_at = ?`,
    )
      .bind(
        payload.id,
        payload.house_id,
        payload.name,
        payload.email || null,
        payload.avatar_url || null,
        now,
        now,
        now,
      )
      .run();

    return c.json({ success: true });
  } catch (err) {
    console.error(err);
    return c.json({ error: "Failed to create/update user profile" }, 500);
  }
});

// 3. JOIN A HOUSE VIA INVITE CODE
// Look up a house using the unique short code string to return the profile mapping.
onboarding.get("/api/houses/join/:invite_code", async (c) => {
  const inviteCode = c.req.param("invite_code").toUpperCase();

  try {
    const house = await c.env.DB.prepare(
      "SELECT id, name FROM houses WHERE invite_code = ?",
    )
      .bind(inviteCode)
      .first<{ id: string; name: string }>();

    if (!house) {
      return c.json({ error: "Invalid or expired invite code" }, 404);
    }

    return c.json({
      success: true,
      house_id: house.id,
      house_name: house.name,
    });
  } catch (err) {
    return c.json({ error: "Failed to verify invite code" }, 500);
  }
});

// 4. FETCH THE WHOLE HOUSE STATE (Initial Client Cold Bootstrap)
// When a user logs in for the first time or flashes their app data clean,
// they request the entire active state dataset for their specific house profile.
onboarding.get("/api/houses/:house_id/dashboard", async (c) => {
  const houseId = c.req.param("house_id");

  try {
    // Run multiple read preparations  concurrently accross the cluster edge
    const [roommates, activeExpenses] = await Promise.all([
      c.env.DB.prepare(
        "SELECT id, name, email, avatar_url FROM users WHERE house_id = ?",
      )
        .bind(houseId)
        .all<{
          id: string;
          name: string;
          email?: string | null;
          avatar_url?: string | null;
        }>(),

      c.env.DB.prepare(
        "SELECT * FROM expenses WHERE house_id = ? AND deleted = 0",
      )
        .bind(houseId)
        .all(),
    ]);

    return c.json({
      roommates: roommates.results,
      expenses: activeExpenses.results,
    });
  } catch (err) {
    console.error(err);
    return c.json({ error: "Failed to pull absolute sync snapshot" }, 500);
  }
});

export default onboarding;
