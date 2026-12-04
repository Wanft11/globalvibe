import type { DemoCaseId } from './types';
import { outreachTemplate, type CollaborationBrief, type CreatorRecord } from './creators';

const plans: Record<DemoCaseId, { brief: CollaborationBrief; category: string; concepts: string[]; names: string[] }> = {
  powerbank: {
    brief: { merchant: 'CarryLab (demo brand)', objective: 'Introduce 99.9Wh / 140W portable power to US business travelers; drive qualified visits to the port specifications page.', deliverables: 'One 20–30s vertical charging demonstration, three story frames and one technical review. Show the Wh label and weight; verify port power sharing before filming. Paid partnership disclosure required. Usage rights and approval schedule to be agreed.', budget: 'USD 1,800 total illustrative budget; fees and rights subject to negotiation' },
    category: 'Travel tech laptop power bank everyday carry',
    concepts: ['Airport work setup: show the 99.9Wh label and laptop charging; remind viewers to check their carrier’s current rules.', 'Everyday carry packing: compare the 480g device with a familiar object and show desk-to-bag use.', 'USB-C bench review: request measured single-port and shared-output results; do not invent charging times.'],
    names: ['Alex · Gate to Desk', 'Jordan · Daily Carry', 'Sam · USB-C Bench'],
  },
  beauty: {
    brief: { merchant: 'Evening Ritual (demo brand)', objective: 'Build trust in an at-home RF and red-light facial wand through realistic US skincare routines; drive visits to usage and safety guidance.', deliverables: 'One 30s routine reel, three story frames and one longer first-impressions review. Show usage per instructions, skin preparation and cleaning. No treatment, lifting or guaranteed-results claims; disclose sponsorship and obtain approval before publication.', budget: 'USD 2,400 total illustrative budget; fees and rights subject to negotiation' },
    category: 'Skincare facial wand beauty routine RF red light',
    concepts: ['Evening skincare routine: demonstrate handling and preparation without filters or before-and-after efficacy claims.', 'Ingredient-conscious routine: explain where device instructions and contraindications can be found; do not offer medical advice.', 'First-use walkthrough: show controls, cleaning and realistic expectations; request manufacturer safety documentation.'],
    names: ['Maya · Evening Shelf', 'Taylor · Skin Routine Notes', 'Riley · Beauty in Practice'],
  },
  coffee: {
    brief: { merchant: 'Trail Cup (demo brand)', objective: 'Introduce portable espresso to US outdoor coffee enthusiasts; drive qualified visits to brewing specifications and compatibility information.', deliverables: 'One 30s campsite brew video, three story frames and one practical brewing review. Show water preparation, extraction and cleanup. Verify heating and capsule compatibility before filming; disclose sponsorship and agree usage rights separately.', budget: 'USD 2,000 total illustrative budget; fees and rights subject to negotiation' },
    category: 'Outdoor coffee portable espresso camping brewing',
    concepts: ['Campsite coffee ritual: show the complete water-to-cup process and disclose any separate water-heating step.', 'Small-pack weekend setup: show packed size, preparation and cleanup; confirm capsule and grounds compatibility.', 'Practical espresso review: separate pump-pressure specifications from taste claims; request verified brew yield and battery data.'],
    names: ['Casey · Trailside Coffee', 'Morgan · Weekend Pack', 'Jamie · Brew Field Notes'],
  },
};

/** Fictional campaign fixtures: no real profiles, contacts or claimed search evidence. */
export function demoCollaboration(id: DemoCaseId, product: string, market: string) {
  const plan = plans[id];
  const records: CreatorRecord[] = plan.names.map((name, index) => {
    const record: CreatorRecord = {
      id: `demo-${id}-${index}`, name, platform: (['Instagram', 'TikTok', 'YouTube'] as const)[index],
      profileUrl: '', email: '', category: plan.category, market,
      evidence: `Fictional content concept — ${plan.concepts[index]}`, evidenceUrl: '', source: 'sample',
      addedAt: '2026-12-04T00:00:00.000Z', stage: (['Discovered', 'Drafted', 'Replied'] as const)[index],
      notes: ['Demo candidate: review content fit and request audience geography and engagement data before shortlisting.', 'Demo shortlist: draft ready for review. Confirm rates, timeline, disclosure and usage rights before contacting.', 'Simulated reply: interested; requests a sample and full specifications. Next action: agree scope, rate, review deadline and licensing. No actual contact has occurred.'][index],
      nextFollowUp: index === 2 ? new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10) : '', subject: '', body: '', draftSource: 'template',
    };
    const draft = outreachTemplate(record, plan.brief, product, market);
    return { ...record, ...draft, body: `${draft.body}\n\nProposed creative direction: ${plan.concepts[index]}\n\nPlease share your media kit, audience geography, engagement data, availability and rate card. Any paid usage, exclusivity or additional revisions will be agreed separately.` };
  });
  return { brief: { ...plan.brief }, records };
}
