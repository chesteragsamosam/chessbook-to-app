CREATE TABLE `explorer_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`json` text NOT NULL,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rep_cards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repertoire_id` integer NOT NULL,
	`kind` text NOT NULL,
	`move_id` integer NOT NULL,
	`state` text NOT NULL,
	`due_at` integer NOT NULL,
	FOREIGN KEY (`repertoire_id`) REFERENCES `repertoires`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`move_id`) REFERENCES `rep_moves`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rep_cards_kind_move` ON `rep_cards` (`kind`,`move_id`);--> statement-breakpoint
CREATE INDEX `rep_cards_due` ON `rep_cards` (`repertoire_id`,`due_at`);--> statement-breakpoint
CREATE TABLE `rep_cycles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scope` text NOT NULL,
	`cycle` integer NOT NULL,
	`lines` integer NOT NULL,
	`mistakes` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`target_ms` integer,
	`completed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rep_moves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repertoire_id` integer NOT NULL,
	`from_key` text NOT NULL,
	`uci` text NOT NULL,
	`san` text NOT NULL,
	`to_key` text NOT NULL,
	`comment` text,
	`nags` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`repertoire_id`) REFERENCES `repertoires`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rep_moves_edge` ON `rep_moves` (`repertoire_id`,`from_key`,`uci`);--> statement-breakpoint
CREATE INDEX `rep_moves_from` ON `rep_moves` (`repertoire_id`,`from_key`);--> statement-breakpoint
CREATE TABLE `rep_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`card_id` integer NOT NULL,
	`repertoire_id` integer NOT NULL,
	`mode` text NOT NULL,
	`rating` integer NOT NULL,
	`mistakes` integer DEFAULT 0 NOT NULL,
	`duration_ms` integer,
	`reviewed_at` integer NOT NULL,
	FOREIGN KEY (`card_id`) REFERENCES `rep_cards`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`repertoire_id`) REFERENCES `repertoires`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `repertoires` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`root_fen` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
