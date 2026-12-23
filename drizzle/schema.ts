import { boolean, index, int, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const articles = mysqlTable("articles", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 190 }).notNull().unique(),
  titleAr: varchar("titleAr", { length: 400 }).notNull(), titleEn: varchar("titleEn", { length: 400 }).notNull(),
  summaryAr: text("summaryAr").notNull(), summaryEn: text("summaryEn").notNull(),
  bodyAr: text("bodyAr").notNull(), bodyEn: text("bodyEn").notNull(),
  section: varchar("section", { length: 60 }).notNull(), subcategory: varchar("subcategory", { length: 80 }),
  sourceName: varchar("sourceName", { length: 180 }).notNull(), sourceUrl: varchar("sourceUrl", { length: 900 }),
  author: varchar("author", { length: 180 }).notNull(), status: mysqlEnum("status", ["draft", "scheduled", "published", "unpublished"]).default("draft").notNull(),
  publishedAt: timestamp("publishedAt"), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  tags: text("tags"), relatedSlugs: text("relatedSlugs"), imageUrl: varchar("imageUrl", { length: 1000 }), videoUrl: varchar("videoUrl", { length: 1000 }),
  breaking: boolean("breaking").default(false).notNull(), pinned: boolean("pinned").default(false).notNull(), views: int("views").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("articles_status_published").on(t.status, t.publishedAt), index("articles_section").on(t.section, t.subcategory)]);

export const sources = mysqlTable("sources", {
  id: int("id").autoincrement().primaryKey(), name: varchar("name", { length: 200 }).notNull().unique(), section: varchar("section", { length: 60 }).notNull(),
  websiteUrl: varchar("websiteUrl", { length: 900 }), feedUrl: varchar("feedUrl", { length: 900 }), method: varchar("method", { length: 80 }).default("RSS / API / embed حسب الإتاحة"),
  enabled: boolean("enabled").default(false).notNull(), verified: boolean("verified").default(false).notNull(), notes: text("notes"), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const reactions = mysqlTable("reactions", {
  id: int("id").autoincrement().primaryKey(), articleId: int("articleId").notNull(), visitorId: varchar("visitorId", { length: 72 }).notNull(),
  kind: varchar("kind", { length: 24 }).default("like").notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [uniqueIndex("reaction_unique_reader_story").on(t.articleId, t.visitorId), index("reaction_story").on(t.articleId)]);

export const comments = mysqlTable("comments", {
  id: int("id").autoincrement().primaryKey(), articleId: int("articleId").notNull(), displayName: varchar("displayName", { length: 100 }).notNull(),
  body: text("body").notNull(), visitorId: varchar("visitorId", { length: 72 }).notNull(),
  status: mysqlEnum("status", ["pending", "approved", "spam", "reported", "removed"]).default("pending").notNull(),
  reportCount: int("reportCount").default(0).notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("comments_moderation").on(t.status, t.createdAt), index("comments_article").on(t.articleId, t.status)]);

export const subscribers = mysqlTable("subscribers", {
  id: int("id").autoincrement().primaryKey(), email: varchar("email", { length: 320 }).notNull().unique(), displayName: varchar("displayName", { length: 100 }),
  language: varchar("language", { length: 8 }).default("ar").notNull(), consentAt: timestamp("consentAt").notNull(), active: boolean("active").default(true).notNull(),
  wantsBreaking: boolean("wantsBreaking").default(true).notNull(), wantsDigest: boolean("wantsDigest").default(false).notNull(), unsubscribeToken: varchar("unsubscribeToken", { length: 64 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const pushSubscriptions = mysqlTable("push_subscriptions", {
  id: int("id").autoincrement().primaryKey(), visitorId: varchar("visitorId", { length: 72 }).notNull(), endpoint: varchar("endpoint", { length: 1600 }).notNull().unique(),
  subscriptionJson: text("subscriptionJson").notNull(), createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const siteSettings = mysqlTable("site_settings", {
  id: int("id").autoincrement().primaryKey(), settingKey: varchar("settingKey", { length: 120 }).notNull().unique(), value: text("value"), updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Article = typeof articles.$inferSelect;
export type Source = typeof sources.$inferSelect;
export type Comment = typeof comments.$inferSelect;

export const sourceImportRuns = mysqlTable("source_import_runs", {
  id: int("id").autoincrement().primaryKey(),
  sourceId: int("sourceId").notNull(),
  status: mysqlEnum("status", ["success", "failed"]).notNull(),
  importedCount: int("importedCount").default(0).notNull(),
  skippedCount: int("skippedCount").default(0).notNull(),
  message: varchar("message", { length: 1000 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("source_import_history").on(t.sourceId, t.createdAt)]);

/**
 * Independent owner sign-in challenge storage.
 * Only code/session hashes are persisted; raw OTPs and bearer tokens are never stored.
 */
export const adminLoginCodes = mysqlTable("admin_login_codes", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  codeHash: varchar("codeHash", { length: 64 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  attempts: int("attempts").default(0).notNull(),
  consumedAt: timestamp("consumedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("admin_login_code_email_created").on(t.email, t.createdAt)]);

export const adminSessions = mysqlTable("admin_sessions", {
  id: int("id").autoincrement().primaryKey(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  email: varchar("email", { length: 320 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  revokedAt: timestamp("revokedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => [index("admin_session_email_expiry").on(t.email, t.expiresAt)]);
