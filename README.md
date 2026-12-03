# GlobalVibe

GlobalVibe 是面向出海品牌和跨境营销团队的本地化工作台。它把商品简报、目标市场和分发渠道串接到卖点重构、渠道物料、文化诊断和反馈优化。

**当前进度：前端工作台与端到端模拟流程，支持本机中英翻译。**

## 本地运行

需要 Node.js 20.9 或更高版本，以及 npm。在本目录执行：

```sh
npm ci
npm run dev
```

浏览器打开 `http://localhost:3000`。点击 **Load Demo**、**Start Localization**、**Run Virtual Test** 和 **Refine with Feedback** 体验完整流程。中栏可切换版本和五种渠道，Instagram 和 Website 支持视觉预览。

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

## 技术栈与目录

- Next.js App Router、React、TypeScript、Tailwind CSS 4、shadcn/ui 风格的项目本地 Button 和 Lucide。
- `src/app/` 提供入口、元数据和全局视觉样式。
- `src/components/` 提供 Studio 编排、连续滚动编辑器、平台预览和基础控件。
- `src/domain/types.ts` 定义数据模型，`mock-data.ts` 提供演示资料，`services.ts` 提供服务契约与应用入口，`mock-services.ts` 提供模拟实现。
- `public/demo-power-bank.webp` 是演示商品示意图，只有加载演示时使用。

## 本机中英翻译

在商品描述中粘贴自己的中文文案，按句号、分号或换行分隔卖点，然后点击 **Start Localization**。展开「卖点调整」中的 **Literal Translation** 显示每条卖点的英文机器译文。英文输入沿用原文。首次翻译会下载公开的 OPUS 中英模型到 `.model-cache/`，缓存完成后可离线推理。页面打开和预设演示可以直接使用，全程无需 API Key。文案只发往本机 Next.js 服务，推理在本机执行。

## 可选的 GetRun 营销文案

在根目录 `.env.local` 中填写 `GETRUN_API_KEY` 和 `GETRUN_MODEL`，后者使用密钥有权限访问且支持 Chat Completions 的模型 ID。已有配置会保留。`GETRUN_BASE_URL` 默认指向 `https://api.get-apikey.com/v1`。保存后重启应用。

启用后，卖点原文、英文译文、市场、受众和渠道发送给 GetRun，以生成本地化改写和五个平台的营销文案。V2 同时发送模拟反馈和上一版卖点。直译始终在本机完成，图片留在浏览器。Key 留空时，文案使用示例数据；GetRun 出错时，页面保留本机译文并显示提示。

## 当前边界

预设演示的原文与直译为预写内容。商品分析、诊断和消费者反馈使用模拟服务。图片上传和预览、表单操作、资产预览与复制都在浏览器内执行，视觉预览使用原图。页面刷新会清空工作状态；可导出 Markdown 方案，Instagram 与 Website 可导出 PNG 海报。语言切换覆盖界面控件与状态文案，生成的营销内容仍是英文示例。详见 [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md)。

## Welcome and visual design

The bilingual welcome screen introduces “Go global. Feel local.” with a static tilted wireframe globe. Upload a product image, open the existing power-bank example campaign, or enter a written brief. Click the workspace wordmark to return to the welcome screen; in-memory campaign state is retained. The workspace uses a neutral system-font visual theme; campaign poster theme choices remain available.

Verification: ESLint, TypeScript and production build with `next build --webpack` pass. The default Turbopack build could not complete in the local restricted environment because its CSS worker could not bind a port. Desktop and narrow-screen welcome layouts, both UI languages, and example-campaign entry were inspected in the browser. Live external AI services were not exercised.

## Focused campaign editor

The workspace is a single scrolling document. Product brief, selling-point comparison, cultural diagnostics and Zhihu references open on demand; audience testing remains below the editor. All five channels and the copy assistant remain available. TikTok, Instagram and Website show representative platform layouts, not published screenshots or generated video.

Direct text edits update the active version in memory, so previews, clipboard copy, exports, audience tests and the copy assistant share the same draft. Instagram artwork fields can be edited independently of its caption. Website headline, benefits and CTA stay synchronized with the PNG poster data. Both text and artwork changes invalidate prior audience/copilot snapshots. Refresh still clears the session; export to retain changes.

Verification commands: `npm run lint`, `npm run typecheck`, `npm run build -- --webpack`. On Node 24+, run the draft synchronization checks with `node --test tests/campaign-editing.test.mts`. Browser checks cover live edits, channel switching, export contents, simulated audience tests, risk review, both interface languages and a 390px viewport. Live external AI calls require the deployment’s configured credentials.

## Guided copy review and creator collaborations

Use **Refine with AI** or the action below an individual channel field. Select text before opening the field action to focus the instruction. Suggested directions are contextual shortcuts (not model-generated search results). The copy assistant shows before/after text and reasons, previews selected changes in a platform layout, and supports applying selected fields, discarding, revising the instruction and undoing. Live proposals use the configured GetRun model; simulation mode is explicitly labeled.

The **Creator collaborations** workspace is attached to the current product, market and audience. Set the merchant/brand, campaign objective, deliverables and optional currency-denominated budget. Add real Instagram/TikTok/YouTube profile URLs or paste CSV with `name,profile_url,business_email,category,market,content_evidence,evidence_url` columns (`name` and `profile_url` required). Duplicate profiles do not overwrite existing collaboration notes, stages or drafts. Search results and merchant-entered audience/contact information are not presented as verified metrics. The sample workflow is fictional and cannot open an email handoff.

Optional live profile discovery uses Brave Web Search: configure `BRAVE_SEARCH_API_KEY` in server environment variables, then redeploy. The key is never returned to the client. Without it, external research links and manual/CSV import remain available. Search accepts only supported creator-profile URLs and returns source excerpts with retrieval dates; it does not discover private email addresses or verify follower counts, audience geography, rates or engagement.

Outreach drafting uses the existing GetRun connection in live mode. Review and edit the subject/body, then copy them or open a `mailto:` draft in your own email app. This release never sends email or DMs, synchronizes an inbox, negotiates contracts, pays creators, or schedules automatic follow-ups. Contact/reply/agreement/delivery stages and follow-up dates are manually recorded. The tracker, collaboration brief and drafts are saved in this browser only and can be exported as JSON. There is no authentication, shared team database, or secure multi-merchant partner tenancy in this release.

Checks: `node --test tests/creators.test.mts tests/campaign-editing.test.mts tests/same-origin.test.mts` (Node 24+), ESLint, TypeScript and `next build --webpack`. Browser verification includes proposal preview/apply/undo, CSV import, shortlist, outreach template/email handoff, browser persistence, bilingual controls and 390px responsive layout.
