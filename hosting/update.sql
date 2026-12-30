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

-- Keep access to scorecards separate from account-owned performance totals.
CREATE TABLE IF NOT EXISTS career_visibility (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS career_result (
 player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 source TEXT NOT NULL, link TEXT NOT NULL, stats TEXT NOT NULL, changed INTEGER NOT NULL,
 PRIMARY KEY(player_id,source)
);
CREATE INDEX IF NOT EXISTS slot_by_player ON appearance_slot(player_id,match_id);
CREATE VIEW IF NOT EXISTS linked_score AS
 SELECT s.player_id, l.id AS link, l.changed, l.snapshot, s.slot
 FROM appearance_slot s JOIN live_match l ON l.id=s.match_id WHERE l.closed=0
 UNION ALL
 SELECT json_extract(l.snapshot,'$.scorer.id'),l.id,l.changed,l.snapshot,json_extract(l.snapshot,'$.scorer.slot')
 FROM live_match l WHERE l.closed=0 AND json_extract(l.snapshot,'$.scorer.id') IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM appearance_slot a WHERE a.match_id=l.id
 AND (a.player_id=json_extract(l.snapshot,'$.scorer.id') OR a.slot=json_extract(l.snapshot,'$.scorer.slot')));
-- Archive only played finals, in the same statement that erases the live snapshot.
CREATE TRIGGER IF NOT EXISTS archive_final BEFORE UPDATE OF closed ON live_match
WHEN OLD.closed=0 AND NEW.closed=1 AND json_extract(OLD.snapshot,'$.final')=1
BEGIN
 INSERT INTO career_result(player_id,source,link,stats,changed)
 SELECT a.player_id,coalesce(json_extract(a.snapshot,'$.source'),a.link),a.link,
 json_extract(a.snapshot,'$.slots."'||a.slot||'"'),a.changed
 FROM linked_score a JOIN player p ON p.id=a.player_id
 WHERE a.link=OLD.id AND json_extract(a.snapshot,'$.slots."'||a.slot||'".sets')>0
 ON CONFLICT(player_id,source) DO UPDATE SET link=excluded.link,stats=excluded.stats,changed=excluded.changed
 WHERE excluded.changed>=career_result.changed;
END;
CREATE TRIGGER IF NOT EXISTS clear_closed_checkins AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM appearances WHERE match_id=NEW.id; END;
CREATE TABLE IF NOT EXISTS personal_backup (
 player_id TEXT PRIMARY KEY REFERENCES player(id) ON DELETE CASCADE,
 version TEXT NOT NULL, body TEXT NOT NULL, changed INTEGER NOT NULL
);

-- Removing confirmation overrides an initial roster selection even after a rejoin.
CREATE TABLE IF NOT EXISTS manual_checkin (
 match_id TEXT NOT NULL REFERENCES live_match(id) ON DELETE CASCADE,
 player_id TEXT NOT NULL REFERENCES player(id) ON DELETE CASCADE,
 PRIMARY KEY(match_id,player_id)
);
CREATE TRIGGER IF NOT EXISTS require_manual_confirmation AFTER UPDATE OF approved ON appearances
WHEN NEW.approved=0 AND OLD.approved=1
BEGIN INSERT OR IGNORE INTO manual_checkin VALUES(NEW.match_id,NEW.player_id); END;
CREATE TRIGGER IF NOT EXISTS clear_manual_checkins AFTER UPDATE OF closed ON live_match
WHEN NEW.closed=1 BEGIN DELETE FROM manual_checkin WHERE match_id=NEW.id; END;
