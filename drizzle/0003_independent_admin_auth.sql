CREATE TABLE `admin_login_codes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(320) NOT NULL,
  `codeHash` varchar(64) NOT NULL,
  `expiresAt` timestamp NOT NULL,
  `attempts` int NOT NULL DEFAULT 0,
  `consumedAt` timestamp NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `admin_login_code_email_created` (`email`,`createdAt`)
);

CREATE TABLE `admin_sessions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tokenHash` varchar(64) NOT NULL,
  `email` varchar(320) NOT NULL,
  `expiresAt` timestamp NOT NULL,
  `revokedAt` timestamp NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `admin_sessions_tokenHash_unique` (`tokenHash`),
  KEY `admin_session_email_expiry` (`email`,`expiresAt`)
);
