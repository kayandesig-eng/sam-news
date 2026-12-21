import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { articles, comments, InsertUser, reactions, siteSettings, sources, sourceImportRuns, subscribers, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

const IDLE_TIMEOUT_MS = 240_000;
const CONNECTION_LOST_CODES = new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
function isConnectionLost(error: unknown) { return CONNECTION_LOST_CODES.has(String((error as { code?: unknown } | null)?.code ?? "")); }
function isReadStatement(query: unknown) { const sqlText = typeof query === "string" ? query : (query as { sql?: unknown } | null)?.sql; return typeof sqlText === "string" && /^\s*(select|show)\b/i.test(sqlText); }
function createDb(uri: string) {
  // mysql2 accepts a connection URI as the first argument. Passing `{ uri }`
  // is not a supported connection option and can silently leave the pool
  // without the configured host/database, causing all article writes/reads to fail.
  const pool = mysql.createPool(uri);
  for (const method of ["query", "execute"] as const) {
    const run = pool[method].bind(pool) as (...args: unknown[]) => Promise<unknown>;
    Object.assign(pool, { [method]: async (...args: unknown[]) => { try { return await run(...args); } catch (error) { if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error; return run(...args); } } });
  }
  return drizzle(pool);
}
let dbInstance: ReturnType<typeof createDb> | null = null;
export async function getDb() { if (!dbInstance && process.env.DATABASE_URL) { try { dbInstance = createDb(process.env.DATABASE_URL); } catch (e) { console.error("[Database] Failed to connect", e); } } return dbInstance; }
\n/** Returns a safe readiness result without exposing connection details. */
export async function checkDatabase(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch (error) {
    console.error("[Database] Readiness check failed", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const values: InsertUser = { openId: user.openId }, updateSet: Record<string, unknown> = {};
  for (const field of ["name", "email", "loginMethod"] as const) { if (user[field] !== undefined) { values[field] = user[field] ?? null; updateSet[field] = user[field] ?? null; } }
  if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
  if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; } else if (user.openId === ENV.ownerOpenId) { values.role = "admin"; updateSet.role = "admin"; }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (!Object.keys(updateSet).length) updateSet.lastSignedIn = new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}
export async function getUserByOpenId(openId: string) { const db = await getDb(); if (!db) return undefined; const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1); return result[0]; }

export async function listArticles(input: { section?: string; subcategory?: string; tag?: string; search?: string; limit?: number } = {}) {
  const db = await getDb(); if (!db) return [];
  const now = new Date();
  // Only published articles whose publication time has arrived are public.
  // NULL publication times are treated as "publish immediately".
  const filters = [
    eq(articles.status, "published"),
    or(isNull(articles.publishedAt), lt(articles.publishedAt, now))!,
  ];
  if (input.section && input.section !== "الكل" && input.section !== "all") filters.push(eq(articles.section, input.section));
  if (input.subcategory) filters.push(eq(articles.subcategory, input.subcategory));
  if (input.search) { const like = `%${input.search.slice(0, 100)}%`; filters.push(or(sql`${articles.titleAr} LIKE ${like}`, sql`${articles.titleEn} LIKE ${like}`, sql`${articles.summaryAr} LIKE ${like}`)!); }
  const rows = await db.select().from(articles).where(and(...filters)).orderBy(desc(articles.pinned), desc(articles.publishedAt), desc(articles.id)).limit(Math.min(input.limit ?? 30, 60));
  return rows.filter(r => !input.tag || (r.tags ?? "").split(",").map(x=>x.trim()).includes(input.tag!));
}
export async function getArticle(slug: string) { const db = await getDb(); if (!db) return undefined; const now = new Date(); const rows = await db.select().from(articles).where(and(eq(articles.slug, slug), eq(articles.status, "published"))).limit(1); const row = rows[0]; if (!row || (row.publishedAt && row.publishedAt > now)) return undefined; await db.update(articles).set({ views: sql`${articles.views} + 1` }).where(eq(articles.id, row.id)); return row; }
export async function getArticleById(id: number) { const db=await getDb(); if(!db) return undefined; const rows=await db.select().from(articles).where(eq(articles.id,id)).limit(1); return rows[0]; }
export async function saveArticle(data: typeof articles.$inferInsert, id?: number) { const db=await getDb(); if(!db) throw new Error("Database is not available"); if(id) { await db.update(articles).set({...data,updatedAt:new Date()}).where(eq(articles.id,id)); return id; } const r=await db.insert(articles).values(data); return Number(r[0].insertId); }
export async function listAdminArticles() { const db=await getDb(); return db ? db.select().from(articles).orderBy(desc(articles.updatedAt)).limit(250) : []; }
export async function deleteArticle(id:number) { const db=await getDb(); if(!db) throw new Error("Database is not available"); await db.delete(articles).where(eq(articles.id,id)); }
export async function countReactions(articleId:number) { const db=await getDb(); if(!db) return 0; const r=await db.select({count:sql<number>`count(*)`}).from(reactions).where(eq(reactions.articleId,articleId)); return Number(r[0]?.count??0); }
export async function toggleReaction(articleId:number,visitorId:string) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); const prev=await db.select().from(reactions).where(and(eq(reactions.articleId,articleId),eq(reactions.visitorId,visitorId))).limit(1); if(prev.length) await db.delete(reactions).where(eq(reactions.id,prev[0].id)); else await db.insert(reactions).values({articleId,visitorId,kind:"like"}); return {liked:!prev.length,count:await countReactions(articleId)}; }
export async function articleByIdPublic(id:number) { const db=await getDb(); if(!db) return undefined; const r=await db.select().from(articles).where(and(eq(articles.id,id),eq(articles.status,"published"))).limit(1); return r[0]; }
export async function listComments(articleId:number,admin=false) { const db=await getDb(); if(!db) return []; return db.select().from(comments).where(admin ? eq(comments.articleId,articleId) : and(eq(comments.articleId,articleId),eq(comments.status,"approved"))).orderBy(desc(comments.createdAt)).limit(100); }
export async function addComment(data:{articleId:number;displayName:string;body:string;visitorId:string}) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); const recent=await db.select({count:sql<number>`count(*)`}).from(comments).where(and(eq(comments.visitorId,data.visitorId),gte(comments.createdAt,new Date(Date.now()-60_000)))); if(Number(recent[0]?.count??0)>=3) throw new Error("مهلة قصيرة قبل إرسال تعليق آخر"); await db.insert(comments).values({...data,status:"pending"}); }
export async function moderateComment(id:number,status:"approved"|"spam"|"removed"|"reported") { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); await db.update(comments).set({status}).where(eq(comments.id,id)); }
export async function allComments() { const db=await getDb(); if(!db) return []; return db.select().from(comments).orderBy(desc(comments.createdAt)).limit(300); }
export async function reportComment(id:number) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); await db.update(comments).set({reportCount:sql`${comments.reportCount}+1`,status:"reported"}).where(eq(comments.id,id)); }
export async function subscribe(data:{email:string;displayName?:string;language:string;wantsBreaking:boolean;wantsDigest:boolean;unsubscribeToken:string}) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); await db.insert(subscribers).values({...data,consentAt:new Date(),active:true}).onDuplicateKeyUpdate({set:{displayName:data.displayName??null,language:data.language,wantsBreaking:data.wantsBreaking,wantsDigest:data.wantsDigest,consentAt:new Date(),active:true}}); }
export async function unsubscribe(token:string) { const db=await getDb(); if(!db) return false; const r=await db.update(subscribers).set({active:false}).where(eq(subscribers.unsubscribeToken,token)); return Number(r[0].affectedRows)>0; }
export async function listSubscribers() { const db=await getDb(); if(!db) return []; return db.select().from(subscribers).orderBy(desc(subscribers.createdAt)).limit(1000); }
export async function savePushSubscription(visitorId:string,endpoint:string,subscriptionJson:string) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); await db.insert((await import("../drizzle/schema")).pushSubscriptions).values({visitorId,endpoint,subscriptionJson}).onDuplicateKeyUpdate({set:{subscriptionJson}}); }
export async function listSources() { const db=await getDb(); if(!db) return []; return db.select().from(sources).orderBy(sources.section,sources.name); }
export async function saveSource(data:typeof sources.$inferInsert,id?:number) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); if(id) await db.update(sources).set({...data,updatedAt:new Date()}).where(eq(sources.id,id)); else await db.insert(sources).values(data); }
export async function saveSetting(key:string,value:string) { const db=await getDb(); if(!db) throw new Error("قاعدة البيانات غير متاحة"); await db.insert(siteSettings).values({settingKey:key,value}).onDuplicateKeyUpdate({set:{value,updatedAt:new Date()}}); }
export async function getSetting(key:string) { const db=await getDb(); if(!db) return null; const r=await db.select().from(siteSettings).where(eq(siteSettings.settingKey,key)).limit(1); return r[0]?.value??null; }
export async function viewArticleSources(section?:string) { const db=await getDb(); if(!db) return []; return db.select().from(sources).where(section?eq(sources.section,section):undefined).orderBy(sources.name); }

export async function getSource(id:number) { const d=await getDb(); if(!d) throw new Error("قاعدة البيانات غير متاحة"); const r=await d.select().from(sources).where(eq(sources.id,id)).limit(1); return r[0]; }
export async function articleSourceExists(url:string) { const d=await getDb(); if(!d) throw new Error("قاعدة البيانات غير متاحة"); const r=await d.select({id:articles.id}).from(articles).where(eq(articles.sourceUrl,url)).limit(1); return r.length>0; }
export async function recordSourceImport(data:{sourceId:number;status:"success"|"failed";importedCount?:number;skippedCount?:number;message?:string}) { const d=await getDb(); if(!d) throw new Error("قاعدة البيانات غير متاحة"); await d.insert(sourceImportRuns).values({sourceId:data.sourceId,status:data.status,importedCount:data.importedCount??0,skippedCount:data.skippedCount??0,message:(data.message??"").slice(0,1000)||null}); }
export async function listSourceImportRuns(sourceId:number) { const d=await getDb(); if(!d) return []; return d.select().from(sourceImportRuns).where(eq(sourceImportRuns.sourceId,sourceId)).orderBy(desc(sourceImportRuns.createdAt)).limit(10); }
