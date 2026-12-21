CREATE TABLE `articles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(190) NOT NULL,
	`titleAr` varchar(400) NOT NULL,
	`titleEn` varchar(400) NOT NULL,
	`summaryAr` text NOT NULL,
	`summaryEn` text NOT NULL,
	`bodyAr` text NOT NULL,
	`bodyEn` text NOT NULL,
	`section` varchar(60) NOT NULL,
	`subcategory` varchar(80),
	`sourceName` varchar(180) NOT NULL,
	`sourceUrl` varchar(900),
	`author` varchar(180) NOT NULL,
	`status` enum('draft','scheduled','published','unpublished') NOT NULL DEFAULT 'draft',
	`publishedAt` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`tags` text,
	`relatedSlugs` text,
	`imageUrl` varchar(1000),
	`videoUrl` varchar(1000),
	`breaking` boolean NOT NULL DEFAULT false,
	`pinned` boolean NOT NULL DEFAULT false,
	`views` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `articles_id` PRIMARY KEY(`id`),
	CONSTRAINT `articles_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`articleId` int NOT NULL,
	`displayName` varchar(100) NOT NULL,
	`body` text NOT NULL,
	`visitorId` varchar(72) NOT NULL,
	`status` enum('pending','approved','spam','reported','removed') NOT NULL DEFAULT 'pending',
	`reportCount` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`visitorId` varchar(72) NOT NULL,
	`endpoint` varchar(1600) NOT NULL,
	`subscriptionJson` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `push_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `push_subscriptions_endpoint_unique` UNIQUE(`endpoint`)
);
--> statement-breakpoint
CREATE TABLE `reactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`articleId` int NOT NULL,
	`visitorId` varchar(72) NOT NULL,
	`kind` varchar(24) NOT NULL DEFAULT 'like',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reactions_id` PRIMARY KEY(`id`),
	CONSTRAINT `reaction_unique_reader_story` UNIQUE(`articleId`,`visitorId`)
);
--> statement-breakpoint
CREATE TABLE `site_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`settingKey` varchar(120) NOT NULL,
	`value` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `site_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `site_settings_settingKey_unique` UNIQUE(`settingKey`)
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(200) NOT NULL,
	`section` varchar(60) NOT NULL,
	`websiteUrl` varchar(900),
	`feedUrl` varchar(900),
	`method` varchar(80) DEFAULT 'RSS / API / embed حسب الإتاحة',
	`enabled` boolean NOT NULL DEFAULT false,
	`verified` boolean NOT NULL DEFAULT false,
	`notes` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `sources_id` PRIMARY KEY(`id`),
	CONSTRAINT `sources_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `subscribers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`displayName` varchar(100),
	`language` varchar(8) NOT NULL DEFAULT 'ar',
	`consentAt` timestamp NOT NULL,
	`active` boolean NOT NULL DEFAULT true,
	`wantsBreaking` boolean NOT NULL DEFAULT true,
	`wantsDigest` boolean NOT NULL DEFAULT false,
	`unsubscribeToken` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `subscribers_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscribers_email_unique` UNIQUE(`email`),
	CONSTRAINT `subscribers_unsubscribeToken_unique` UNIQUE(`unsubscribeToken`)
);
--> statement-breakpoint
CREATE INDEX `articles_status_published` ON `articles` (`status`,`publishedAt`);--> statement-breakpoint
CREATE INDEX `articles_section` ON `articles` (`section`,`subcategory`);--> statement-breakpoint
CREATE INDEX `comments_moderation` ON `comments` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `comments_article` ON `comments` (`articleId`,`status`);--> statement-breakpoint
CREATE INDEX `reaction_story` ON `reactions` (`articleId`);