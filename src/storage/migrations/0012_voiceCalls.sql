CREATE TABLE `voice_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text NOT NULL,
	`ended_at` text,
	`position` integer,
	`summary` text,
	FOREIGN KEY (`id`) REFERENCES `remote_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent_id`) REFERENCES `remote_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `voice_calls_parent_index` ON `voice_calls` (`parent_id`,`ended_at`);--> statement-breakpoint
DROP INDEX `remote_sessions_agent_id_index`;--> statement-breakpoint
CREATE UNIQUE INDEX `remote_sessions_agent_id_index` ON `remote_sessions` (`agent_id`) WHERE "remote_sessions"."source" NOT IN ('automation', 'history', 'voice');