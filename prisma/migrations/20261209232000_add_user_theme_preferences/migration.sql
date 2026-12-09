-- Add user theme preferences (theme_style, theme_mode, theme_locked)

ALTER TABLE "users"
    ADD COLUMN IF NOT EXISTS "theme_style" VARCHAR(16) NOT NULL DEFAULT 'software',
    ADD COLUMN IF NOT EXISTS "theme_mode" VARCHAR(16) NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS "theme_locked" BOOLEAN NOT NULL DEFAULT false;
