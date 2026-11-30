# Toolforge-এ ডিপ্লয়

Vercel-এর IP উইকিমিডিয়ায় **হার্ড-ব্লকড** (open proxy/webhost), তাই Vercel
থেকে সম্পাদনা হয় না। Toolforge হলো উইকিমিডিয়ার নিজের ক্লাউড — এর IP ব্লকড
নয় এবং API রেট লিমিট থেকেও ছাড় পাওয়া যায়।

অ্যাপটি Toolforge **Build Service** (buildpacks) দিয়ে চলবে। রিপোতে
`Procfile`, `service.template` আর `start:toolforge` স্ক্রিপ্ট আগেই দেওয়া আছে।

---

## ১. আগে যা লাগবে

1. **উইকিমিডিয়া ডেভেলপার অ্যাকাউন্ট** — <https://wikitech.wikimedia.org>
   - অ্যাকাউন্টে 2FA চালু থাকতে হবে (Toolforge-এর নিয়ম)।
2. **Toolforge tool account** — <https://toolsadmin.wikimedia.org/tools/>
   - নতুন tool বানান, যেমন: `wikisource-blank-page`
   - URL হবে: `https://wikisource-blank-page.toolforge.org`
   - নামটি আগে থেকে কেউ নিয়ে থাকলে অন্য নাম দিন।

> রিপোটি পাবলিক GitHub রিপো হতে হবে — এটা ইতিমধ্যেই পাবলিক।

---

## ২. Toolforge-এর জন্য নতুন OAuth consumer

callback আলাদা, তাই **নতুন OAuth 2.0 client** বানাতে হবে:

1. <https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2>
2. Application type: **Authorization code**
3. Callback URL:

   ```text
   https://wikisource-blank-page.toolforge.org/api/oauth/callback
   ```

   (`wikisource-blank-page`-এর জায়গায় আপনার tool-এর নাম)
4. Grants: **editpage** + **createeditmovepage**
5. Applicable project: `bn.wikisource.org`
6. নতুন **Client ID** ও **Secret** কপি করুন।

---

## ৩. Build ও env vars (bastion-এ)

```bash
ssh <আপনার-ইউজারনেম>@login.toolforge.org
become wikisource-blank-page
```

### Build

```bash
toolforge build start https://github.com/joysriramsarkar/wikisource-blank-page-tool --ref main
```

বিল্ড ব্যর্থ হলে লগ দেখুন:

```bash
toolforge build logs
```

### Environment variables

```bash
toolforge envvars create SESSION_SECRET
toolforge envvars create OAUTH_CLIENT_ID
toolforge envvars create OAUTH_CLIENT_SECRET
toolforge envvars create OAUTH_REDIRECT_URI
```

প্রতিটির মান প্রম্পটে চাইবে (স্ক্রিনে দেখা যাবে না):

| Name | Value |
|---|---|
| `SESSION_SECRET` | ৩২+ র‍্যান্ডম অক্ষর |
| `OAUTH_CLIENT_ID` | Toolforge consumer-এর ID |
| `OAUTH_CLIENT_SECRET` | Toolforge consumer-এর secret |
| `OAUTH_REDIRECT_URI` | `https://wikisource-blank-page.toolforge.org/api/oauth/callback` |

> সিক্রেট কমান্ড লাইনে লিখবেন না — প্রম্পটেই দিন। `.env` ফাইল Toolforge-এ
> যায় না; শুধু envvars ব্যবহার হয়।

---

## ৪. চালু করা

```bash
toolforge webservice buildservice start --mount=none
```

`service.template` থাকায় সাধারণত এটাও কাজ করবে:

```bash
toolforge webservice start
```

লগ দেখতে:

```bash
toolforge webservice buildservice logs -f
```

খুলুন: <https://wikisource-blank-page.toolforge.org>

---

## ৫. কোড আপডেট করলে

```bash
toolforge build start https://github.com/joysriramsarkar/wikisource-blank-page-tool --ref main
toolforge webservice buildservice restart
```

---

## ৬. সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| Build fail: Node version | `package.json`-এ `engines.node: ">=20.9"` আছে; লগ দেখুন |
| Port bind fail | `Procfile`-এ `web: npm run start:toolforge` আছে; `$PORT` ব্যবহার করে |
| `invalid_client` / callback mismatch | OAuth consumer-এর callback আর `OAUTH_REDIRECT_URI` হুবহু এক করুন |
| লগইনে ফিরে আসছে না | tool URL-এ `https` আছে কিনা দেখুন |
| 403 blocked | Toolforge IP সাধারণত ব্লকড নয়; `toolforge webservice buildservice logs` দেখুন |

---

## কেন Vercel নয়?

Vercel/AWS-এর `3.239.0.0/16` রেঞ্জ ২০২৯ পর্যন্ত globally hard-blocked
(`anononly: false`, কারণ: open proxy/webhost)। তাই Vercel থেকে উইকি
সম্পাদনা হবে না। Vercel শুধু পড়া, বিশ্লেষণ ও ম্যানুয়াল মোডের জন্য ব্যবহার
করতে পারেন।
