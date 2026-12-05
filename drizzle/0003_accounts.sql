CREATE TABLE `auth_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`provider` text NOT NULL,
	`subject` text NOT NULL,
	`label` text NOT NULL,
	`password_hash` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_accounts_subject` ON `auth_accounts` (`provider`,`subject`);--> statement-breakpoint
CREATE UNIQUE INDEX `auth_accounts_user` ON `auth_accounts` (`user_id`,`provider`);--> statement-breakpoint
CREATE TABLE `login_throttle` (
	`key` text PRIMARY KEY NOT NULL,
	`failures` integer NOT NULL,
	`window_start` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
DROP INDEX `endgame_attempts_start`;--> statement-breakpoint
ALTER TABLE `endgame_attempts` ADD `user_id` integer REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `endgame_attempts_start` ON `endgame_attempts` (`user_id`,`start_key`,`side`);--> statement-breakpoint
ALTER TABLE `endgame_positions` ADD `user_id` integer REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `endgame_positions_user` ON `endgame_positions` (`user_id`);--> statement-breakpoint
ALTER TABLE `rep_cycles` ADD `user_id` integer REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `repertoires` ADD `user_id` integer REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `repertoires_user` ON `repertoires` (`user_id`);