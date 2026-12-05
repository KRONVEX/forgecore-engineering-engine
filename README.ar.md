<div dir="rtl">

<p align="center">
  <img src="./assets/forgecore-banner.svg" alt="ForgeCore v1.0 — محرك هندسة البرمجيات وحوكمة الوكلاء" width="100%" />
</p>

<p align="center">
  <strong>اللغة:</strong>
  <a href="README.md">English</a> |
  <a href="README.ar.md"><strong>العربية</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.0-f59e0b?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Dependencies-0%20(Pure%20Node.js%20%3E%3D18)-10b981?style=for-the-badge" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/LLM%20Cost-%240%20Deterministic-38bdf8?style=for-the-badge" alt="$0 LLM Cost" />
  <img src="https://img.shields.io/badge/E2E%20Verified-16%2F16%20Pass-10b981?style=for-the-badge" alt="16/16 E2E Pass" />
  <img src="https://img.shields.io/badge/Platforms-16%20AI%20Agents-8b5cf6?style=for-the-badge" alt="16 AI Agents" />
</p>

<h1 align="center">⚒️ ForgeCore — محرك هندسة البرمجيات وحوكمة وكلاء البرمجة</h1>

<p align="center">
  <strong>حوّل أي وكيل برمجة بالذكاء الاصطناعي إلى مهندس Principal منضبط: توجيه ذكي حسب المخاطر، 4 قوانين حديدية، حراس ضد الغش وكسر العقود، فاحص كود ثابت بـ +22 قاعدة للويب والباك-إند واختبارات E2E، نظام Hooks بباب واحد، وبوابة تعلّم ذاتي آمنة — بـ Pure Node.js بدون أي مكتبات خارجية وبتكلفة $0 LLM.</strong>
</p>

---

## 🔥 لماذا ForgeCore؟

<p align="center">
  <img src="./assets/forgecore-vs-chaos.svg" alt="مقارنة العمل بدون ForgeCore ومع ForgeCore v1.0" width="100%" />
</p>

المهارات النصية العادية تكتفي بتوصية الوكيل *"كن حذراً"*، لكن عند أول فشل في البناء أو الاختبارات قد يقوم الوكيل بتخطي الاختبار عبر `.skip()` أو تعطيل الـ Linter أو كسر دالة مُصدّرة أو الدخول في حلقة ترقيع لا تنتهي.

**ForgeCore** يفرض الانضباط الهندسي **بشكل حتمي (Deterministic)** عبر **6 ركائز أصلية** تعمل على Windows وmacOS وLinux:

| الركيزة | وحدة المحرك | ماذا تحلّ؟ | الضمان الحتمي |
|---|---|---|---|
| **1 — توجيه المخاطر والأبواب** | [`engine/guards.cjs`](engine/guards.cjs) (`triage`) | المبالغة في الإجراءات للتعديلات البسيطة أو التهور مع الهجرات | يصنّف التغيير تلقائياً إلى **Tier 0–3** ويميز **الأبواب ذات الاتجاه الواحد** (Auth / DB / API) عن **ذات الاتجاهين** مع `SKILL.md` أقل من **`650` توكن**. |
| **2 — السجل وقاطع الـ 3 محاولات** | [`engine/ledger.cjs`](engine/ledger.cjs) | فقدان السياق بعد الـ Compaction وحلقات الترقيع اللانهائية | يفحص الخطط (`plan-check`)، يرفض إغلاق أي مهمة دون **Exit 0** (`task-done`)، يُفعّل **قاطع الدائرة المعماري بعد 3 محاولات فاشلة**، ويعزل نقاط الحفظ لكل `git worktree`. |
| **3 — منع الغش وكشف كسر العقود** | [`engine/guards.cjs`](engine/guards.cjs) | تخطي الاختبارات، كسر الواجهات، وانحراف ملفات الـ Staging | يمنع `.skip`/`.only` وحذف الاختبارات و`@ts-ignore`/`eslint-disable` وتعديل الإعدادات المحمية، ويكشف حذف exports/routes/`.env` وانحراف **`INDEX-only`**. |
| **4 — فاحص الويب والباك-إند والـ Verify** | [`engine/verify-audit.cjs`](engine/verify-audit.cjs) | شلالات `await` واختبارات Playwright الهشة وثغرات الإنتاج | فاحص ثابت لـ **+22 قاعدة** في `<25ms` (تجميع ذكي لشلالات `await`، حظر Barrels، `any`، LCP، A11y، `fetch`/`SELECT *` غير المحدودة، `waitForTimeout`) + منفّذ تحقق سداسي المراحل. |
| **5 — نظام Hooks بباب واحد** | [`engine/fc-hooks.cjs`](engine/fc-hooks.cjs) | ملفات `hooks.json` الضخمة والفحص البطيء بعد كل تعديل | نقطة دخول واحدة (`minimal \| standard \| strict`) تحمي ملفات الإعدادات وتمنع `--no-verify` والـ Force-Push لـ `main` وتُجمّع التعديلات في فحص واحد عند `Stop`. |
| **6 — التعلّم الذاتي الآمن (`stage → promote`)** | [`engine/admission.cjs`](engine/admission.cjs) | تسرب الأسرار والمسارات الشخصية وتضخم القواعد القديمة | يفصل الاقتراح عن القبول الحتمي (يرفض الأسرار ومسارات المستخدمين وحقن التعليمات ورموز BiDi) مع أرشفة قابلة للاسترجاع في `.archive/`. |

---

## 🏗️ المعمارية ومعاينة التشغيل الحقيقية

<p align="center">
  <img src="./assets/forgecore-architecture.svg" alt="المعمارية السداسية لمحرك ForgeCore" width="100%" />
</p>

<p align="center">
  <img src="./assets/forgecore-terminal-preview.svg" alt="معاينة حية لمخرجات أوامر ForgeCore CLI" width="100%" />
</p>

---

## 🚀 البدء السريع والتثبيت (16 منصة ذكاء اصطناعي)

لا يحتاج `npm install` ولا Python — يعمل مباشرة على **Node.js 18+**:

```bash
# تثبيت المهارة عالمياً على جميع منصات الذكاء الاصطناعي الـ 16:
node scripts/forgecore-install.cjs --all

# التحقق من حالة التثبيت:
node scripts/forgecore-install.cjs --status

# تشغيل اختبارات التحقق الشاملة (16/16 E2E):
node tests/e2e-test.cjs
```

### أهم أوامر الـ CLI (`node scripts/cli.cjs <cmd>`)

```bash
# تهيئة المشروع وفحص البيئة:
node scripts/cli.cjs init
node scripts/cli.cjs doctor

# تصنيف خطورة التعديلات (Tier 0-3):
node scripts/cli.cjs triage --base main

# التحقق من جودة المواصفة SPEC قبل كتابة الكود:
node scripts/cli.cjs plan-check ./SPEC-feature.md

# بدء وإغلاق شريحة عمل (يرفض الإغلاق دون Exit 0):
node scripts/cli.cjs task-start --id T-1 --title "تأمين المصادقة" --tier "Tier 2"
node scripts/cli.cjs task-done  --id T-1 --cmd "npm test" --summary "تم التحقق الكامل"

# فحوصات الجودة والأداء وكسر العقود والمراجعة:
node scripts/cli.cjs guard --base main --strict
node scripts/cli.cjs contract-diff --base main
node scripts/cli.cjs audit ./src
node scripts/cli.cjs verify --base main
node scripts/cli.cjs review-pack --base main --out ./review-pack.md

# توليد إعدادات Hooks بباب واحد:
node scripts/cli.cjs hooks-config
```

---

## 📚 الكتيّبات المرجعية التدريجية (`references/`)

1. [`references/01-spec-plan-and-tdd.md`](references/01-spec-plan-and-tdd.md) — المواصفات، الشرائح العمودية، TDD الصارم، ومصفوفة الحدود والطفرات.
2. [`references/02-debugging-and-verification.md`](references/02-debugging-and-verification.md) — التشخيص المنهجي، قاطع الـ 3 محاولات، بوابة الإثبات الطازج، والتحقق ضد الغش.
3. [`references/03-review-worktrees-and-ship.md`](references/03-review-worktrees-and-ship.md) — المراجعة بدون مجاملة، كشف `INDEX-only`، هجرات Expand-Contract، وخطة التراجع.
4. [`references/04-modern-web-react-ts-and-e2e.md`](references/04-modern-web-react-ts-and-e2e.md) — أداء الويب الحديث وReact/TS، موثوقية الباك-إند، A11y، ودورة Playwright CLI.
5. [`references/05-harness-hooks-and-self-learning.md`](references/05-harness-hooks-and-self-learning.md) — نظام Hooks الموحّد، حماية الإعدادات، وبوابة `stage → promote → .archive/`.

---

## 📜 الترخيص

مُرخّص بموجب [رخصة MIT](LICENSE).

</div>
