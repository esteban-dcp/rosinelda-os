ALTER TABLE `sales` ADD `fulfillment_status` text DEFAULT 'entregada' NOT NULL CONSTRAINT `sales_fulfillment_status_ck` CHECK (`fulfillment_status` IN ('en_preparacion', 'lista', 'entregada'));--> statement-breakpoint
ALTER TABLE `sales` ADD `fulfillment_updated_at` integer;--> statement-breakpoint
CREATE INDEX `sales_fulfillment_idx` ON `sales` (`fulfillment_status`,`created_at`);
