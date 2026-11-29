CREATE TABLE tasks (
    id uuid PRIMARY KEY,
    "ownerLogin" text NOT NULL,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    done boolean NOT NULL DEFAULT false,
    "runId" varchar(64) NOT NULL CHECK ("runId" <> '' AND "runId" !~ '[^A-Za-z0-9_-]'),
    "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX tasks_owner_run_created ON tasks ("ownerLogin", "runId", "createdAt", id);
