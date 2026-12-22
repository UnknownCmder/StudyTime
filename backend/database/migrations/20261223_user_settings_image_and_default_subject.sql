-- Store the remaining per-user settings in MySQL.
ALTER TABLE `users`
  ADD COLUMN `profile_image` mediumtext DEFAULT NULL,
  ADD COLUMN `default_subject_id` int unsigned DEFAULT NULL;
