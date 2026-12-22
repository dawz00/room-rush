-- Development / staging seed notes.
-- Production NEVER includes fake players or fake leaderboard rows.
-- Use `scripts/e2e-test.mjs` to create real Auth test users flagged `is_test = true`
-- (automatically excluded from Global and Weekly leaderboards).
select 'room-rush seed ready' as status;
