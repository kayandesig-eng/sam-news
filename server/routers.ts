import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { articles, sources } from "../drizzle/schema";
import { TRPCError } from "@trpc/server";
import { readFeed } from "./rss-importer";
import { createHash } from "node:crypto";
import { storagePut } from "./storage";
import { escapeHtml, getPublicSiteUrl, isEmailConfigured, sendResendEmail } from "./email";

const articleDraft = z.object({
  id: z.number().int().positive().optional(), slug:z.string().trim().min(1).max(190).regex(/^[a-z0-9\u0600-\u06ff]+(?:-[a-z0-9\u0600-\u06ff]+)*$/),
  titleAr:z.string().trim().min(4).max(400),summaryAr:z.string().trim().max(3000).optional(),bodyAr:z.string().trim().min(20).max(60000),
  section:z.enum(["السياسة","الرياضة","منوعات وثقافة"]),subcategory:z.string().max(80).optional(),sourceName:z.string().trim().min(2).max(180),sourceUrl:z.string().url().max(900).optional().or(z.literal("")),author:z.string().trim().min(2).max(180),status:z.enum(["draft","scheduled","published","unpublished"]),publishedAt:z.string().datetime().optional(),tags:z.string().max(1000).optional(),relatedSlugs:z.string().max(1200).optional(),imageUrl:z.string().max(1000).optional(),videoUrl:z.string().max(1000).optional(),breaking:z.boolean(),pinned:z.boolean(),
});
const categories = ["السياسة","الرياضة","منوعات وثقافة"] as const;
const sourceNames = ["الجزيرة","العربية","عدن المستقلة","يمن شباب","الحدث","تلفزيون اليمن","BBC","التلفزيون السعودي","رياضه","يمن تيم","كووورة","يمن مونيتور الرياضي","FilGoal","يلا كورة","الجزيرة الرياضية","Elsport","Sofascore","Flashscore","TOD / beIN SPORTS","Shahid"];

export const appRouter = router({
  system:systemRouter,
  auth:router({me:publicProcedure.query(opts=>opts.ctx.user),logout:publicProcedure.mutation(({ctx})=>{const opts=getSessionCookieOptions(ctx.req);ctx.res.clearCookie(COOKIE_NAME,{...opts,maxAge:-1});ctx.res.clearCookie("sam_admin_session",{httpOnly:true,secure:true,sameSite:"lax",path:"/",maxAge:0});return{success:true} as const;})}),
  site:router({socials:publicProcedure.query(async()=>({facebook:await db.getSetting("socialFacebook"),tikTok:await db.getSetting("socialTikTok"),x:await db.getSetting("socialX")}))}),
  stories:router({
    list:publicProcedure.input(z.object({section:z.string().optional(),subcategory:z.string().optional(),tag:z.string().optional(),search:z.string().optional(),limit:z.number().int().min(1).max(60).optional()}).optional()).query(({input})=>db.listArticles(input??{})),
    get:publicProcedure.input(z.object({slug:z.string().min(1).max(190)})).query(({input})=>db.getArticle(input.slug)),
    related:publicProcedure.input(z.object({id:z.number().int().positive()})).query(async({input})=>{const row=await db.getArticleById(input.id);if(!row?.relatedSlugs)return[];return Promise.all(row.relatedSlugs.split(",").map(s=>db.getArticle(s.trim()))).then(xs=>xs.filter(Boolean));}),
    adminList:adminProcedure.query(()=>db.listAdminArticles()),
    save:adminProcedure.input(articleDraft).mutation(async({input})=>{const {id,publishedAt,...rest}=input; const now=new Date(); const arabicSummary=(rest.summaryAr?.trim()||rest.bodyAr.slice(0,240));const data={...rest,titleEn:rest.titleAr,summaryAr:arabicSummary,summaryEn:arabicSummary,bodyEn:rest.bodyAr,subcategory:rest.subcategory||null,sourceUrl:rest.sourceUrl||null,publishedAt:rest.status==="published"?(publishedAt?new Date(publishedAt):now):publishedAt?new Date(publishedAt):null,tags:rest.tags||null,relatedSlugs:rest.relatedSlugs||null,imageUrl:rest.imageUrl||null,videoUrl:rest.videoUrl||null,updatedAt:now};return db.saveArticle(data,id);}),
    remove:adminProcedure.input(z.object({id:z.number().int().positive()})).mutation(({input})=>db.deleteArticle(input.id)),
  }),
  sources:router({
    list:publicProcedure.input(z.object({section:z.string().optional()}).optional()).query(async({input})=>{const rows=await db.viewArticleSources(input?.section);if(rows.length)return rows.map(({id,name,section,websiteUrl,feedUrl,method,enabled,verified})=>({id,name,section,websiteUrl,feedUrl,method,enabled,verified}));return sourceNames.map((name,i)=>({id:0,name,section:i<8?"السياسة":"الرياضة",websiteUrl:null,feedUrl:null,method:"يحتاج مراجعة رابط رسمي وموافقة النشر",enabled:false,verified:false}));}),
    adminList:adminProcedure.query(async()=>{const rows=await db.listSources();return rows.length?rows:sourceNames.map((name,i)=>({id:0,name,section:i<8?"السياسة":"الرياضة",websiteUrl:null,feedUrl:null,method:"RSS / API / تضمين رسمي بحسب الإتاحة",enabled:false,verified:false,notes:"اقتراح غير مهيأ. يُتحقق من رابط الناشر وترخيص الاستخدام قبل التفعيل."}));}),
    save:adminProcedure.input(z.object({id:z.number().optional(),name:z.string().trim().min(2).max(200),section:z.enum(categories),websiteUrl:z.string().url().max(900).optional().or(z.literal("")),feedUrl:z.string().url().max(900).optional().or(z.literal("")),method:z.string().max(80),enabled:z.boolean(),verified:z.boolean(),notes:z.string().max(2000).optional()})).mutation(async({input})=>{const{id,...rest}=input;// A client checkbox is not proof of publisher permission or feed validity. Keep every source disabled until a server-side feed verifier/importer is implemented.
      return db.saveSource({...rest,websiteUrl:rest.websiteUrl||null,feedUrl:rest.feedUrl||null,enabled:false,verified:false,notes:[rest.notes,"الحالة: محفوظ بانتظار التحقق من الخادم؛ لم يتم تفعيل الاستيراد."].filter(Boolean).join("\n")},id||undefined);}),
    importNow:adminProcedure.input(z.object({sourceId:z.number().int().positive(),publisherPermissionConfirmed:z.literal(true)})).mutation(async({input})=>{
      const source=await db.getSource(input.sourceId);
      if(!source?.feedUrl) throw new TRPCError({code:"BAD_REQUEST",message:"احفظ رابط RSS الرسمي أولاً."});
      try {
        const items=await readFeed(source.feedUrl); if(!items.length) throw new Error("الموجز صالح لكن لم تُعثر على عناصر قابلة للاستيراد.");
        let imported=0, skipped=0;
        for(const item of items){ if(await db.articleSourceExists(item.link)){skipped++;continue;}
          const slug=`rss-${createHash("sha256").update(item.link).digest("hex").slice(0,24)}`;
          const summary=item.summary || "ملخص غير متاح في الموجز؛ راجع رابط الناشر الأصلي.";
          await db.saveArticle({slug,titleAr:item.title,titleEn:item.title,summaryAr:summary,summaryEn:summary,bodyAr:`${summary}\n\nللاطلاع على التفاصيل، راجع المادة لدى الناشر الأصلي عبر رابط المصدر.`,bodyEn:`${summary}\n\nRead the full report at the original publisher using the source link.`,section:source.section,subcategory:"مستجدات",sourceName:source.name,sourceUrl:item.link,author:"فريق تحرير سام نيوز",status:"draft",publishedAt:item.date,tags:"مستورد RSS",breaking:false,pinned:false,views:0}); imported++;
        }
        await db.saveSource({name:source.name,section:source.section,websiteUrl:source.websiteUrl,feedUrl:source.feedUrl,method:source.method,enabled:true,verified:true,notes:`تم التحقق من بنية الموجز وجلبه. أكد مسؤول الموقع امتلاك الإذن/الأساس القانوني للمعالجة. آخر استيراد: ${new Date().toISOString()}`},source.id);
        await db.recordSourceImport({sourceId:source.id,status:"success",importedCount:imported,skippedCount:skipped,message:"تم الاستيراد كمسودات فقط؛ لا يوجد نشر تلقائي."});
        return {imported,skipped,message:"تم حفظ المواد الجديدة كمسودات للمراجعة."};
      } catch(error){const message=error instanceof Error?error.message:"فشل استيراد الموجز";await db.recordSourceImport({sourceId:source.id,status:"failed",message});throw new TRPCError({code:"BAD_REQUEST",message});}
    }),
    history:adminProcedure.input(z.object({sourceId:z.number().int().positive()})).query(({input})=>db.listSourceImportRuns(input.sourceId)),
  }),
  community:router({
    counts:publicProcedure.input(z.object({articleId:z.number().int().positive()})).query(async({input})=>({likes:await db.countReactions(input.articleId)})),
    react:publicProcedure.input(z.object({articleId:z.number().int().positive(),visitorId:z.string().min(16).max(72)})).mutation(async({input})=>{if(!await db.articleByIdPublic(input.articleId))throw new TRPCError({code:"NOT_FOUND"});return db.toggleReaction(input.articleId,input.visitorId);}),
    comments:publicProcedure.input(z.object({articleId:z.number().int().positive()})).query(({input})=>db.listComments(input.articleId)),
    addComment:publicProcedure.input(z.object({articleId:z.number().int().positive(),displayName:z.string().trim().min(2).max(100),body:z.string().trim().min(5).max(1800),visitorId:z.string().min(16).max(72)})).mutation(async({input})=>{if(!await db.articleByIdPublic(input.articleId))throw new TRPCError({code:"NOT_FOUND"});try{await db.addComment(input);}catch(e){throw new TRPCError({code:"TOO_MANY_REQUESTS",message:e instanceof Error?e.message:"تعذّر إرسال التعليق"});}return{accepted:true,message:"أُرسل تعليقك للمراجعة قبل النشر."};}),
    report:publicProcedure.input(z.object({id:z.number().int().positive()})).mutation(({input})=>db.reportComment(input.id)),
    subscribe:publicProcedure.input(z.object({email:z.string().email().max(320),displayName:z.string().trim().max(100).optional(),language:z.enum(["ar","en"]),wantsBreaking:z.boolean(),wantsDigest:z.boolean(),consent:z.literal(true)})).mutation(async({input})=>{const token=crypto.randomUUID().replace(/-/g,"");await db.subscribe({...input,unsubscribeToken:token});const siteUrl=getPublicSiteUrl();if(!isEmailConfigured()||!siteUrl)return{accepted:true,delivery:"not_configured" as const};try{const name=escapeHtml(input.displayName?.trim()||"قارئ سام نيوز");await sendResendEmail({to:input.email,subject:input.language==="en"?"SAM NEWS subscription confirmation":"تأكيد اشتراكك في سام نيوز",html:input.language==="en"?`<p>Hello ${name},</p><p>Your SAM NEWS email preferences have been saved.</p><p><a href="${siteUrl}/unsubscribe?token=${encodeURIComponent(token)}">Unsubscribe</a></p>`:`<p>مرحبًا ${name}،</p><p>تم حفظ تفضيلات اشتراكك في سام نيوز.</p><p><a href="${siteUrl}/unsubscribe?token=${encodeURIComponent(token)}">إلغاء الاشتراك</a></p>`,idempotencyKey:`samnews-subscription-${token}`});return{accepted:true,delivery:"sent" as const};}catch(error){console.error("[Email] Subscription confirmation failed",error instanceof Error?error.message:"unknown");return{accepted:true,delivery:"failed" as const};}}),
    unsubscribe:publicProcedure.input(z.object({token:z.string().min(20).max(64)})).mutation(({input})=>db.unsubscribe(input.token)),
    savePush:publicProcedure.input(z.object({visitorId:z.string().min(16).max(72),endpoint:z.string().url().max(1600),subscription:z.record(z.string(),z.unknown())})).mutation(({input})=>db.savePushSubscription(input.visitorId,input.endpoint,JSON.stringify(input.subscription))),
  }),
  admin:router({
    stats:adminProcedure.query(async()=>{const [articlesAll,commentsAll,subs,sourcesAll]=await Promise.all([db.listAdminArticles(),db.allComments(),db.listSubscribers(),db.listSources()]);return{articles:articlesAll.length,published:articlesAll.filter(a=>a.status==="published").length,pendingComments:commentsAll.filter(c=>c.status==="pending"||c.status==="reported").length,subscribers:subs.filter(s=>s.active).length,sources:sourcesAll.filter(s=>s.enabled&&s.verified).length};}),
    comments:adminProcedure.query(()=>db.allComments()),moderate:adminProcedure.input(z.object({id:z.number().int().positive(),status:z.enum(["approved","spam","removed","reported"])})).mutation(({input})=>db.moderateComment(input.id,input.status)),
    subscribers:adminProcedure.query(()=>db.listSubscribers()),
    uploadImage:adminProcedure.input(z.object({fileName:z.string().min(1).max(160),contentType:z.enum(["image/jpeg","image/png","image/webp"]),dataBase64:z.string().min(100).max(11000000)})).mutation(async({input})=>{const cleanName=input.fileName.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-100)||"image";const bytes=Buffer.from(input.dataBase64,"base64");if(bytes.byteLength>8*1024*1024)throw new TRPCError({code:"PAYLOAD_TOO_LARGE",message:"حجم الصورة يتجاوز 8 ميغابايت"});if(bytes.byteLength<60)throw new TRPCError({code:"BAD_REQUEST",message:"ملف الصورة غير صالح"});const {url}=await storagePut(`sam-news/media/${Date.now()}-${cleanName}`,bytes,input.contentType);return{url};}),
    settings:adminProcedure.input(z.object({key:z.enum(["aboutAr","aboutEn","socialFacebook","socialTikTok","socialX","notificationMessage","primaryColor"]),value:z.string().max(4000)})).mutation(({input})=>db.saveSetting(input.key,input.value)),
    testEmail:adminProcedure.mutation(async({ctx})=>{const email=ctx.user.email;if(!email)return{sent:false,message:"لا يوجد بريد إلكتروني للحساب الحالي."};const siteUrl=getPublicSiteUrl();if(!isEmailConfigured()||!siteUrl)return{sent:false,message:"البريد غير مهيأ: تحقق من RESEND_API_KEY وMAIL_FROM وPUBLIC_SITE_URL."};try{await sendResendEmail({to:email,subject:"اختبار بريد سام نيوز",html:`<p>هذه رسالة اختبار من لوحة إدارة سام نيوز.</p><p>إذا وصلتك، فإعداد Resend الأساسي يعمل.</p><p><a href="${siteUrl}">${escapeHtml(siteUrl)}</a></p>`,idempotencyKey:`samnews-admin-test-${ctx.user.id}-${Math.floor(Date.now()/60000)}`});return{sent:true,message:"قبل Resend رسالة الاختبار؛ تحقق من صندوق الوارد وسجل التسليم لدى المزود."};}catch(error){console.error("[Email] Admin test failed",error instanceof Error?error.message:"unknown");return{sent:false,message:"فشل إرسال الاختبار. راجع إعداد Resend وسجلاته دون مشاركة مفتاح API."};}}),
    testNotification:adminProcedure.mutation(()=>{if(!process.env.VAPID_PRIVATE_KEY||!process.env.VAPID_PUBLIC_KEY)return{configured:false,message:"Push غير مهيأ. أضف بيانات VAPID في إعدادات أسرار الخادم."};return{configured:true,message:"مفاتيح VAPID موجودة؛ يُطلب اختبار دورة إشعار بعد إعداد المُرسل."};}),
  }),
});
export type AppRouter = typeof appRouter;
