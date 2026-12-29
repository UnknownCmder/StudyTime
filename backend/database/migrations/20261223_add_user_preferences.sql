-- Add profile and appearance preferences to existing users.
ALTER TABLE `users`
  ADD COLUMN `nickname` varchar(20) DEFAULT NULL,
  ADD COLUMN `dark_mode` bool DEFAULT false,
  ADD COLUMN `theme_color` int DEFAULT 0;
