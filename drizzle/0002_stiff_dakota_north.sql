ALTER TABLE `sales` ADD `manual_discount_cents` integer DEFAULT 0 NOT NULL CONSTRAINT `sales_manual_discount_cents_ck` CHECK (`manual_discount_cents` >= 0);--> statement-breakpoint
ALTER TABLE `sales` ADD `manual_discount_bps` integer CONSTRAINT `sales_manual_discount_bps_ck` CHECK (`manual_discount_bps` IS NULL OR (`manual_discount_bps` >= 0 AND `manual_discount_bps` <= 10000));--> statement-breakpoint
ALTER TABLE `sales` ADD `manual_discount_reason` text;--> statement-breakpoint
ALTER TABLE `sales` ADD `manual_discount_by` text REFERENCES users(id);
