ALTER TABLE `sales` ADD `idempotency_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `sales_idempotency_key_uq` ON `sales` (`idempotency_key`);