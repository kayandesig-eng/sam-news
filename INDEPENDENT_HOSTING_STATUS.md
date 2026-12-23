# SAM NEWS — خطة الاستضافة المستقلة

## ما أُضيف في هذا الفرع

- Dockerfile لتجميع وتشغيل خادم Express وواجهة Vite على Node.js 22.
- دعم S3-compatible للصور الجديدة مع الإبقاء على مسار Manus القديم للتوافق.
- .dockerignore لمنع إدخال ملفات البيئة والأسرار إلى صورة الحاوية.
- .env.example بأسماء الإعدادات المطلوبة فقط، دون قيم سرية.

## حالة الجاهزية

هذه الملفات تجهز طريقة بناء الحاوية والتخزين الاختياري للصور؛ ولا تعني أن الموقع أصبح منشوراً أو مستقلاً بالكامل. لا تدمج هذا الفرع ولا تعلن جاهزية الإنتاج قبل إغلاق البنود التالية.

## عوائق مرتبطة بمنصة Manus في الكود الحالي

1. تسجيل الدخول ما زال يعتمد على Manus OAuth في server/_core/sdk.ts وserver/_core/oauth.ts، ويتطلب MANUS_PROJECT_ID وMANUS_JWT_SECRET وMANUS_OAUTH_API_URL وإعدادات OAuth لدى Manus. يلزم تصميم مزود تسجيل دخول مستقل واختباره.
2. أُضيف دعم تخزين S3-compatible للصور الجديدة عبر S3_ENDPOINT وS3_REGION وS3_BUCKET وS3_ACCESS_KEY_ID وS3_SECRET_ACCESS_KEY وS3_PUBLIC_BASE_URL. عند غياب إعدادات S3 يستمر المسار القديم Forge/Manus كخيار توافق. لم تُنقل الصور القديمة بعد، ويجب اختبار صلاحيات القراءة العامة والرفع قبل الإنتاج.
3. قاعدة البيانات MySQL مطلوبة عبر DATABASE_URL. يجب أخذ نسخة احتياطية من قاعدة Manus واستيرادها إلى قاعدة مستقلة قبل تحويل الموقع الحي.
4. بعض روابط الأيقونات والشعار تشير إلى Manus CDN أو /manus-storage/، ويلزم نقل الأصول والتحقق من الروابط.

## إعدادات البيئة

انسخ أسماء المتغيرات من .env.example إلى لوحة الاستضافة وأدخل القيم السرية هناك فقط. لا ترفع .env أو كلمات المرور أو مفاتيح API أو نسخة قاعدة البيانات إلى مستودع GitHub العام.

## التحقق قبل الإطلاق

1. pnpm install --frozen-lockfile
2. pnpm check
3. pnpm build
4. pnpm test
5. تجهيز قاعدة MySQL مستقلة وأخذ نسخة احتياطية قابلة للاسترجاع.
6. تشغيل migrations على قاعدة فارغة للاختبار أولاً، ثم التحقق من توافقها مع نسخة البيانات.
7. اختبار /api/health و/api/ready، وتسجيل الدخول، ونشر خبر، ورفع صورة، والتعليقات والإعجابات.
8. لا تغيّر DNS ولا توقف موقع Manus قبل نجاح الاختبارات والتحقق من البيانات والنسخ الاحتياطية.

## تنبيه

GitHub يحفظ الشيفرة. تشغيل الخادم وقاعدة البيانات والتخزين يحتاج خدمات استضافة منفصلة. هذا الفرع لا ينشر الموقع تلقائياً ولا ينقل بيانات Manus.


## GitHub OAuth administrator sign-in (staging branch)

- The staging branch now contains a GitHub OAuth authorization route and callback at `/api/auth/github` and `/api/auth/github/callback`.
- The sole configured administrator is GitHub numeric ID `323371272`; authorization does not rely on username or email.
- Required private Railway variables are documented in `INDEPENDENT_AUTH_MIGRATION_PLAN.md`.
- This is implementation work on the staging branch only. It is not yet production-ready: configure Railway variables, deploy the branch, and pass login-denial/session/logout/admin tests and CI before merging or switching production.
