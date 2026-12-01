PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;

CREATE TABLE IF NOT EXISTS video_covers (
    batch_id TEXT NOT NULL,
    library_scope TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN (
        'pending', 'analyzed', 'icloud_pending', 'no_change', 'needs_review',
        'ready', 'applying', 'verified', 'restoring', 'restored'
    )),
    job_directory TEXT NOT NULL,
    asset_baseline_json TEXT,
    old_cover_status TEXT,
    old_cover_hash TEXT,
    old_frame_json TEXT,
    candidate_frame_json TEXT,
    candidate_hash TEXT,
    authorization_scope TEXT,
    recovery_plan TEXT,
    result_json TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    applied_at TEXT,
    PRIMARY KEY (batch_id, library_scope, asset_id)
);
