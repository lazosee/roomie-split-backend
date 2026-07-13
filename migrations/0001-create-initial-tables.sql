-- 1.HOUSES TABLE
-- Represents the shared living space profile container
CREATE TABLE houses (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    invite_code TEXT UNIQUE NOT NULL,   -- Short unique alpha-numeric hash for joining houses
    created_at INTEGER NOT NULL,    -- Unix millisecond epoch timestamp
    updated_at INTEGER NOT NULL
);


-- 2. USERS TABLE
-- Stores profile mappings. A user belongs to one house profile at a time.
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    house_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    avatar_url TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY(house_id) REFERENCES houses(id) ON DELETE CASCADE
);


-- 3. EXPENSES TABLE
-- The master bill ledger tracking who paid the initial lump sum amount up front.
CREATE TABLE expenses (
    id TEXT PRIMARY KEY,
    house_id TEXT NOT NULL,
    payer_id TEXT NOT NULL, -- The user who paid the bill out-of-pocket
    amount INTEGER NOT NULL,   -- Total cost stored as integer in cents
    description TEXT NOT NULL,  -- e.g. "Liquid detergent & dish sponge"
    category TEXT DEFAULT 'general',    -- e.g. "groceries", "utilities", "supplies"
    deleted INTEGER DEFAULT 0,  -- 1 = Soft Deleted Offline. Propagates changes down to client safely.
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,    -- Essential for server-side Last-Write-Wins logic
    FOREIGN KEY(house_id) REFERENCES houses(id) ON DELETE CASCADE,
    FOREIGN KEY(payer_id) REFERENCES users(id) ON DELETE RESTRICT
);


-- 4. EXPENSE SPLITS TABLE
-- The bridge table breaking down exactly how much each roommate owes for a specific expense.
CREATE TABLE expense_splits (
    id TEXT PRIMARY KEY,
    expense_id TEXT NOT NULL,
    user_id TEXT NOT NULL,  -- The roommate who owes a share of this expense
    owed_amount INTEGER NOT NULL,   -- Individual broken down allocation slice
    is_settled INTEGER DEFAULT 0,   -- 1 = Marked as fully repaid back to the original payer
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY(expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
    UNIQUE(expense_id, user_id)  -- Guarantees a roommate isn't billed twice for a single expense
);


-- 5. PERFORMANCE & CONCURRENCY INDEXES
-- Essential optimization markers to ensure fast querying as tables grow.
CREATE INDEX idx_users_house On users(house_id);
CREATE INDEX idx_expenses_house On expenses(house_id);
CREATE INDEX idx_splits_user ON expense_splits(user_id);
CREATE INDEX idx_splits_expense ON expense_splits(expense_id);

