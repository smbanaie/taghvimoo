-- Forward-compatible migration (part 1/2): add OPERATOR enum label in its own commit
-- to avoid PostgreSQL 55P04 ("unsafe use of new value of enum type") when referenced
-- as a column default in the follow-up migration.

ALTER TYPE "BusinessMemberRole" ADD VALUE IF NOT EXISTS 'OPERATOR';
