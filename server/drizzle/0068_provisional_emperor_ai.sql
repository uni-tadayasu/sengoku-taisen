-- AI decisions are attributed to a provisional throne, never to a fabricated
-- player or to a Regent who did not perform the action. Human approval rows
-- and their existing foreign keys/check constraints stay unchanged.
CREATE TABLE court_provisional_shogunate_decisions (
 right_id TEXT PRIMARY KEY REFERENCES shogunate_rights(id),
 abdication_id TEXT NOT NULL REFERENCES court_interim_abdication_requests(commit_token),
 applicant_id TEXT NOT NULL REFERENCES users(id),
 government_name TEXT NOT NULL,
 reason_code TEXT NOT NULL CHECK(reason_code='QUALIFIED_SHOGUNATE_RIGHT'),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 requested_at INTEGER NOT NULL CHECK(requested_at>=0),
 deadline_at INTEGER NOT NULL CHECK(deadline_at=requested_at+259200000),
 decided_at INTEGER NOT NULL CHECK(decided_at>=requested_at AND decided_at<deadline_at),
 commit_token TEXT NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE INDEX court_provisional_shogunate_history ON court_provisional_shogunate_decisions(decided_at DESC,right_id DESC);
--> statement-breakpoint
-- One canonical read model combines independently attributed human and AI
-- decisions. AI approval is visible only with the matching committed opening.
CREATE VIEW shogunate_approval_state AS
SELECT a.right_id,CASE WHEN a.status='pending' AND d.right_id IS NOT NULL THEN 'approved' ELSE a.status END AS status,
 a.requested_at,a.deadline_at,
 CASE WHEN a.status='pending' AND d.right_id IS NOT NULL THEN d.decided_at ELSE a.resolved_at END AS resolved_at,
 a.approved_by,
 CASE WHEN a.status='pending' AND d.right_id IS NOT NULL THEN d.commit_token ELSE a.commit_token END AS commit_token,
 CASE WHEN a.status='pending' AND d.right_id IS NOT NULL THEN d.decided_at ELSE a.updated_at END AS updated_at,
 CASE WHEN a.status='pending' AND d.right_id IS NOT NULL THEN 'provisional-emperor' WHEN a.status='approved' THEN 'player' ELSE NULL END AS approval_source
FROM shogunate_approvals a JOIN shogunate_rights r ON r.id=a.right_id
LEFT JOIN court_provisional_shogunate_decisions d ON d.right_id=a.right_id AND d.applicant_id=r.user_id
 AND d.requested_at=a.requested_at AND d.deadline_at=a.deadline_at AND d.decided_at=r.opened_at;
