import type {
  DecisionApplicability,
  DecisionKey,
  Item,
  Question,
  QuestionLanguage,
  Requirement,
  RequirementConflict,
  ScopeChangeNotice,
  ScopeRisk,
  SmartQuestion,
  SmartQuestionType,
  SourceMessage,
  Status,
  VagueSpan,
} from '../types';
import { phaseScopeOf } from './corrections';
import { sentenceAround } from './deferred';

const PRIORITY_ORDER: readonly DecisionKey[] = [
  'deadline',
  'features',
  'pages',
  'content_owner',
  'purpose',
  'hosting_domain',
  'budget',
  'done_criteria',
] as const;

const STYLE_WORDS = new Set([
  'modern',
  'simple',
  'clean',
  'nice',
  'user-friendly',
  'professional',
  'beautiful',
  'minimal',
]);

// Plain, short words a small-business owner understands on a phone screen.
const MISSING_QUESTIONS: Record<DecisionKey, string> = {
  deadline: 'By which date do you need the website ready?',
  features: 'What would you like visitors to do on your site? (For example: order, book, call you, or fill a form)',
  pages: 'Which pages would you like? (For example: Home, About, Menu, Contact)',
  content_owner: 'Who will give us the text, photos and logo for the site?',
  purpose: 'What is the website for, and who will visit it?',
  hosting_domain: 'Do you already have a web address (like yourshop.com) and hosting, or should we set them up for you?',
  budget: 'What budget do you have in mind? A rough range is perfectly fine.',
  done_criteria: 'What must work before you are happy to call the website finished?',
};

const MISSING_QUESTIONS_HINGLISH: Record<DecisionKey, string> = {
  deadline: 'Website kis date tak ready chahiye?',
  features: 'Site pe log kya kar paayenge? (Jaise order, booking, call, form)',
  pages: 'Kaunse pages chahiye? (Jaise Home, About, Menu, Contact)',
  content_owner: 'Site ke liye text, photos aur logo kaun dega?',
  purpose: 'Website kis kaam ke liye hai, aur kiske liye hai?',
  hosting_domain: 'Website ka address (jaise yourshop.com) aur hosting aapke paas hai, ya hum setup kar dein?',
  budget: 'Budget kitna socha hai? Andaaza bhi chalega.',
  done_criteria: 'Website finish maanne se pehle kya kya chalna chahiye?',
};

/** One plain line shown to the client under a question: why we ask it. */
const WHY_IT_MATTERS: Record<DecisionKey, string> = {
  purpose: 'Knowing the goal helps us build the right thing.',
  pages: 'The number of pages changes the work and the price.',
  features: 'Each feature adds work, so we need to know which ones you want.',
  content_owner: 'Waiting for text or photos is the most common reason a launch is late.',
  deadline: 'A clear date lets us plan the work and tell you if it fits.',
  budget: 'A rough budget helps us suggest what fits.',
  hosting_domain: 'Someone has to set these up and pay for them each year.',
  done_criteria: 'So we both agree when the work is finished.',
};

/** Tap-to-pick answers for the questions that have a few common answers. */
const MISSING_OPTIONS: Partial<Record<DecisionKey, { en: string[]; hinglish: string[] }>> = {
  hosting_domain: {
    en: ['I already have a domain and hosting', 'Please set up the domain and hosting for me', 'Not sure'],
    hinglish: ['Domain aur hosting mere paas hai', 'Domain aur hosting aap setup kar dijiye', 'Pata nahi'],
  },
  content_owner: {
    en: ['I will send the text and photos', 'Please arrange the text and photos', 'Some of each'],
    hinglish: ['Text aur photos main bhejunga', 'Text aur photos aap arrange kar dijiye', 'Thoda thoda dono'],
  },
};

function buildUnclearQuestion(
  decision: DecisionKey,
  quote: string,
  language: QuestionLanguage = 'en',
): string {
  const quoted = `“${quote}”`;
  if (language === 'hinglish') {
    switch (decision) {
      case 'deadline':
        return `Aapne ${quoted} likha. Kis date tak chahiye?`;
      case 'features':
        return `Aapne ${quoted} likha. Ye kaise chalega? (Jaise form, WhatsApp, ya online payment)`;
      case 'pages':
        return `Aapne ${quoted} likha. Site pe kaunse pages chahiye?`;
      case 'content_owner':
        return `Aapne ${quoted} likha. Text aur photos kaun bhejega, aur kab tak?`;
      case 'purpose':
        return `Aapne ${quoted} likha. Main goal kya hai, aur site kiske liye hai?`;
      case 'hosting_domain':
        return `Aapne ${quoted} likha. Website ka address aur hosting aapke paas hai, ya hum setup kar dein?`;
      case 'budget':
        return `Aapne ${quoted} likha. Roughly kitna budget hai?`;
      case 'done_criteria':
        return `Aapne ${quoted} likha. Finish maanne se pehle kya kya chalna chahiye?`;
    }
  }

  switch (decision) {
    case 'deadline':
      return `You said ${quoted}. Which date do you need it by?`;
    case 'features':
      return `You said ${quoted}. How should that work? (For example: a form, WhatsApp, or online payment)`;
    case 'pages':
      return `You said ${quoted}. Which pages should the site have?`;
    case 'content_owner':
      return `You said ${quoted}. Who will send the text and photos, and by when?`;
    case 'purpose':
      return `You said ${quoted}. What is the main goal, and who is it for?`;
    case 'hosting_domain':
      return `You said ${quoted}. Do you already have a web address and hosting, or should we set them up for you?`;
    case 'budget':
      return `You said ${quoted}. Roughly what budget do you have in mind?`;
    case 'done_criteria':
      return `You said ${quoted}. What must work before you call it finished?`;
  }
}

function findFlaggedStyleWord(items: Item[], vague?: VagueSpan[]): string | null {
  if (vague && vague.length > 0) {
    const styleHit = vague.find((v) => STYLE_WORDS.has(v.word.toLowerCase()));
    if (styleHit) {
      return styleHit.word;
    }
  }

  for (const item of items) {
    if (!item.quote) continue;
    const lower = item.quote.toLowerCase();
    for (const word of STYLE_WORDS) {
      if (lower.includes(word)) {
        return word;
      }
    }
  }

  return null;
}

export function buildQuestions(
  decisions: Record<DecisionKey, Status>,
  items: Item[],
  vague?: VagueSpan[],
): Question[] {
  const questions: Question[] = [];
  let priority = 1;

  for (const decision of PRIORITY_ORDER) {
    if (decision === 'hosting_domain') {
      const styleWord = findFlaggedStyleWord(items, vague);
      if (styleWord) {
        questions.push({
          id: 'q-style-reference',
          decision: 'purpose',
          text: `You said “${styleWord}”. Can you share 1 or 2 websites you like the look of?`,
          priority,
        });
        priority += 1;
      }
    }

    const status = decisions[decision];
    if (status === 'CONFIRMED') {
      continue;
    }

    if (status === 'UNCLEAR') {
      const unclearItems = items.filter(
        (item) => item.decision === decision && item.status === 'UNCLEAR' && item.quote,
      );
      const primaryQuote = unclearItems[0]?.quote;
      if (primaryQuote) {
        questions.push({
          id: `q-${decision}`,
          decision,
          text: buildUnclearQuestion(decision, primaryQuote, 'en'),
          priority,
        });
        priority += 1;
        continue;
      }
    }

    questions.push({
      id: `q-${decision}`,
      decision,
      text: MISSING_QUESTIONS[decision],
      priority,
    });
    priority += 1;
  }

  return questions.slice(0, 8);
}

const QUESTION_TYPE_MAP: Record<DecisionKey, SmartQuestionType> = {
  purpose: 'OPEN_CLARIFICATION',
  pages: 'OPEN_CLARIFICATION',
  features: 'MULTIPLE_CHOICE',
  content_owner: 'RESPONSIBILITY_ASSIGNMENT',
  deadline: 'CONSTRAINT_CONFIRMATION',
  budget: 'CONSTRAINT_CONFIRMATION',
  hosting_domain: 'BINARY_CLARIFICATION',
  done_criteria: 'ACCEPTANCE_CRITERIA',
};

function conflictQuestionHinglish(conflict: RequirementConflict): string {
  const a = conflict.previousRequirement.evidence[0]?.quote ?? conflict.previousRequirement.statement;
  const b = conflict.incomingRequirement.evidence[0]?.quote ?? conflict.incomingRequirement.statement;
  switch (conflict.type) {
    case 'SCOPE_REDUCTION':
      return `Pehle aapne “${a}” bola tha, ab aap keh rahe hain ki iski zarurat nahi hai. Kya hum ise project se hata dein?`;
    case 'INCLUSION_VS_EXCLUSION': {
      const wanted = conflict.previousRequirement.intent === 'EXCLUDE' ? b : a;
      return `Aapne “${wanted}” bola, aur yeh bhi likha ki iski zarurat nahi hai. Kya yeh is project mein chahiye?`;
    }
    case 'BUDGET_CONTRADICTION':
      return `Aapne do budget bataye: “${a}” aur “${b}”. Plan kis budget ke hisaab se banayein?`;
    case 'DATE_CONTRADICTION':
      return `Aapne do dates likhi hain: “${a}” aur “${b}”. Final deadline kaunsi hai?`;
    case 'NUMERIC_CONTRADICTION':
      return `Aapne “${a}” aur “${b}” likha hai. Total kitne pages ya sections chahiye?`;
    default:
      return `Humne dekha “${a}” aur “${b}” alag hain. Inme se kaunsa final rakhna hai?`;
  }
}

function conflictQuestion(conflict: RequirementConflict, decKey: DecisionKey): string {
  const a = conflict.previousRequirement.evidence[0]?.quote ?? conflict.previousRequirement.statement;
  const b = conflict.incomingRequirement.evidence[0]?.quote ?? conflict.incomingRequirement.statement;
  switch (conflict.type) {
    case 'SCOPE_REDUCTION':
      return `Earlier you said “${a}”, and now you don't need it. Should we take it out?`;
    case 'INCLUSION_VS_EXCLUSION': {
      const wanted = conflict.previousRequirement.intent === 'EXCLUDE' ? b : a;
      return `You said “${wanted}”, but also that you don't need it. Do you want it or not?`;
    }
    case 'BUDGET_CONTRADICTION':
      return `You gave two budgets: “${a}” and “${b}”. Which one should we plan for?`;
    case 'DATE_CONTRADICTION':
      return `You gave two dates: “${a}” and “${b}”. Which one is final?`;
    case 'NUMERIC_CONTRADICTION':
      return `You said “${a}” and “${b}”. How many pages do you need in total?`;
    default:
      return `You said two different things about ${decKey.replace('_', ' ')}: “${a}” and “${b}”. Which one is right?`;
  }
}


/** The sentence around a requirement's first quote, when the message text is known. */
function sentenceOf(req: Requirement, messages: SourceMessage[]): string | null {
  const span = req.evidence[0];
  if (!span) return null;
  const msg = messages.find((m) => m.id === span.messageId);
  if (!msg) return null;
  return sentenceAround(msg.text, span.start, span.end);
}

const WEEKDAY =
  /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar)\b/i;
const CALENDAR_DATE =
  /\b(?:\d{1,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b/i;
const CONDITION = /\b(?:depends?\s+on|depending\s+on|subject\s+to|as\s+long\s+as|agar|if|once|jab)\s+([^.,;!?]+)/i;

/** Deadline question that builds on what the client already said instead of asking again. */
function deadlineQuestion(quote: string, sentence: string | null, language: QuestionLanguage): string | null {
  const text = sentence ?? quote;
  const day = WEEKDAY.exec(quote)?.[1];
  const hasDate = CALENDAR_DATE.test(quote);
  const cond = CONDITION.exec(text)?.[1]?.trim();
  if (!day && !hasDate) return null;
  if (cond) {
    return language === 'hinglish'
      ? `Aapne “${quote}” likha, par ye “${cond}” pe depend karta hai. Date pakki hai? Agar late hua, to launch aage karein ya jo ready hai wo live karein?`
      : `You said “${quote}”, but it depends on “${cond}”. Is the date fixed? If that is late, should we launch later or go live with what is ready?`;
  }
  if (day) {
    return language === 'hinglish'
      ? `Aapne “${quote}” likha. Kaunsa ${day} (date bata dijiye)? Pakka hai ya aage ho sakta hai?`
      : `You said “${quote}”. Which ${day} (the date)? Is it fixed, or can it move?`;
  }
  return language === 'hinglish'
    ? `Aapne “${quote}” likha. Ye date pakki hai, ya aage ho sakti hai?`
    : `You said “${quote}”. Is that date fixed, or can it move?`;
}

const DESIGN_REFERENCE =
  /\b(?:i|we)\s+(?:really\s+)?(?:like|love)\s+(?:the\s+)?(?:look|design|style|feel|layout)\s+of\s+[^.!?,]+|\b(?:jaisi|jaisa|jaise)\s+(?:site|website|design|look)\b|\b(?:site|website|design|look)\s+(?:jaisi|jaisa|jaise)\b/i;

export function buildSmartQuestions(params: {
  decisions: Record<DecisionKey, Status>;
  requirements: Requirement[];
  vague: VagueSpan[];
  conflicts?: RequirementConflict[];
  risks?: ScopeRisk[];
  scopeChanges?: ScopeChangeNotice[];
  applicability?: Record<DecisionKey, DecisionApplicability>;
  language?: QuestionLanguage;
  /** The client's messages, so questions can build on the exact sentence a quote came from. */
  messages?: SourceMessage[];
}): SmartQuestion[] {
  const {
    decisions,
    requirements,
    vague,
    conflicts = [],
    risks = [],
    scopeChanges = [],
    applicability,
    language = 'en',
    messages = [],
  } = params;

  const result: SmartQuestion[] = [];
  const coveredDecisions = new Set<DecisionKey>();
  let priority = 1;

  // 1. Unresolved conflicts rank first
  for (const conflict of conflicts) {
    if (conflict.resolution && conflict.resolution.choice !== 'MARK_UNRESOLVED') continue;
    const decKey: DecisionKey =
      conflict.decisionKey !== 'other' ? conflict.decisionKey : 'features';
    coveredDecisions.add(decKey);
    const matchingRiskIds = risks
      .filter((r) => r.affectedDecisions.includes(decKey))
      .map((r) => r.id);

    result.push({
      id: `sq-${conflict.id}`,
      decision: decKey,
      text:
        language === 'hinglish'
          ? conflictQuestionHinglish(conflict)
          : conflictQuestion(conflict, decKey),
      priority,
      questionType: 'CONFLICT_RESOLUTION',
      priorityReason: 'Two of your answers say different things. We need to know which is right.',
      linkedRequirementIds: [conflict.previousRequirement.id, conflict.incomingRequirement.id],
      resolvesRiskIds: matchingRiskIds,
      language,
    });
    priority += 1;
  }

  // 2. Post-baseline scope changes rank next
  if (scopeChanges.length > 0) {
    result.push({
      id: 'sq-scope-change',
      decision: 'features',
      text:
        language === 'hinglish'
          ? `Aapne naya kaam add kiya: ${scopeChanges.map((s) => s.quote).join(', ')}. Ise abhi add karein (price aur date badlegi), ya baad mein (Phase 2)?`
          : `You added ${scopeChanges.map((s) => `“${s.quote}”`).join(' and ')}. Add it now (price and date will change), or keep it for later?`,
      priority,
      questionType: 'SCOPE_CHANGE_CONFIRMATION',
      priorityReason: 'New work can change the price and the finish date.',
      linkedRequirementIds: scopeChanges.map((s) => s.requirementId),
      resolvesRiskIds: risks.filter((r) => r.type === 'SCOPE_EXPANSION').map((r) => r.id),
      language,
    });
    priority += 1;
  }

  // 3. Parent decision checks: purpose -> ordering/payment model -> deadline -> pages -> content -> budget -> hosting -> done_criteria
  const smartOrder: DecisionKey[] = [
    'purpose',
    'features',
    'deadline',
    'pages',
    'content_owner',
    'budget',
    'hosting_domain',
    'done_criteria',
  ];

  for (const decision of smartOrder) {
    if (applicability && applicability[decision] === 'NOT_APPLICABLE') continue;
    if (coveredDecisions.has(decision)) continue;

    const status = decisions[decision];
    if (status === 'CONFIRMED') continue;

    const decReqs = requirements.filter(
      (r) => r.decisionKey === decision && r.status !== 'MISSING',
    );
    const unclearReqs = decReqs.filter((r) => r.status === 'UNCLEAR' && r.intent !== 'EXCLUDE');
    const matchingRiskIds = risks
      .filter((r) => r.affectedDecisions.includes(decision))
      .map((r) => r.id);

    // Checkout wanted now, payments later: the open question is how customers pay at launch.
    const checkoutNow = unclearReqs.find(
      (r) => r.normalizedKey === 'feature.online_payments' && r.intent === 'INCLUDE' && /checkout/i.test(r.evidence[0]?.quote ?? ''),
    );
    const paymentsLater = requirements.find(
      (r) => r.decisionKey === 'features' && r.deferred && r.normalizedKey === 'feature.online_payments',
    );
    if (decision === 'features' && checkoutNow && paymentsLater) {
      const later =
        sentenceOf(paymentsLater, messages)?.trim() ?? paymentsLater.evidence[0]?.quote ?? paymentsLater.statement;
      result.push({
        id: 'sq-features-checkout-without-payment',
        decision: 'features',
        text:
          language === 'hinglish'
            ? `Launch pe checkout chahiye, par aapne “${later}” bhi likha. Launch pe customers pay kaise karenge?`
            : `You need checkout at launch, but also said “${later}”. At launch, how should customers pay?`,
        priority,
        questionType: 'MULTIPLE_CHOICE',
        priorityReason: 'How people pay changes how much work it is, and the price.',
        linkedRequirementIds: [checkoutNow.id, paymentsLater.id],
        resolvesRiskIds: matchingRiskIds,
        options: ['Cash on delivery', 'Order request form only', 'Online payment at launch'],
        language,
      });
      priority += 1;
      continue;
    }

    // "Abhi WhatsApp pe orders lete hain" is today's setup: ask whether the new site keeps it.
    const current = unclearReqs.find((r) => r.currentSetup);
    if (decision === 'features' && current) {
      const cq = current.evidence[0]?.quote ?? current.statement;
      result.push({
        id: 'sq-features-current-setup',
        decision: 'features',
        text:
          language === 'hinglish'
            ? `Aapne “${cq}” likha. Nayi site pe yahi chalega, ya log site pe hi order karenge?`
            : `You said “${cq}”. On the new site, should this stay the same, or should people order on the site?`,
        priority,
        questionType: 'MULTIPLE_CHOICE',
        priorityReason: 'Keeping what you use today or replacing it makes a big difference to the work and price.',
        linkedRequirementIds: [current.id],
        resolvesRiskIds: matchingRiskIds,
        options: [
          /whatsapp/i.test(cq) ? 'Keep WhatsApp ordering' : 'Keep the current setup as it is',
          'Order form on the site',
          'Online payment on the site',
        ],
        language,
      });
      priority += 1;
      continue;
    }

    // "Our competitor has customer accounts": now, later, or not at all?
    const seen = unclearReqs.filter((r) => r.referenceOnly);
    if (decision === 'features' && seen.length > 0 && seen.length === unclearReqs.length) {
      const names = seen.map((r) => `“${r.evidence[0]?.quote ?? r.statement}”`).join(language === 'hinglish' ? ' aur ' : ' and ');
      result.push({
        id: 'sq-features-reference-only',
        decision: 'features',
        text:
          language === 'hinglish'
            ? `Aapne dusri site ke ${names} ka zikr kiya. Ye aapki site pe abhi chahiye, baad mein, ya nahi?`
            : `You mentioned ${names} on another site. Do you want this on your site now, later, or not at all?`,
        priority,
        questionType: 'MULTIPLE_CHOICE',
        priorityReason: 'So we only build what you really want on your site.',
        linkedRequirementIds: seen.map((r) => r.id),
        resolvesRiskIds: matchingRiskIds,
        options: (() => {
          const list = seen.map((r) => r.evidence[0]?.quote ?? r.statement).join(' and ');
          return [`Add ${list} now`, `${list.charAt(0).toUpperCase()}${list.slice(1)} later`, `No ${list}`];
        })(),
        language,
      });
      priority += 1;
      continue;
    }

    // Special parent-dependency question for unclear ordering/payments
    const unclearOrdering = unclearReqs.find(
      (r) => r.normalizedKey === 'feature.ordering' || r.normalizedKey === 'feature.online_payments',
    );
    if (decision === 'features' && unclearOrdering) {
      const qQuote = unclearOrdering.evidence[0]?.quote ?? unclearOrdering.statement;
      result.push({
        id: 'sq-features-ordering-model',
        decision: 'features',
        text:
          language === 'hinglish'
            ? `Aapne “${qQuote}” likha. Customers order kaise karenge?`
            : `You said “${qQuote}”. How should customers order?`,
        priority,
        questionType: 'MULTIPLE_CHOICE',
        priorityReason: 'How people order decides how much work it is, the price and the time.',
        linkedRequirementIds: [unclearOrdering.id],
        resolvesRiskIds: matchingRiskIds,
        options: ['WhatsApp ordering', 'Order request form', 'Full online payment checkout'],
        language,
      });
      priority += 1;
      continue;
    }

    if (status === 'UNCLEAR' && unclearReqs.length > 0) {
      const primary = unclearReqs.find((r) => !r.referenceOnly) ?? unclearReqs[0]!;
      const quote = primary.evidence[0]?.quote ?? primary.unverifiedQuote;
      if (quote) {
        const smarter =
          decision === 'deadline'
            ? deadlineQuestion(quote, sentenceOf(primary, messages), language)
            : null;
        result.push({
          id: `sq-${decision}`,
          decision,
          text: smarter ?? buildUnclearQuestion(decision, quote, language),
          priority,
          questionType: QUESTION_TYPE_MAP[decision],
          priorityReason: WHY_IT_MATTERS[decision],
          linkedRequirementIds: unclearReqs.map((r) => r.id),
          resolvesRiskIds: matchingRiskIds,
          ...(decision === 'hosting_domain' && decisions.features !== 'CONFIRMED'
            ? { dependsOnDecision: 'features' }
            : {}),
          language,
        });
        priority += 1;
        continue;
      }
    }

    // "₹30k max for phase 1": ask what phase 1 holds, not a generic feature question.
    const phaseBudget =
      decision === 'features'
        ? requirements.find((r) => {
            if (r.decisionKey !== 'budget' || r.status === 'MISSING') return false;
            const sentence = sentenceOf(r, messages);
            return sentence ? phaseScopeOf(sentence) !== null : false;
          })
        : undefined;
    const phaseQuote = phaseBudget ? sentenceOf(phaseBudget, messages)?.trim() : undefined;
    result.push({
      id: `sq-${decision}`,
      decision,
      text: phaseQuote
        ? language === 'hinglish'
          ? `Aapne “${phaseQuote}” likha. Phase 1 mein kya chahiye, aur kya baad mein aa sakta hai?`
          : `You said “${phaseQuote}”. What should phase 1 include, and what can wait?`
        : language === 'hinglish'
          ? MISSING_QUESTIONS_HINGLISH[decision]
          : MISSING_QUESTIONS[decision],
      priority,
      questionType: QUESTION_TYPE_MAP[decision],
      priorityReason: WHY_IT_MATTERS[decision],
      linkedRequirementIds: decReqs.map((r) => r.id),
      resolvesRiskIds: matchingRiskIds,
      ...(!phaseQuote && MISSING_OPTIONS[decision]
        ? { options: MISSING_OPTIONS[decision]![language === 'hinglish' ? 'hinglish' : 'en'] }
        : {}),
      language,
    });
    priority += 1;
  }

  // "I like the look of their site": ask for the link, so the design is not guessed.
  const reference = messages.map((m) => DESIGN_REFERENCE.exec(m.text)?.[0]).find(Boolean);
  if (reference && !/https?:\/\/|www\./i.test(reference) && result.length < 8) {
    result.push({
      id: 'sq-design-reference',
      decision: 'purpose',
      text:
        language === 'hinglish'
          ? `Aapne “${reference.trim()}” likha. Us site ka link share karenge, aur usme kya pasand hai?`
          : `You said “${reference.trim()}”. Can you share the link, and what you like about it?`,
      priority,
      questionType: 'OPEN_CLARIFICATION',
      priorityReason: 'A link shows us exactly the look you like.',
      linkedRequirementIds: [],
      resolvesRiskIds: [],
      language,
    });
    priority += 1;
  }

  // Style reference question if subjective style words were flagged
  const styleHit = vague.find((v) => STYLE_WORDS.has(v.word.toLowerCase()));
  if (styleHit && !reference && result.length < 8) {
    result.push({
      id: 'sq-style-reference',
      decision: 'purpose',
      text:
        language === 'hinglish'
          ? `Aapne “${styleHit.word}” likha. 1-2 websites share karenge jinka look aapko pasand hai?`
          : `You said “${styleHit.word}”. Can you share 1 or 2 websites you like the look of?`,
      priority,
      questionType: 'OPEN_CLARIFICATION',
      priorityReason: 'Words like “modern” mean different things to different people. Examples help.',
      linkedRequirementIds: [],
      resolvesRiskIds: [],
      language,
    });
  }

  return result.slice(0, 8);
}

export function questionsToClientMessage(
  questions: SmartQuestion[],
  options: { mode?: 'concise' | 'detailed'; language?: QuestionLanguage } = {},
): string {
  const { mode = 'concise', language = 'en' } = options;
  if (questions.length === 0) {
    return language === 'hinglish'
      ? 'Saari zaroori details clear hain! Ab plan final kar sakte hain.'
      : 'Everything we need is clear. No questions right now.';
  }

  const intro =
    language === 'hinglish'
      ? `Details ke liye shukriya! Sahi plan banane ke liye bas ${questions.length} chhote sawaal:`
      : `Thanks for the details! Just ${questions.length} quick questions so we get it right:`;

  const body = questions
    .map((q, idx) => {
      if (mode === 'detailed') {
        const extra = q.options ? ` (Options: ${q.options.join(' / ')})` : '';
        return `${idx + 1}. ${q.text}${extra}\n   Why this matters: ${q.priorityReason}`;
      }
      return `${idx + 1}. ${q.text}`;
    })
    .join('\n');

  return `${intro}\n\n${body}`;
}
