CREATE INDEX IF NOT EXISTS `invoices_created_at_idx` ON `invoices` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `recipe_items_supply_idx` ON `recipe_items` (`supply_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sales_customer_status_idx` ON `sales` (`customer_id`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `stock_movements_created_at_idx` ON `stock_movements` (`created_at`);