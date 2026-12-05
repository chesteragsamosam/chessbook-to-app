CREATE TABLE `endgame_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`start_key` text NOT NULL,
	`side` text NOT NULL,
	`goal` text NOT NULL,
	`success` integer NOT NULL,
	`mistakes` integer DEFAULT 0 NOT NULL,
	`hints` integer DEFAULT 0 NOT NULL,
	`moves` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`completed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `endgame_attempts_start` ON `endgame_attempts` (`start_key`,`side`);--> statement-breakpoint
CREATE TABLE `endgame_positions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`fen` text NOT NULL,
	`side` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
