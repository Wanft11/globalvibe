import type { DemoCaseId } from './types';
import { canonicalCreatorProfile, outreachTemplate, type CollaborationBrief, type CreatorRecord } from './creators';

const plans: Record<DemoCaseId, { brief: CollaborationBrief; category: string; concepts: string[]; names: string[] }> = {
  mammotion: {
    brief: { merchant: 'Mammotion (demo)', objective: 'Demonstrate mower suitability for European gardens.', deliverables: 'Film a garden walkthrough and verify the model specifications before recording.', budget: '' },
    category: 'Robotic lawn mowers',
    concepts: [],
    names: [],
  },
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

interface ResearchedCreator {
  name: string;
  profileUrl: string;
  evidenceUrl: string;
  evidence: string;
  proposal: string;
}

// Public creator-owned sources reviewed 4 December 2026. Research, not live API results.
const candidates: Record<DemoCaseId, ResearchedCreator[]> = {
  mammotion: [],
  powerbank: [
    { name: 'AllThingsOnePlace', profileUrl: 'https://www.youtube.com/@AllThingsOnePlace', evidenceUrl: 'https://www.youtube.com/watch?v=55ce84SE150', evidence: 'Published a USB power-bank buying guide covering energy, device compatibility and product comparisons. Potential fit: technical evaluation of a high-output laptop power bank; audience geography and willingness to collaborate are unconfirmed.', proposal: 'An independent technical walkthrough of usable energy, sustained output and port sharing, supported by a sample and complete test specifications. Confirm editorial and sponsorship policy first.' },
    { name: 'MobileReviewsEh', profileUrl: 'https://www.youtube.com/@MobileReviewsEh', evidenceUrl: 'https://www.mobilereviews-eh.ca/iniu-140w-power-bank-review-big-power-but-is-it-worth-it/', evidence: 'Published an INIU 140W power-bank review with discharge, recharge and thermal testing. Potential fit: practical high-wattage charging comparisons; existing competitor coverage is relevant experience, not an endorsement of this demo product.', proposal: 'A laptop-charging demonstration and measured power-bank comparison, covering weight, usable capacity and shared-port output. Ask whether independent testing or a separately disclosed sponsored format is appropriate.' },
  ],
  beauty: [
    { name: 'Cassandra Bankson', profileUrl: 'https://www.youtube.com/@CassandraBankson', evidenceUrl: 'https://www.cassandrabankson.com/blogs/latest/how-to-use-the-amiro-r3-skin-tightening-device-to-depuff-your-under-eyes-and-face', evidence: 'Her own website covers use of the AMIRO R3, including RF, LED and routine integration. Potential fit: an educational device walkthrough. Claims about another device do not establish efficacy or safety of this facial wand.', proposal: 'A first-use skincare-routine walkthrough based on the manufacturer instructions, with transparent limitations and sponsorship disclosure. Supply device-specific safety documentation; avoid borrowing competitor results.' },
    { name: 'Trina Albus · Beauty Beyond 40', profileUrl: 'https://www.instagram.com/trinaalbus/', evidenceUrl: 'https://www.beautybeyond.com/shop', evidence: 'Her own device guide includes RF devices, LED products and disclosed affiliate links. Potential fit: device-focused routine education. Her mature-skincare positioning differs from the demo’s Gen Z audience; test this segment separately before committing budget.', proposal: 'A practical device routine for a separate mature-skincare audience test, including preparation, controls and cleaning. Confirm audience demographics, category conflicts and claim-review requirements first.' },
  ],
  coffee: [
    { name: 'Asser Christensen · The Coffee Chronicler', profileUrl: 'https://www.youtube.com/@coffeechronicler', evidenceUrl: 'https://coffeechronicler.com/gear/espresso-machines/best-portable/', evidence: 'His portable espresso guide compares travel brewers including Outin Nano, Picopresso and Leverpresso, and discloses affiliate links. Potential fit: detailed brew-workflow evaluation; US audience share and commercial terms are unconfirmed.', proposal: 'An independent portable-brewing walkthrough: water preparation, shot yield, cleanup and packability. Provide verified heating and compatibility specifications and confirm editorial policy before proposing paid placement.' },
    { name: 'Alessandro Ippati', profileUrl: 'https://www.youtube.com/@AlessandroIppati', evidenceUrl: 'https://www.alessandroippati.com/videos/tech-and-gadgets/im-italian-and-this-portable-espresso-maker-shocked-me-outin-nano-revi.html', evidence: 'Published an OUTIN Nano travel review describing outdoor use and disclosing a free review unit without agreed editorial conclusions. Potential fit: a travel-use demonstration; prior gifting does not confirm availability or interest in this campaign.', proposal: 'A travel coffee demonstration showing the complete water-to-cup process, packing and cleanup, with any gifted sample or payment clearly disclosed. Confirm audience geography and current brand commitments.' },
  ],
};

/** Real researched prospects, never simulated contacts, replies or agreements. */
export function demoCollaboration(id: DemoCaseId, product: string, market: string) {
  const plan = plans[id];
  const records: CreatorRecord[] = candidates[id].map(candidate => {
    const profile = canonicalCreatorProfile(candidate.profileUrl)!;
    const record: CreatorRecord = {
      id: profile.url, name: candidate.name, platform: profile.platform,
      profileUrl: profile.url, email: '', category: plan.category, market: '',
      evidence: candidate.evidence, evidenceUrl: candidate.evidenceUrl, source: 'search', discoveryMethod: 'curated',
      addedAt: '2026-12-04T00:00:00.000Z', stage: 'Discovered',
      notes: `Researched prospect; not contacted. Proposed direction: ${candidate.proposal} Confirm current business contact, audience geography, engagement, fees, availability, usage rights and category exclusivity. Budget is an illustrative campaign envelope, not this creator’s quote.`,
      nextFollowUp: '', subject: '', body: '', draftSource: 'template',
    };
    const draft = outreachTemplate(record, plan.brief, product, market);
    return { ...record, ...draft, body: `${draft.body}\n\nWe found your relevant published work here: ${candidate.evidenceUrl}\n\nProposed direction for discussion: ${candidate.proposal}\n\nPlease share your media kit, audience geography, availability and commercial or editorial policy. This is an unsent draft proposal.` };
  });
  return { brief: { ...plan.brief }, records };
}
