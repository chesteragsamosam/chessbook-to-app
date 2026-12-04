CREATE TABLE `books` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`author` text,
	`source_path` text NOT NULL,
	`page_count` integer NOT NULL,
	`status` text DEFAULT 'processing' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `diagrams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` text NOT NULL,
	`page_number` integer NOT NULL,
	`number` integer,
	`section` text,
	`caption` text,
	`fen` text,
	`raw_board` text,
	`bbox` text,
	`status` text DEFAULT 'ok' NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `flags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` text NOT NULL,
	`target` text NOT NULL,
	`target_id` integer NOT NULL,
	`code` text NOT NULL,
	`message` text NOT NULL,
	`resolved` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `pages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` text NOT NULL,
	`page_number` integer NOT NULL,
	`image_path` text NOT NULL,
	`text_layer` text,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`extraction` text,
	`extraction_model` text,
	`error` text,
	`input_tokens` integer,
	`output_tokens` integer,
	`cost_usd` real,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pages_book_page` ON `pages` (`book_id`,`page_number`);--> statement-breakpoint
CREATE TABLE `solutions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` text NOT NULL,
	`page_number` integer NOT NULL,
	`number` integer NOT NULL,
	`source` text,
	`text` text NOT NULL,
	`raw_main_line` text,
	`main_line` text,
	`diagram_id` integer,
	`status` text DEFAULT 'ok' NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`diagram_id`) REFERENCES `diagrams`(`id`) ON UPDATE no action ON DELETE no action
);
