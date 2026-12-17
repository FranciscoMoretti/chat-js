ALTER SCHEMA "factory_board" RENAME TO "board_data";
--> statement-breakpoint
ALTER TABLE "FactoryBoardAccount" RENAME TO "BoardAccount";
--> statement-breakpoint
ALTER TABLE "BoardAccount" RENAME CONSTRAINT "FactoryBoardAccount_userId_user_id_fk" TO "BoardAccount_userId_user_id_fk";
--> statement-breakpoint
ALTER TABLE "BoardAccount" RENAME CONSTRAINT "FactoryBoardAccount_handle_unique" TO "BoardAccount_handle_unique";
--> statement-breakpoint
ALTER TABLE "BoardAccount" RENAME CONSTRAINT "FactoryBoardAccount_pkey" TO "BoardAccount_pkey";
--> statement-breakpoint
ALTER TABLE "FactoryWakeLease" RENAME TO "BoardWakeLease";
--> statement-breakpoint
ALTER TABLE "BoardWakeLease" RENAME CONSTRAINT "FactoryWakeLease_board_thread_pk" TO "BoardWakeLease_board_thread_pk";
--> statement-breakpoint
ALTER TABLE "FactoryWakeReceipt" RENAME TO "BoardWakeReceipt";
--> statement-breakpoint
ALTER TABLE "BoardWakeReceipt" RENAME CONSTRAINT "FactoryWakeReceipt_board_thread_cursor_pk" TO "BoardWakeReceipt_board_thread_cursor_pk";
--> statement-breakpoint
ALTER SEQUENCE "FactoryWakeReceipt_sequence_seq" RENAME TO "BoardWakeReceipt_sequence_seq";
