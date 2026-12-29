CREATE TABLE IF NOT EXISTS wa_pending (
 proof TEXT PRIMARY KEY, challenge TEXT UNIQUE NOT NULL, sender TEXT, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wa_expiry ON wa_pending(expires);
CREATE TABLE IF NOT EXISTS player_photo (
 id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE, jpeg TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS match_photo (
 id TEXT PRIMARY KEY REFERENCES live_match(id) ON DELETE CASCADE, jpeg TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS clear_match_photo AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM match_photo WHERE id=NEW.id; END;

-- Optional exact-number lookup. Absence is private.
CREATE TABLE IF NOT EXISTS number_lookup (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS appearance_slot (
 match_id TEXT NOT NULL, player_id TEXT NOT NULL, slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 23),
 PRIMARY KEY(match_id,player_id), UNIQUE(match_id,slot),
 FOREIGN KEY(match_id,player_id) REFERENCES appearances(match_id,player_id) ON DELETE CASCADE
);
CREATE TRIGGER IF NOT EXISTS confirm_slot AFTER INSERT ON appearance_slot
BEGIN UPDATE appearances SET approved=1 WHERE match_id=NEW.match_id AND player_id=NEW.player_id; END;
CREATE TRIGGER IF NOT EXISTS release_slot AFTER UPDATE OF approved ON appearances WHEN NEW.approved=0
BEGIN DELETE FROM appearance_slot WHERE match_id=NEW.match_id AND player_id=NEW.player_id; END;
CREATE TABLE IF NOT EXISTS public_draw (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 rev INTEGER NOT NULL, body TEXT, changed INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS draw_latest ON public_draw(changed DESC);
CREATE TABLE IF NOT EXISTS recovery_code (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE,
 digest TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS password_changed AFTER UPDATE OF password_scrypt_v1 ON phone_account
BEGIN
 DELETE FROM recovery_code WHERE player_id=NEW.player_id;
 DELETE FROM player_session WHERE player_id=NEW.player_id;
END;
CREATE INDEX IF NOT EXISTS scorer_matches ON live_match(json_extract(snapshot,'$.scorer.id'),closed);
