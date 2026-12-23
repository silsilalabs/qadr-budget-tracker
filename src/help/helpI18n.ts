export const helpEn = {
  // Getting started
  "help.art.accounts.title": "Accounts & opening balances",
  "help.art.accounts.summary":
    "Track current accounts, savings, credit cards, and cash wallets in one ledger.",
  "help.art.accounts.b1":
    "Each account tracks its own currency (new accounts start in your main currency) and balance. Your opening balance sets the anchor balance as of the date you choose; transactions on or after that date move the balance forward.",
  "help.art.accounts.b2":
    "For credit cards, enter money you owe as a negative balance (for example, -1,000). You can also add optional credit limit, statement day, payment due day, and APR to unlock due-date badges and the debt payoff planner.",

  "help.art.categories.title": "Categories",
  "help.art.categories.summary":
    "Group transactions to see where your money goes and set monthly budgets.",
  "help.art.categories.b1":
    "Categories in {app} have no fixed income or expense kind — you can assign any category to expenses or income. Any transaction without a category shows up as Uncategorised.",
  "help.art.categories.b2":
    "Customize each category with a name, description, emoji, and colour on the Categories page.",

  "help.art.recommended-categories.title": "Recommended categories",
  "help.art.recommended-categories.summary":
    "Create the 12 categories {app}'s built-in categorisation model already knows.",
  "help.art.recommended-categories.b1":
    "Choosing Add recommended categories creates up to 12 standard categories matching {app}'s Ledger model and maps them directly so bank SMS and import suggestions land in the right category straight away.",
  "help.art.recommended-categories.b2":
    "Existing categories with the same English or Arabic name are reused automatically without duplicating. You can also tick the optional Salary & income category so deposits do not stay Uncategorised.",

  "help.art.budgets.title": "Monthly budgets",
  "help.art.budgets.summary":
    "Set monthly spending targets per category in your main currency.",
  "help.art.budgets.b1":
    "Budgets compare your actual expenses against a monthly limit in your main currency. Leave the end month empty to repeat the budget every month automatically.",
  "help.art.budgets.b2":
    "Only expense transactions count toward budgets; income and transfers between your own accounts are excluded.",

  "help.art.reporting-currency.title": "Main currency",
  "help.art.reporting-currency.summary":
    "Choose the currency used for totals, budgets, and reports across accounts.",
  "help.art.reporting-currency.b1":
    "Each account keeps its own currency, while your main currency (set in Settings) powers Overview totals, Budgets, and Reports. Totals that mix currencies convert at each day's exchange rate.",
  "help.art.reporting-currency.b2":
    "Changing your main currency updates displayed summaries using exchange rates without rewriting the original amounts stored on your accounts.",

  // Adding transactions
  "help.art.quick-add.title": "Quick add",
  "help.art.quick-add.summary":
    "Log an expense, income, or transfer in seconds from any screen.",
  "help.art.quick-add.b1":
    "On desktop web, click the floating + button or press the N key from anywhere (outside text inputs) to open Quick Add. On Android, tap the Add button in the top bar.",
  "help.art.quick-add.b2":
    "Quick Add remembers your last used account, supports foreign currencies with live rate lookup, and lets you open the full editor whenever you need splits or receipts.",

  "help.art.csv-pdf-import.title": "CSV & PDF import with presets",
  "help.art.csv-pdf-import.summary":
    "Import bank statements in bulk with reusable bank column presets.",
  "help.art.csv-pdf-import.b1":
    "Open Transactions and click Import CSV to map columns (date, payee, amount or debit/credit, currency, and category). Save your mapping as a bank preset so future statements from the same bank map automatically.",
  "help.art.csv-pdf-import.b2":
    "{app} checks for duplicates before saving and detects matching transfer legs between your accounts. You can also import text-based bank PDF statements using Import PDF.",

  "help.art.sms-import.title": "SMS import (web paste)",
  "help.art.sms-import.summary":
    "Paste UAE bank SMS alerts in your browser to parse and categorise them.",
  "help.art.sms-import.b1":
    "On the web app, click Import SMS on the Transactions page and paste one or more bank transaction alerts. {app} extracts the amount, merchant, currency, and date locally in your browser.",
  "help.art.sms-import.b2":
    "Review the suggested categories, adjust any row you like, and save them in one batch.",

  "help.art.android-sms-capture.title": "Android SMS auto-capture & Teach SMS",
  "help.art.android-sms-capture.summary":
    "Link bank SMS senders to accounts on Android and teach {app} new message formats.",
  "help.art.android-sms-capture.b1":
    "In the Android app, open More → To review → Bank Links to link each bank sender (and optional card last-4 digits) to an account, backfill past messages, and pause or resume links anytime.",
  "help.art.android-sms-capture.b2":
    "If a bank uses a wording {app} does not recognise yet, the message lands under Couldn't read in To review. Tap Teach to highlight the amount, merchant, and direction so {app} parses that format locally from then on.",

  "help.art.transfers.title": "Transfers between accounts",
  "help.art.transfers.summary":
    "Move money between two of your own accounts without skewing spending.",
  "help.art.transfers.b1":
    "Record credit card payments, savings deposits, or wallet top-ups as a Transfer from one account to another. Transfers never have a category and do not count as income or expenses.",
  "help.art.transfers.b2":
    "For cross-currency transfers (for example AED to USD), you can enter the exact amount credited to the receiving account in its own currency.",

  "help.art.splits-tags.title": "Splits & tags",
  "help.art.splits-tags.summary":
    "Divide a single receipt across categories and label transactions with tags.",
  "help.art.splits-tags.b1":
    "In the full transaction editor, add splits to divide one purchase across multiple categories (for example, groceries and household items from one store). Split totals must match the transaction amount.",
  "help.art.splits-tags.b2":
    "Tags let you group spending across categories — such as a trip name or reimbursable work expense — and filter them on the Transactions page.",

  // Keeping things tidy
  "help.art.inbox-triage.title": "Inbox triage",
  "help.art.inbox-triage.summary":
    "Sort staged alerts, uncategorised rows, and unparsed SMS grouped by merchant.",
  "help.art.inbox-triage.b1":
    "To review has four tabs: From bank messages holds captured bank alerts waiting for approval; Needs a category groups saved transactions that have no category yet; Couldn't read lists bank messages you can teach; Foreign amounts lists foreign-currency spending whose charged amount you can confirm.",
  "help.art.inbox-triage.b2":
    "Items are grouped by merchant so you can approve, categorise, convert to a transfer, or create an auto-categorisation rule for an entire group in one click.",

  "help.art.rules.title": "Auto-categorisation rules",
  "help.art.rules.summary":
    "Automatically assign categories, tags, and clean payee names.",
  "help.art.rules.b1":
    "Open Manage rules from Categories, Settings, or More. Each rule matches text in the payee or notes (contains, starts with, exact, or regex) and an optional amount range.",
  "help.art.rules.b2":
    "Rules run in priority order during imports and can also be applied on demand inside the transaction editor.",

  "help.art.bulk-edit-delete.title": "Bulk edit & delete",
  "help.art.bulk-edit-delete.summary":
    "Update or remove many transactions at once.",
  "help.art.bulk-edit-delete.b1":
    "On the Transactions page, tick the checkboxes next to the rows you want to change (or use Select all), then choose Edit selected to update their category, account, payee, notes, or tags together.",
  "help.art.bulk-edit-delete.b2":
    "Delete selected removes the chosen transactions after confirmation and cleans up any recurring occurrence links automatically.",

  "help.art.deleting-categories.title": "Deleting categories",
  "help.art.deleting-categories.summary":
    "What happens to transactions and budgets when you remove a category.",
  "help.art.deleting-categories.b1":
    "When you delete one or more categories from the Categories page, {app} asks whether to reassign existing transactions to another category or leave them Uncategorised.",
  "help.art.deleting-categories.b2":
    "Any monthly budgets linked to a deleted category are removed with it, while your account balances remain untouched.",

  "help.art.save-queue.title": "The background save queue",
  "help.art.save-queue.summary":
    "Keep navigating while imports and bulk edits finish saving.",
  "help.art.save-queue.b1":
    "Large imports, batch category creation, and bulk edits run through {app}'s background save queue, shown in the small progress dock in the corner.",
  "help.art.save-queue.b2":
    "You can move to other pages while tasks run. {app} warns before you close the browser tab if a save is still in progress.",

  // Planning
  "help.art.budgets-vs-actual.title": "Budgets vs. actual spending",
  "help.art.budgets-vs-actual.summary":
    "Track pacing during the month and spot over-budget categories early.",
  "help.art.budgets-vs-actual.b1":
    "Each budget bar compares this month's expenses in your main currency against your target, showing the remaining amount or how much you are over.",
  "help.art.budgets-vs-actual.b2":
    "If you have foreign-currency transactions with estimated rates, Budgets notes how many estimated amounts are included until you confirm them.",
  "help.art.budgets-vs-actual.b3":
    "Tick \"Carry what's left into next month\" on a budget to roll its leftovers forward. Unspent money is added to next month's limit and overspending is taken from it. The carry continues while each month has a budget with this on, and starts fresh after a gap.",

  "help.art.recurring.title": "Recurring bills & suggestions",
  "help.art.recurring.summary":
    "Track subscriptions, rent, and salary with automatic pattern detection.",
  "help.art.recurring.b1":
    "Recurring schedules track regular expenses or income (daily, weekly, monthly, quarterly, or yearly). Schedules never change account balances until you confirm an occurrence or link an actual transaction.",
  "help.art.recurring.b2":
    "{app} also scans your history to suggest recurring merchants you can accept in one tap or dismiss.",

  "help.art.goals.title": "Goals & sinking funds",
  "help.art.goals.summary":
    "Save toward milestones or set money aside for irregular annual expenses.",
  "help.art.goals.b1":
    "Create either a Savings goal (such as an emergency fund) or a Sinking fund (such as annual car insurance) with a target amount, optional target date, and optional linked account.",
  "help.art.goals.b2":
    "Log contributions directly from the Goals page to track progress and optional ledger transactions.",

  "help.art.net-worth.title": "Net worth",
  "help.art.net-worth.summary":
    "View accounts alongside manual assets and liabilities over time.",
  "help.art.net-worth.b1":
    "Net Worth combines your {app} account balances with manual items such as investments, gold, property, and loans.",
  "help.art.net-worth.b2":
    "Update valuations periodically to build a snapshot history of your total net worth.",

  "help.art.debt-tools.title": "Credit card debt tools",
  "help.art.debt-tools.summary":
    "Monitor card utilisation, due dates, and payoff timelines.",
  "help.art.debt-tools.b1":
    "When a credit card account has a limit, statement day, payment due day, or APR set, Accounts displays utilisation bars and upcoming due-date badges.",
  "help.art.debt-tools.b2":
    "Open the Debt payoff planner on the Accounts page to compare avalanche and snowball payoff timelines across your cards.",

  // Multi-currency
  "help.art.estimated-vs-confirmed.title": "Estimated vs. confirmed amounts",
  "help.art.estimated-vs-confirmed.summary":
    "Understand why foreign purchases show an ≈ estimate before settlement.",
  "help.art.estimated-vs-confirmed.b1":
    "When you spend in a currency different from your account's currency (for example GBP on an AED card), {app} stores both the original merchant charge and an estimated account-currency amount using an exchange rate.",
  "help.art.estimated-vs-confirmed.b2":
    "Estimated rows carry an ≈ badge because your bank's final posted charge may include card FX spread or fees.",

  "help.art.confirming-charged-amount.title": "Confirming the charged amount",
  "help.art.confirming-charged-amount.summary":
    "Replace an estimated FX amount with the exact figure on your statement.",
  "help.art.confirming-charged-amount.b1":
    "Once your bank posts the final charge, open To review → Foreign amounts and enter the exact account-currency amount. {app} updates the implied exchange rate and marks the transaction as confirmed.",
  "help.art.confirming-charged-amount.b2":
    "In Settings, choose whether to prompt for confirmation always, only above a threshold in your main currency, or never.",

  // Privacy & security
  "help.art.data-storage.title": "What is stored where",
  "help.art.data-storage.summary":
    "See which data syncs to your account and what stays on your device.",
  "help.art.data-storage.b1":
    "When signed in, your accounts, categories, transactions, budgets, recurring schedules, goals, net worth items, rules, and settings sync to your Supabase workspace protected by row-level security.",
  "help.art.data-storage.b2":
    "Theme, language, app lock PIN, local SMS links, unparsed SMS bodies, and your Ledger category map stay on your device. Demo workspace changes stay in browser memory only.",

  "help.art.sms-privacy.title": "SMS text stays on your phone",
  "help.art.sms-privacy.summary":
    "How {app} handles bank SMS messages privately on Android.",
  "help.art.sms-privacy.b1":
    "{app} parses bank SMS on-device using local templates and rules. Raw SMS bodies are never uploaded to the server when staging alerts or logging transactions.",
  "help.art.sms-privacy.b2":
    "If you opt in to teaching an unparsed SMS format on desktop, the sample is encrypted end-to-end with AES-256-GCM using a pairing passphrase you enter on both devices.",

  "help.art.model-learning.title": "Ledger model learning & consent",
  "help.art.model-learning.summary":
    "Opt-in personal category suggestions that improve from your corrections.",
  "help.art.model-learning.b1":
    "{app}'s built-in categoriser runs locally using rules and a lightweight model. Personal learning from your category corrections is off by default until you explicitly enable it in SMS import.",
  "help.art.model-learning.b2":
    "When enabled, only cleaned merchant text and your chosen category are recorded — never raw SMS text — and you can turn it off anytime.",

  "help.art.app-lock.title": "App lock & idle timeout",
  "help.art.app-lock.summary":
    "Protect your workspace with an on-device PIN and automatic locking.",
  "help.art.app-lock.b1":
    "In Settings → Security, set a PIN to lock {app} when reopening the app or after a period of inactivity. You can also configure an idle sign-out timer.",
  "help.art.app-lock.b2":
    "The PIN hash stays on that device only; signing out or entering too many wrong PINs signs you out cleanly.",

  "help.art.backup-export.title": "Backup, export & deleting your account",
  "help.art.backup-export.summary":
    "Download a full JSON backup, export CSVs, or delete your account permanently.",
  "help.art.backup-export.b1":
    "In Settings → Data & Backup, download a full JSON backup of your ledger or restore a backup into an empty workspace. You can also export filtered transactions to CSV on the Transactions page.",
  "help.art.backup-export.b2":
    "To leave {app} permanently, use Delete account in Settings. This removes your cloud workspace records and cannot be undone.",

  // FAQ (12 Q&As)
  "help.faq.inbox.title": "Why is a transaction in To review?",
  "help.faq.inbox.summary":
    "Captured bank alerts wait in To review until you review and approve them.",
  "help.faq.inbox.b1":
    "{app} stages captured SMS and webhook alerts in To review so you can verify the account, category, or transfer match before they change your ledger balances.",

  "help.faq.budgetTotals.title": "Why don't my budget totals match?",
  "help.faq.budgetTotals.summary":
    "Budgets include expenses only and convert foreign accounts to your main currency.",
  "help.faq.budgetTotals.b1":
    "Budgets count only expense transactions inside the selected month — transfers and income are excluded. Check also that transactions are categorised and whether any foreign-currency rows are still using estimated FX rates.",

  "help.faq.undoBulk.title": "How do I undo a bulk edit?",
  "help.faq.undoBulk.summary":
    "Re-select the rows to change them back, or restore from a backup.",
  "help.faq.undoBulk.b1":
    "Bulk edits save immediately through the background queue and do not have a one-click undo. Filter for those transactions on the Transactions page to bulk-edit them again, or restore a JSON backup from Settings if you took one beforehand.",

  "help.faq.changeCurrency.title": "How do I change my main currency?",
  "help.faq.changeCurrency.summary":
    "Update it anytime in Settings without changing individual accounts.",
  "help.faq.changeCurrency.b1":
    "Open Settings and pick a new Main currency at the top. Overview totals, Budgets, and Reports immediately recalculate in the new currency while each account keeps its own native currency.",

  "help.faq.skipSetup.title": "What happens if I skip setup?",
  "help.faq.skipSetup.summary":
    "You go straight to the app and can start or replay the walkthrough anytime.",
  "help.faq.skipSetup.b1":
    "Skipping setup hides the walkthrough and never deletes data. If you have zero accounts yet, Overview shows a single shortcut card to add an account or start the walkthrough; you can also restart any chapter from Help or Settings.",

  "help.faq.demoMode.title": "Is demo data saved to my account?",
  "help.faq.demoMode.summary":
    "No — demo changes stay in browser memory until you leave.",
  "help.faq.demoMode.b1":
    "The demo workspace uses synthetic sample data in memory with no backend calls. Sign in to create a synced personal workspace.",

  "help.faq.negativeCredit.title": "Why is my credit card balance negative?",
  "help.faq.negativeCredit.summary":
    "Negative balances represent money you owe so total net balance stays accurate.",
  "help.faq.negativeCredit.b1":
    "{app} subtracts credit card debt from your cash and bank balances to show your true net balance. A credit card payment recorded as a Transfer from your current account brings the card balance back toward zero.",

  "help.faq.offline.title": "Does {app} work offline?",
  "help.faq.offline.summary":
    "You can view cached screens offline; saving changes requires a connection.",
  "help.faq.offline.b1":
    "When offline, {app} shows an offline banner and pauses cloud saves so changes are never lost silently. Reconnect to add, edit, or sync records.",

  "help.faq.unparsedSms.title": "What happens to bank SMS that {app} can't read?",
  "help.faq.unparsedSms.summary":
    "Unrecognised messages stay on your phone under Couldn't read until you teach or dismiss them.",
  "help.faq.unparsedSms.b1":
    "OTPs and balance notices are skipped automatically. Genuine transaction SMS with an unfamiliar layout go to Couldn't read on-device where you can teach {app} the format.",

  "help.faq.householdViewer.title": "Why can't a household viewer add transactions?",
  "help.faq.householdViewer.summary":
    "Viewers have read-only access to shared household data.",
  "help.faq.householdViewer.b1":
    "Household owners can invite members as Editors (who can add and edit shared records) or Viewers (read-only). Ask the household owner to invite you as an Editor if you need write access.",

  "help.faq.duplicateImport.title": "How does {app} avoid duplicates when importing?",
  "help.faq.duplicateImport.summary":
    "CSV and SMS imports match existing transactions and hashes before creating rows.",
  "help.faq.duplicateImport.b1":
    "CSV import flags rows that match an existing date, amount, account, and payee, and skips them by default. Native Android SMS capture also tracks per-message hashes so backfills do not re-import already captured alerts.",

  "help.faq.restartTour.title": "How do I restart the walkthrough?",
  "help.faq.restartTour.summary":
    "Restart the full tour or jump to any single chapter from Help or Settings.",
  "help.faq.restartTour.b1":
    "Open Help (or Settings / More) and click Restart walkthrough or Pick a chapter. Replaying setup chapters only adds new items and never deletes or overwrites your existing data.",
} as const;

export const helpAr: Record<keyof typeof helpEn, string> = {
  // Getting started
  "help.art.accounts.title": "الحسابات والأرصدة الافتتاحية",
  "help.art.accounts.summary":
    "تتبع الحسابات الجارية والتوفير وبطاقات الائتمان والمحافظ النقدية في دفتر واحد.",
  "help.art.accounts.b1":
    "يحتفظ كل حساب بعملته الخاصة (تبدأ الحسابات الجديدة بعملتك الرئيسية) ورصيده. يحدد الرصيد الافتتاحي رصيد البداية في التاريخ الذي تختاره، وتُحدث المعاملات في ذلك التاريخ أو بعده الرصيد للأمام.",
  "help.art.accounts.b2":
    "لبطاقات الائتمان، أدخل المبلغ المستحق عليك كرصيد سالب (مثلاً ‎-1,000). يمكنك أيضاً إضافة الحد الائتماني ويوم كشف الحساب ويوم الاستحقاق ونسبة الفائدة لعرض شارات الاستحقاق ومخطط سداد الديون.",

  "help.art.categories.title": "الفئات",
  "help.art.categories.summary":
    "جمّع المعاملات لمعرفة أين تذهب أموالك وضبط الميزانيات الشهرية.",
  "help.art.categories.b1":
    "لا تملك الفئات في {app} نوع دخل أو مصروف ثابت — يمكنك استخدام أي فئة للمصروفات أو الدخل. وأي معاملة بدون فئة تظهر كغير مصنفة.",
  "help.art.categories.b2":
    "خصّص كل فئة باسم ووصف ورمز تعبيري ولون من صفحة الفئات.",

  "help.art.recommended-categories.title": "الفئات الموصى بها",
  "help.art.recommended-categories.summary":
    "أنشئ الفئات الـ 12 التي يعرفها نموذج التصنيف المدمج في {app}.",
  "help.art.recommended-categories.b1":
    "يؤدي اختيار إضافة الفئات الموصى بها إلى إنشاء حتى 12 فئة قياسية تطابق نموذج {app} وربطها مباشرة حتى تصل اقتراحات رسائل البنك والاستيراد إلى الفئة الصحيحة فوراً.",
  "help.art.recommended-categories.b2":
    "يُعاد استخدام الفئات الموجودة التي تحمل الاسم نفسه بالعربية أو الإنجليزية دون تكرار. ويمكنك أيضاً تحديد فئة الراتب والدخل الاختيارية حتى لا تبقى الإيداعات غير مصنفة.",

  "help.art.budgets.title": "الميزانيات الشهرية",
  "help.art.budgets.summary":
    "حدّد أهداف إنفاق شهرية لكل فئة بعملتك الرئيسية.",
  "help.art.budgets.b1":
    "تقارن الميزانيات مصروفاتك الفعلية بالحد الشهري بالعملة الرئيسية. اترك شهر الانتهاء فارغاً لتتكرر الميزانية تلقائياً كل شهر.",
  "help.art.budgets.b2":
    "تُحتسب معاملات المصروفات فقط ضمن الميزانيات، بينما يُستثنى الدخل والتحويلات بين حساباتك.",

  "help.art.reporting-currency.title": "العملة الرئيسية",
  "help.art.reporting-currency.summary":
    "اختر العملة المستخدمة للإجماليات والميزانيات والتقارير عبر حساباتك.",
  "help.art.reporting-currency.b1":
    "يحتفظ كل حساب بعملته الخاصة، بينما تُستخدم العملة الرئيسية (من الإعدادات) لحساب ملخصات النظرة العامة والميزانيات والتقارير. تُحوَّل الإجماليات التي تجمع عملات مختلفة بسعر صرف كل يوم.",
  "help.art.reporting-currency.b2":
    "تغيير العملة الرئيسية يحدّث الملخصات المعروضة باستخدام أسعار الصرف دون تعديل المبالغ الأصلية المحفوظة في حساباتك.",

  // Adding transactions
  "help.art.quick-add.title": "الإضافة السريعة",
  "help.art.quick-add.summary":
    "سجّل مصروفاً أو دخلاً أو تحويلاً خلال ثوانٍ من أي شاشة.",
  "help.art.quick-add.b1":
    "على الويب، اضغط زر + العائم أو مفتاح N من أي مكان (خارج حقول النص) لفتح الإضافة السريعة. وعلى أندرويد، اضغط زر الإضافة في الشريط العلوي.",
  "help.art.quick-add.b2":
    "تتذكر الإضافة السريعة آخر حساب استخدمته وتدعم العملات الأجنبية مع جلب سعر الصرف، وتتيح فتح المحرر الكامل عند الحاجة للتقسيم أو الإيصالات.",

  "help.art.csv-pdf-import.title": "استيراد CSV وPDF مع القوالب",
  "help.art.csv-pdf-import.summary":
    "استورد كشوف البنك دفعة واحدة مع حفظ قوالب الأعمدة لكل بنك.",
  "help.art.csv-pdf-import.b1":
    "افتح المعاملات واضغط استيراد CSV لربط الأعمدة (التاريخ والجهة والمبلغ أو المدين/الدائن والعملة والفئة). احفظ الربط كقالب بنك ليتعرف عليه {app} تلقائياً لاحقاً.",
  "help.art.csv-pdf-import.b2":
    "يتحقق {app} من التكرارات قبل الحفظ ويكتشف التحويلات المتطابقة بين حساباتك. ويمكنك أيضاً استيراد كشوف PDF النصية عبر استيراد PDF.",

  "help.art.sms-import.title": "استيراد الرسائل (لصق على الويب)",
  "help.art.sms-import.summary":
    "الصق تنبيهات رسائل البنوك الإماراتية في المتصفح لتحليلها وتصنيفها.",
  "help.art.sms-import.b1":
    "على تطبيق الويب، اضغط استيراد رسائل SMS في صفحة المعاملات والصق رسالة أو أكثر. يستخرج {app} المبلغ والتاجر والعملة والتاريخ محلياً في متصفحك.",
  "help.art.sms-import.b2":
    "راجع الفئات المقترحة وعدّل ما تشاء ثم احفظها دفعة واحدة.",

  "help.art.android-sms-capture.title": "الالتقاط التلقائي لرسائل أندرويد وتعليم الصيغة",
  "help.art.android-sms-capture.summary":
    "اربط مرسلي رسائل البنك بحساباتك على أندرويد وعلّم {app} الصيغ الجديدة.",
  "help.art.android-sms-capture.b1":
    "في تطبيق أندرويد، افتح المزيد ← وارد الرسائل والالتقاط التلقائي لربط كل مرسل بنكي (وآخر 4 أرقام اختيارية للبطاقة) بحساب، وفحص الرسائل السابقة أو إيقاف الرابط مؤقتاً.",
  "help.art.android-sms-capture.b2":
    "إذا استخدم بنكك صيغة لا يعرفها {app} بعد، تبقى الرسالة ضمن الرسائل غير المقروءة على هاتفك. اضغط تعليم لتحديد المبلغ والتاجر والاتجاه ليقرأها {app} محلياً لاحقاً.",

  "help.art.transfers.title": "التحويلات بين الحسابات",
  "help.art.transfers.summary":
    "انقل المال بين حساباتك الخاصة دون التأثير على أرقام الإنفاق.",
  "help.art.transfers.b1":
    "سجّل سداد بطاقة الائتمان أو التحويل للتوفير كعملية تحويل بين حسابين. لا تحمل التحويلات فئة ولا تُحسب كدخل أو مصروف.",
  "help.art.transfers.b2":
    "في التحويلات بين عملتين مختلفتين (مثل AED إلى USD)، يمكنك إدخال المبلغ الدقيق الذي وصل إلى الحساب المستلم بعملته.",

  "help.art.splits-tags.title": "التقسيم والوسوم",
  "help.art.splits-tags.summary":
    "قسّم فاتورة واحدة على عدة فئات وصنّف المعاملات بالوسوم.",
  "help.art.splits-tags.b1":
    "في المحرر الكامل للمعاملة، أضف تقسيمات لتوزيع عملية شراء واحدة على عدة فئات (مثل بقالة ومستلزمات منزل). يجب أن يساوي مجموع التقسيمات مبلغ المعاملة.",
  "help.art.splits-tags.b2":
    "تتيح الوسوم تجميع المصروفات عبر الفئات — مثل اسم رحلة أو مصروف عمل قابل للاسترداد — وتصفيتها في صفحة المعاملات.",

  // Keeping things tidy
  "help.art.inbox-triage.title": "فرز الوارد",
  "help.art.inbox-triage.summary":
    "رتّب التنبيهات المعلّقة والصفوف غير المصنفة والرسائل غير المقروءة حسب التاجر.",
  "help.art.inbox-triage.b1":
    "يضم الوارد ثلاثة تبويبات: الوارد المعلّق لتنبيهات البنك بانتظار الاعتماد، وغير المصنفة في الدفتر للمعاملات المحفوظة بلا فئة، والصيغ غير المقروءة لأنماط الرسائل التي يمكنك تعليمها.",
  "help.art.inbox-triage.b2":
    "تُجمع العناصر حسب التاجر لتتمكن من اعتمادها أو تصنيفها أو تحويلها إلى تحويل أو إنشاء قاعدة تصنيف لها بنقرة واحدة.",

  "help.art.rules.title": "قواعد التصنيف التلقائي",
  "help.art.rules.summary":
    "عيّن الفئات والوسوم وأسماء الجهات النظيفة تلقائياً.",
  "help.art.rules.b1":
    "افتح إدارة القواعد من الفئات أو الإعدادات أو المزيد. تطابق كل قاعدة نصاً في الجهة أو الملاحظات (يحتوي، يبدأ بـ، مطابق، أو تعبير نمطي) ونطاق مبلغ اختياري.",
  "help.art.rules.b2":
    "تعمل القواعد حسب الأولوية أثناء الاستيراد ويمكن تطبيقها يدوياً داخل محرر المعاملة.",

  "help.art.bulk-edit-delete.title": "التعديل والحذف الجماعي",
  "help.art.bulk-edit-delete.summary":
    "حدّث أو احذف عدة معاملات دفعة واحدة.",
  "help.art.bulk-edit-delete.b1":
    "في صفحة المعاملات، حدد مربعات الاختيار بجانب الصفوف المطلوبة (أو تحديد الكل) ثم اختر تعديل المحدد لتغيير الفئة أو الحساب أو الجهة أو الملاحظات أو الوسوم معاً.",
  "help.art.bulk-edit-delete.b2":
    "يحذف خيار حذف المحدد المعاملات المختارة بعد التأكيد ويزيل أي روابط متكررة مرتبطة بها تلقائياً.",

  "help.art.deleting-categories.title": "حذف الفئات",
  "help.art.deleting-categories.summary":
    "ماذا يحدث للمعاملات والميزانيات عند حذف فئة.",
  "help.art.deleting-categories.b1":
    "عند حذف فئة أو أكثر من صفحة الفئات، يسألك {app} إن كنت تريد نقل معاملاتها إلى فئة أخرى أو تركها غير مصنفة.",
  "help.art.deleting-categories.b2":
    "تُزال أي ميزانيات شهرية مرتبطة بالفئة المحذوفة، بينما تبقى أرصدة حساباتك كما هي دون تغيير.",

  "help.art.save-queue.title": "قائمة الحفظ في الخلفية",
  "help.art.save-queue.summary":
    "واصل التنقل بينما تكتمل عمليات الاستيراد والتعديل الجماعي.",
  "help.art.save-queue.b1":
    "تُنفذ عمليات الاستيراد الكبيرة وإنشاء الفئات الجماعي والتعديل الجماعي عبر قائمة الحفظ في الخلفية الظاهرة في شريط التقدم بالزاوية.",
  "help.art.save-queue.b2":
    "يمكنك الانتقال لصفحات أخرى أثناء الحفظ، وينبهك {app} قبل إغلاق التبويب إذا كانت هناك عملية حفظ قيد التنفيذ.",

  // Planning
  "help.art.budgets-vs-actual.title": "الميزانية مقابل الإنفاق الفعلي",
  "help.art.budgets-vs-actual.summary":
    "تابع وتيرة الإنفاق خلال الشهر ولاحظ الفئات التي تقترب من الحد مبكراً.",
  "help.art.budgets-vs-actual.b1":
    "يقارن كل شريط ميزانية مصروفات هذا الشهر بالعملة الرئيسية مع سقفك المحدد ويعرض المتبقي أو مقدار التجاوز.",
  "help.art.budgets-vs-actual.b2":
    "إذا كانت لديك معاملات بعملات أجنبية بأسعار تقديرية، يوضح قسم الميزانيات عدد المبالغ التقديرية المشمولة حتى تؤكدها.",
  "help.art.budgets-vs-actual.b3":
    "فعّل \"ترحيل المتبقي إلى الشهر التالي\" في الميزانية لنقل ما تبقى منها. يُضاف المبلغ غير المصروف إلى حد الشهر التالي، ويُخصم منه ما تجاوزته. يستمر الترحيل ما دامت لكل شهر ميزانية مفعّل فيها هذا الخيار، ويبدأ من جديد بعد أي انقطاع.",

  "help.art.recurring.title": "المدفوعات المتكررة والاقتراحات",
  "help.art.recurring.summary":
    "تتبع الاشتراكات والإيجار والراتب مع اكتشاف تلقائي للأنماط.",
  "help.art.recurring.b1":
    "تتابع الجداول المتكررة المصروفات أو الدخل المنتظم (يومياً أو أسبوعياً أو شهرياً أو ربع سنوي أو سنوي). ولا تتغير الأرصدة حتى تؤكد الدفع أو تربط معاملة فعلية.",
  "help.art.recurring.b2":
    "يفحص {app} سجلك أيضاً لاقتراح الجهات المتكررة لقبولها بنقرة واحدة أو تجاهلها.",

  "help.art.goals.title": "الأهداف وصناديق التوفير",
  "help.art.goals.summary":
    "ادّخر لأهدافك أو خصّص مبالغ للمصروفات السنوية غير المنتظمة.",
  "help.art.goals.b1":
    "أنشئ هدف ادخار (مثل صندوق طوارئ) أو صندوق مخصصات (مثل تأمين السيارة السنوي) مع مبلغ مستهدف وتاريخ اختياري وحساب مرتبط اختياري.",
  "help.art.goals.b2":
    "سجّل المساهمات مباشرة من صفحة الأهداف لمتابعة تقدمك.",

  "help.art.net-worth.title": "صافي الثروة",
  "help.art.net-worth.summary":
    "اعرض حساباتك إلى جانب الأصول والالتزامات اليدوية بمرور الوقت.",
  "help.art.net-worth.b1":
    "يجمع صافي الثروة أرصدة حساباتك في {app} مع العناصر اليدوية مثل الاستثمارات والذهب والعقارات والقروض.",
  "help.art.net-worth.b2":
    "حدّث التقييمات دورياً لبناء سجل تاريخي لتطور صافي ثروتك.",

  "help.art.debt-tools.title": "أدوات ديون بطاقات الائتمان",
  "help.art.debt-tools.summary":
    "راقب نسبة استخدام البطاقة ومواعيد الاستحقاق وخطط السداد.",
  "help.art.debt-tools.b1":
    "عند ضبط الحد الائتماني ويوم كشف الحساب ويوم الاستحقاق أو نسبة الفائدة على البطاقة، تعرض صفحة الحسابات شريط الاستخدام وشارات الاستحقاق القادم.",
  "help.art.debt-tools.b2":
    "افتح مخطط سداد الديون في صفحة الحسابات لمقارنة استراتيجيتي السداد السريع وتدريج الديون.",

  // Multi-currency
  "help.art.estimated-vs-confirmed.title": "المبالغ التقديرية مقابل المؤكدة",
  "help.art.estimated-vs-confirmed.summary":
    "افهم سبب ظهور علامة ≈ التقديرية للمشتريات الأجنبية قبل التسوية.",
  "help.art.estimated-vs-confirmed.b1":
    "عند الشراء بعملة تختلف عن عملة حسابك (مثل GBP على بطاقة بعملة AED)، يحفظ {app} مبلغ التاجر الأصلي مع مبلغ تقديري بعملة الحساب حسب سعر الصرف.",
  "help.art.estimated-vs-confirmed.b2":
    "تحمل الصفوف التقديرية شارة ≈ لأن المبلغ النهائي الذي يقيده البنك قد يشمل فرق سعر الصرف أو رسوم البطاقة.",

  "help.art.confirming-charged-amount.title": "تأكيد المبلغ المخصوم",
  "help.art.confirming-charged-amount.summary":
    "استبدل المبلغ التقديري بالرقم الدقيق الظاهر في كشف البنك.",
  "help.art.confirming-charged-amount.b1":
    "عندما يقيد البنك المبلغ النهائي، افتح تأكيد المبالغ الأجنبية (من النظرة العامة أو المعاملات أو المزيد) وأدخل المبلغ الدقيق بعملة الحساب ليحدّث {app} سعر الصرف الفعلي ويعلّمها كمؤكدة.",
  "help.art.confirming-charged-amount.b2":
    "يمكنك من الإعدادات اختيار طلب التأكيد دائماً، أو فوق حد معين بالعملة الرئيسية، أو عدم الطلب أبداً.",

  // Privacy & security
  "help.art.data-storage.title": "أين تُحفظ بياناتك",
  "help.art.data-storage.summary":
    "اعرف ما الذي يتزامن مع حسابك وما الذي يبقى على جهازك فقط.",
  "help.art.data-storage.b1":
    "عند تسجيل الدخول، تتزامن حساباتك وفئاتك ومعاملاتك وميزانياتك وجداولك المتكررة وأهدافك وصافي ثروتك وقواعدك وإعداداتك مع مساحة Supabase الخاصة بك والمحمية بسياسات أمان الصفوف.",
  "help.art.data-storage.b2":
    "تبقى المظهر واللغة ورمز قفل التطبيق وروابط الرسائل المحلية ونصوص الرسائل غير المقروءة وخريطة فئات النموذج على جهازك فقط. ولا تُحفظ تغييرات العرض التجريبي إلا في ذاكرة المتصفح.",

  "help.art.sms-privacy.title": "نصوص الرسائل تبقى على هاتفك",
  "help.art.sms-privacy.summary":
    "كيف يتعامل {app} بخصوصية مع رسائل البنوك على أندرويد.",
  "help.art.sms-privacy.b1":
    "يحلل {app} رسائل البنك على الجهاز باستخدام القوالب والقواعد المحلية. ولا تُرفع نصوص الرسائل الخام إلى الخادم أبداً عند تجهيز التنبيهات أو تسجيل المعاملات.",
  "help.art.sms-privacy.b2":
    "إذا اخترت طوعاً تعليم صيغة رسالة غير مقروءة على الحاسوب، تُشفّر العينة من طرف إلى طرف بتشفير AES-256-GCM بعبارة مرور تدخلها على الجهازين.",

  "help.art.model-learning.title": "تعلّم نموذج التصنيف والموافقة",
  "help.art.model-learning.summary":
    "اقتراحات فئات شخصية اختيارية تتحسن من تصحيحاتك.",
  "help.art.model-learning.b1":
    "يعمل مصنّف {app} المدمج محلياً بالقواعد ونموذج خفيف. التعلّم الشخصي من تصحيحاتك متوقف افتراضياً ولا يعمل إلا بعد تفعيله صراحة من نافذة استيراد الرسائل.",
  "help.art.model-learning.b2":
    "عند تفعيله، يُسجَّل اسم التاجر المنظّف والفئة المختارة فقط — دون أي نص رسالة خام — ويمكنك إيقافه في أي وقت.",

  "help.art.app-lock.title": "قفل التطبيق ومؤقت الخمول",
  "help.art.app-lock.summary":
    "احمِ مساحتك المالية برمز PIN على الجهاز وقفل تلقائي.",
  "help.art.app-lock.b1":
    "من الإعدادات ← الأمان، عيّن رمز PIN لقفل {app} عند إعادة الفتح أو بعد مدة من عدم النشاط، ويمكنك أيضاً ضبط تسجيل خروج تلقائي عند الخمول.",
  "help.art.app-lock.b2":
    "يبقى تجزئة رمز PIN على ذلك الجهاز فقط، ويؤدي تسجيل الخروج أو تكرار المحاولات الخاطئة إلى تسجيل خروج آمن.",

  "help.art.backup-export.title": "النسخ الاحتياطي والتصدير وحذف الحساب",
  "help.art.backup-export.summary":
    "نزّل نسخة احتياطية كاملة بصيغة JSON أو صدّر CSV أو احذف حسابك نهائياً.",
  "help.art.backup-export.b1":
    "من الإعدادات ← البيانات والنسخ الاحتياطي، نزّل نسخة JSON كاملة لدفترك أو استعد نسخة في مساحة فارغة. كما يمكنك تصدير المعاملات المصفّاة إلى CSV من صفحة المعاملات.",
  "help.art.backup-export.b2":
    "لمغادرة {app} نهائياً، استخدم حذف الحساب في الإعدادات لإزالة سجلات مساحتك السحابية نهائياً دون إمكانية التراجع.",

  // FAQ (12 Q&As)
  "help.faq.inbox.title": "لماذا توجد معاملة في الوارد؟",
  "help.faq.inbox.summary":
    "تنتظر تنبيهات البنك الملتقطة في الوارد حتى تراجعها وتعتمدها.",
  "help.faq.inbox.b1":
    "يضع {app} تنبيهات الرسائل والربط التلقائي في الوارد لتتحقق من الحساب والفئة أو مطابقة التحويل قبل أن تغير أرصدة دفترك.",

  "help.faq.budgetTotals.title": "لماذا لا تتطابق إجماليات الميزانية؟",
  "help.faq.budgetTotals.summary":
    "تشمل الميزانيات المصروفات فقط وتحوّل الحسابات الأجنبية إلى العملة الرئيسية.",
  "help.faq.budgetTotals.b1":
    "تحتسب الميزانيات المصروفات فقط خلال الشهر المحدد وتستثني التحويلات والدخل. تأكد أيضاً من تصنيف معاملاتك وتحقق مما إذا كانت بعض المعاملات الأجنبية لا تزال بأسعار صرف تقديرية.",

  "help.faq.undoBulk.title": "كيف أتراجع عن تعديل جماعي؟",
  "help.faq.undoBulk.summary":
    "أعد تحديد الصفوف لتغييرها مجدداً، أو استعد نسخة احتياطية.",
  "help.faq.undoBulk.b1":
    "تُحفظ التعديلات الجماعية فوراً عبر قائمة الحفظ ولا يوجد زر تراجع بنقرة واحدة. صفِّ تلك المعاملات في صفحة المعاملات لتعديلها مجدداً، أو استعد نسخة JSON احتياطية من الإعدادات إذا كنت قد حفظتها مسبقاً.",

  "help.faq.changeCurrency.title": "كيف أغيّر العملة الرئيسية؟",
  "help.faq.changeCurrency.summary":
    "حدّثها في أي وقت من الإعدادات دون تغيير عملات الحسابات.",
  "help.faq.changeCurrency.b1":
    "افتح الإعدادات واختر العملة الرئيسية الجديدة في الأعلى. تُعاد حسابات النظرة العامة والميزانيات والتقارير فوراً بالعملة الجديدة مع بقاء كل حساب بعملته الأصلية.",

  "help.faq.skipSetup.title": "ماذا يحدث إذا تخطيت الإعداد؟",
  "help.faq.skipSetup.summary":
    "تنتقل مباشرة إلى التطبيق ويمكنك بدء الجولة أو إعادتها في أي وقت.",
  "help.faq.skipSetup.b1":
    "يخفي التخطي الجولة ولا يحذف أي بيانات. وإذا لم يكن لديك أي حساب بعد، تعرض النظرة العامة بطاقة واحدة لإضافة حساب أو بدء الجولة، ويمكنك إعادة أي فصل من المساعدة أو الإعدادات.",

  "help.faq.demoMode.title": "هل تُحفظ بيانات العرض التجريبي في حسابي؟",
  "help.faq.demoMode.summary":
    "لا — تبقى التغييرات التجريبية في ذاكرة المتصفح حتى المغادرة.",
  "help.faq.demoMode.b1":
    "تستخدم مساحة العرض التجريبي بيانات افتراضية في الذاكرة دون الاتصال بالخادم. سجّل الدخول لإنشاء مساحة شخصية متزامنة.",

  "help.faq.negativeCredit.title": "لماذا رصيد بطاقتي الائتمانية سالب؟",
  "help.faq.negativeCredit.summary":
    "يمثل الرصيد السالب المبلغ المستحق عليك ليبقى صافي رصيدك دقيقاً.",
  "help.faq.negativeCredit.b1":
    "يطرح {app} مستحقات بطاقة الائتمان من أرصدتك النقدية والبنكية لعرض صافي وضعك الحقيقي. وعند تسجيل سداد البطاقة كتحويل من حسابك الجاري يعود رصيدها نحو الصفر.",

  "help.faq.offline.title": "هل يعمل {app} بدون إنترنت؟",
  "help.faq.offline.summary":
    "يمكنك عرض الشاشات المخزنة مؤقتاً؛ بينما يتطلب حفظ التغييرات اتصالاً.",
  "help.faq.offline.b1":
    "عند انقطاع الاتصال يعرض {app} شريط عدم الاتصال ويوقف الحفظ السحابي حتى لا تضيع تعديلاتك بصمت. أعد الاتصال لإضافة السجلات أو تعديلها.",

  "help.faq.unparsedSms.title": "ماذا يحدث لرسائل البنك التي لا يستطيع {app} قراءتها؟",
  "help.faq.unparsedSms.summary":
    "تبقى الرسائل غير المعروفة على هاتفك في الرسائل غير المقروءة حتى تعلّمها أو تتجاهلها.",
  "help.faq.unparsedSms.b1":
    "يتم تخطي رموز التحقق OTP وإشعارات الرصيد تلقائياً. أما رسائل المعاملات ذات الصيغة الجديدة فتصل إلى الرسائل غير المقروءة على جهازك لتعليم {app} صيغتها.",

  "help.faq.householdViewer.title": "لماذا لا يستطيع المشاهد في الأسرة إضافة معاملات؟",
  "help.faq.householdViewer.summary":
    "يملك المشاهد صلاحية القراءة فقط للبيانات المشتركة.",
  "help.faq.householdViewer.b1":
    "يستطيع مالك الأسرة دعوة الأعضاء كمحررين (مع صلاحية الإضافة والتعديل) أو مشاهدين (قراءة فقط). اطلب من المالك دعوتك كمحرر إذا احتجت إلى التعديل.",

  "help.faq.duplicateImport.title": "كيف يتجنب {app} التكرار عند الاستيراد؟",
  "help.faq.duplicateImport.summary":
    "يتحقق استيراد CSV والرسائل من المعاملات الموجودة وبصمات الرسائل قبل الإضافة.",
  "help.faq.duplicateImport.b1":
    "يميّز استيراد CSV الصفوف المطابقة لمعاملة موجودة بالتاريخ والمبلغ والحساب والجهة ويتخطاها افتراضياً. كما يتتبع التقاط رسائل أندرويد بصمة كل رسالة لتجنب تكرارها عند الفحص السابق.",

  "help.faq.restartTour.title": "كيف أعيد تشغيل الجولة الإرشادية؟",
  "help.faq.restartTour.summary":
    "أعد تشغيل الجولة كاملة أو اختر أي فصل من المساعدة أو الإعدادات.",
  "help.faq.restartTour.b1":
    "افتح المساعدة (أو الإعدادات / المزيد) واضغط إعادة تشغيل الجولة أو اختر فصلاً. إعادة فصول الإعداد تضيف عناصر جديدة فقط ولا تحذف أو تستبدل بياناتك أبداً.",
};
