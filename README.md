# ফাঁকা পাতা — উইকিসংকলন প্রুফরিডিং সহায়ক

বাংলা উইকিসংকলনের বইয়ের **ফাঁকা/খালি পাতা** খুঁজে বের করার, স্ক্যান দেখে
যাচাই করার এবং **“লেখাবিহীন”** (pagequality level 0) হিসেবে প্রুফ করার টুল।
অ্যাপটি **Next.js 16 + TypeScript**-এ লেখা।

![ফাঁকা পাতা টুলের স্ক্রিনশট](docs/screenshot-main.jpg)

## দুটো এডিট মোড

### ১. ম্যানুয়াল / পাবলিক (লগইন ছাড়াও)

- বিশ্লেষণ, স্ক্যান ব্রাউজার, ভিউয়ার — সবই কাজ করে।
- প্রতি পাতার জন্য **“উইকিসংকলনে খুলুন”** বাটন; পাতাটি খুলে উইকিসংকলনের
  Page: পাতায় **“লেখাবিহীন”** বাটনে ক্লিক করে সেভ করতে হয়।
- “লেখাবিহীন কপি” চাপলে প্রয়োজনীয় উইকিটেক্সট ক্লিপবোর্ডে যায়।
- একসাথে বাল্ক সেভ হবে না — এক পাতা করে।

### ২. উইকিমিডিয়া অ্যাকাউন্ট মোড (OAuth 2.0)

- ব্যবহারকারী **উইকিমিডিয়ার নিজের OAuth পেজে** লগইন করে অনুমতি দেয়।
- টুল **পাসওয়ার্ড কখনো দেখে না বা সংরক্ষণ করে না**। শুধু OAuth access token
  (এবং সম্ভব হলে refresh token) এনক্রিপ্টেড JWE কুকিতে রাখা হয়।
- সেশন প্রতি ব্রাউজারের জন্য আলাদা; `httpOnly`, `Secure`, `SameSite=Lax`।
- লগইন থাকলে একসাথে সব নির্বাচিত পাতা সেভ করা যায়; ডিফল্ট **পরীক্ষা মোড**
  (dry-run)।
- সম্পাদনা আপনার নিজের অ্যাকাউন্টের নামে হয় এবং উইকিতে অ্যাপের নামে ট্যাগ
  হয়। যেকোনো সময় **Special:OAuthManageMyGrants** থেকে অনুমতি বাতিল করা যায়।

> OAuth টোকেন দিয়ে সম্পাদনা করলে কেউ আপনার পাসওয়ার্ড জানে না। তবু একসাথে
> অনেক পাতা সম্পাদনার আগে বইয়ের সব পাতা চোখে যাচাই করুন এবং সম্প্রদায়ের
> সম্পাদনা-নীতি মেনে চলুন।

## OAuth কনজিউমার নিবন্ধন (একবার)

1. <https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose> খুলুন।
2. অ্যাপের নাম/বর্ণনা দিন।
3. **Callback URL** দিন:
   - লোকাল: `http://localhost:3000/api/oauth/callback`
   - ডিপ্লয়: `https://<আপনার-ডোমেইন>/api/oauth/callback`
4. Grants-এ অন্তত **`editpage`** (Edit existing pages) এবং
   **`createeditmovepage`** (Create, edit, and move pages) নির্বাচন করুন —
   নতুন ফাঁকা পাতা তৈরিতেও সম্পাদনার অনুমতি লাগে।
5. নিবন্ধন শেষে পাওয়া **Client ID** ও **Client Secret** কপি করুন।

> অনুমোদনের আগে শুধু নিবন্ধনকারী অ্যাকাউন্টই অ্যাপটি ব্যবহার করতে পারবে।
> অন্যদের ব্যবহারের জন্য অনুমোদন প্রয়োজন। গোপন কী কখনো Git-এ কমিট করবেন না।

## যা যা আছে

- নির্ঘণ্ট `<pagelist>` পড়ে ফাঁকা পাতা খোঁজা; বিদ্যমান খালি `পাতা:` পৃষ্ঠাও।
- শুধু ফাঁকা/খালি পাতার গ্যালারি, স্ক্যান থাম্বনেইল, বড় ভিউয়ার, জুম।
- পুরো বইয়ের **স্ক্যান ব্রাউজার** (৪৮ পাতা/পৃষ্ঠা, jump), স্ক্যান দেখে
  তালিকায় হাতে পাতা যোগ।
- **লাইভ সার্চ** — সার্চ বক্সে লিখলেই উইকিসংকলনের নির্ঘণ্ট থেকে ফলাফল।
- লেখা আছে এমন পাতা কখনো জোর করে খালি করে না; সেভের আগে প্রতিটি পাতা
  আবার লাইভ যাচাই করে।
- ডিফল্ট dry-run; edit conflict/redirect/মুছে ফেলা পাতা নিরাপদে সামলায়।
- **Stateless API**: কোনো global analysis cache/login state নেই; Vercel-এর
  cold start-এও সেশন কুকি থেকে কাজ করে।
- OAuth access token শেষ হলে refresh token দিয়ে নিজে থেকেই নবায়ন করার চেষ্টা।

| ![লাইভ সার্চ](docs/search.jpg) | ![স্ক্যান ব্রাউজার](docs/scans.jpg) |
|---|---|
| লাইভ সার্চ | পুরো বইয়ের স্ক্যান ব্রাউজার |

## চালু করা

```bash
npm install
```

`.env.local` তৈরি করুন (বা `.env.example` কপি করুন):

```env
SESSION_SECRET=একটি-দীর্ঘ-র‍্যান্ডম-স্ট্রিং
OAUTH_CLIENT_ID=আপনার-client-id
OAUTH_CLIENT_SECRET=আপনার-client-secret
# নিবন্ধিত callback URL হুবহু একই হতে হবে (না দিলে request origin থেকে নেওয়া হবে)
OAUTH_REDIRECT_URI=http://localhost:3000/api/oauth/callback
```

`SESSION_SECRET` ছাড়া production-এ লগইন কাজ করবে না (dev-এ একটি fallback
আছে, কিন্তু সেটি নিরাপদ নয়)। OAuth কী না দিলে টুল ম্যানুয়াল মোডে চলবে এবং
লগইন ডায়ালগে কনফিগারেশনের নির্দেশ দেখাবে।

```bash
npm run dev
```

খুলুন <http://localhost:3000>। Next dev-এ `127.0.0.1` থেকেও খুলতে চাইলে
`next.config.ts`-এ `allowedDevOrigins: ["127.0.0.1"]` দেওয়া আছে।

Production:

```bash
npm run build
npm start
```

## Vercel-এ ডিপ্লয়

1. GitHub রিপো থেকে Vercel প্রজেক্ট তৈরি/কনফিগার করুন।
2. **Root Directory** হবে `./` (রিপোর রুট)।
3. Environment Variables-এ দিন:
   - **`SESSION_SECRET`** (৩২+ র‍্যান্ডম অক্ষর)
   - **`OAUTH_CLIENT_ID`**
   - **`OAUTH_CLIENT_SECRET`**
   - **`OAUTH_REDIRECT_URI`** = `https://<আপনার-ডোমেইন>/api/oauth/callback`
4. OAuth কনজিউমারে থাকা callback URL-এর সাথে উপরের URL হুবহু মিলিয়ে দিন।
5. Deploy।

> **গুরুত্বপূর্ণ:** Vercel/AWS-এর IP রেঞ্জ (`3.239.0.0/16`) উইকিমিডিয়ায়
> globally hard-blocked (open proxy/webhost)। তাই Vercel থেকে **সম্পাদনা
> হবে না** — লগইন/পড়া/বিশ্লেষণ কাজ করবে, বাল্ক সেভ নয়। সম্পাদনার জন্য
> [Toolforge-এ ডিপ্লয়](TOOLFORGE.md) করুন বা নিজের কম্পিউটারে চালান।

- বিশ্লেষণ route-এ `maxDuration = 60` দেওয়া; Vercel প্ল্যানের ফাংশন সময়সীমা
  অনুযায়ী খুব বড় বইয়ে analyze সময় নিতে পারে।
- OAuth টোকেন কুকিতে থাকে; তাই HTTPS বাধ্যতামূলক (Vercel-এ স্বয়ংক্রিয়)।

## Toolforge-এ ডিপ্লয়

Toolforge-এ IP ব্লক নেই এবং API রেট লিমিটেও ছাড় পাওয়া যায়। ধাপে ধাপে
নির্দেশনা: [`TOOLFORGE.md`](TOOLFORGE.md)।

## নিরাপত্তা

- **পাসওয়ার্ড কোথাও যায় না** — লগইন হয় উইকিমিডিয়ার OAuth পেজে।
- OAuth access/refresh token এনক্রিপ্টেড JWE কুকিতে রাখা হয়
  (`SESSION_SECRET` দিয়ে)। কুকি `httpOnly`, `Secure`, `SameSite=Lax`।
- OAuth state আলাদা স্বল্পমেয়াদি কুকিতে রাখা হয় এবং callback-এ যাচাই করা হয়
  (CSRF/state forgery ঠেকাতে)।
- লগআউটে কুকি মুছে ফেলা হয়; টোকেন চাইলে Special:OAuthManageMyGrants থেকে
  বাতিল করুন।
- সেভের আগে সার্ভার পাতা লাইভ পড়ে: লেখা থাকলে বাদ, redirect বাদ,
  `assert=user`, `baserevid`/`nocreate`/`createonly`।
- OAuth-এ সম্পাদনা আপনার অ্যাকাউন্টের নামে হয়; অ্যাপের নামে ট্যাগ হয়, তাই
  ভুল কিছু হলে অ্যাডমিন অ্যাপটি বাতিল করতে পারেন।

## উইকি API রেট লিমিট (HTTP 429)

২০২৬ সাল থেকে উইকিমিডিয়া API-তে প্রতি-মিনিট রেট লিমিট আছে; সীমা ক্লায়েন্টের
পরিচয়ের উপর নির্ভর করে:

| ক্লায়েন্ট | সীমা (requests/min) |
|---|---|
| শুধু IP, পরিচয়হীন User-Agent | ১০ |
| যোগাযোগের ঠিকানাসহ সঠিক User-Agent | ২০০ |
| লগইন করা ব্যবহারকারী | ২০০ (প্রতিষ্ঠিত সম্পাদকের ২০০০) |

তাই ডিফল্ট User-Agent-এ রেপো/যোগাযোগের URL রাখা হয়েছে। `.env`-এ
`WIKI_USER_AGENT` না দিলেও এটি ব্যবহৃত হয়। ৪২৯ এলে টুল `Retry-After` মেনে
আবার চেষ্টা করে; তারপরও ব্যর্থ হলে কিছুক্ষণ অপেক্ষা করে আবার বিশ্লেষণ করুন।

## সীমাবদ্ধতা

- বিশ্লেষণ সব বিদ্যমান `পাতা:` পৃষ্ঠার content পড়ে; খুব বড় বইয়ে সময় লাগতে
  পারে।
- Vercel serverless-এ function duration সীমা আছে; বড় বইয়ে timeout হতে পারে।
- OAuth refresh token না পেলে access token শেষ হলে আবার লগইন করতে হয়।
- পাবলিক মোডে স্বয়ংক্রিয় সেভ নেই — ইচ্ছাকৃতভাবে, নিরাপত্তার জন্য।
- পুনর্নির্দেশ/ডুপ্লিকেট পাতা মুছে ফেলে না; শুধু দেখায়।

## ফাইল

| ফাইল | কাজ |
|---|---|
| `app/page.tsx` | মূল পেজ (client UI) |
| `components/Home.tsx` | সম্পূর্ণ UI/state: সার্চ, গ্যালারি, ভিউয়ার, স্ক্যান ব্রাউজার, ম্যানুয়াল ও OAuth মোড |
| `lib/mediawiki.ts` | MediaWiki API, pagelist parser, blank detection, Bearer edit |
| `lib/oauth.ts` | Wikimedia OAuth 2.0 authorize/token/profile |
| `lib/session.ts` | এনক্রিপ্টেড per-user session ও OAuth state কুকি |
| `app/api/oauth/*/route.ts` | OAuth start/callback |
| `app/api/*/route.ts` | status, logout, search, analyze, page, save |
| `app/globals.css` | UI স্টাইল |
| `.env.example` | প্রয়োজনীয় env-এর নমুনা |

## লাইসেন্স

[LICENSE](LICENSE) দেখুন।
