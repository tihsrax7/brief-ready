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
  Status,
  VagueSpan,
} from '../types';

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

const MISSING_QUESTIONS: Record<DecisionKey, string> = {
  deadline: 'What target date do you need the project to be live by?',
  features: 'Which specific features or actions should the site include?',
  pages: 'Which pages or sections do you need (for example: Home, About, Contact)?',
  content_owner: 'Who will provide the text copy, photos, and logo?',
  purpose: 'What is the main goal of the project and who is it for?',
  hosting_domain:
    'Do you already have a domain name and hosting provider, or should we set those up?',
  budget: 'Do you have a target budget or range in mind for this project?',
  done_criteria: 'How will we know the project is ready to sign off and launch?',
};

const MISSING_QUESTIONS_HINGLISH: Record<DecisionKey, string> = {
  deadline: 'Aapko project kis exact date tak live chahiye?',
  features: 'Site mein kaun-kaun se specific features chahiye?',
  pages: 'Kaunse pages chahiye (jaise Home, About, Contact)?',
  content_owner: 'Text content, photos aur logo kaun provide karega?',
  purpose: 'Project ka main goal aur target audience kya hai?',
  hosting_domain: 'Kya aapke paas domain aur hosting pehle se hai ya hume setup karna hoga?',
  budget: 'Is project ke liye aapka target budget aur currency kya hai?',
  done_criteria: 'Launch aur final sign-off ke liye kaunse checks zaroori honge?',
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
        return `Aapne ${quoted} likha hai. Exact kis calendar date tak live chahiye?`;
      case 'features':
        return `Aapne ${quoted} likha hai. Kya aap bata sakte hain ye kaise kaam karna chahiye (WhatsApp, inquiry form, ya online payment)?`;
      case 'pages':
        return `Aapne ${quoted} likha hai. Kaunse exact pages include karne hain?`;
      case 'content_owner':
        return `Aapne ${quoted} likha hai. Photos aur written text kab aur kaun bhejega?`;
      case 'purpose':
        return `Aapne ${quoted} likha hai. Main goal aur audience thoda clear kar sakte hain?`;
      case 'hosting_domain':
        return `Aapne ${quoted} likha hai. Domain aur hosting aapke account mein rahegi ya hume arrange karni hai?`;
      case 'budget':
        return `Aapne ${quoted} likha hai. Aapka comfortable budget range aur currency kya hai?`;
      case 'done_criteria':
        return `Aapne ${quoted} likha hai. Kaunse final checks ke baad project complete maana jayega?`;
    }
  }

  switch (decision) {
    case 'deadline':
      return `You mentioned ${quoted}. What exact date do you need the site live by?`;
    case 'features':
      return `You mentioned ${quoted}. Could you share how that should work (for example, form, checkout, or specific details)?`;
    case 'pages':
      return `You mentioned ${quoted}. Which exact pages or sections should be included?`;
    case 'content_owner':
      return `You mentioned ${quoted}. When will those assets be ready, and who will provide the written copy?`;
    case 'purpose':
      return `You mentioned ${quoted}. Could you share a bit more about the main goal and target audience?`;
    case 'hosting_domain':
      return `You mentioned ${quoted}. Do you already own the domain and hosting account, or do you need help setting them up?`;
    case 'budget':
      return `You mentioned ${quoted}. Do you have an approximate budget range you are comfortable with?`;
    case 'done_criteria':
      return `You mentioned ${quoted}. What specific checks or approvals will mark the project complete?`;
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
          text: `You mentioned “${styleWord}”. Can you share 1 or 2 example websites whose look and feel you like?`,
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
      return `Aapne do budget bataye: “${a}” aur “${b}”. Quote kis budget ke hisaab se banayein?`;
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
      return `Earlier you mentioned “${a}”, and now you said you don't need it. Should we take it out of the project?`;
    case 'INCLUSION_VS_EXCLUSION': {
      const wanted = conflict.previousRequirement.intent === 'EXCLUDE' ? b : a;
      return `You mentioned “${wanted}” but also said you don't need it. Should it be part of this project?`;
    }
    case 'BUDGET_CONTRADICTION':
      return `You mentioned two budgets: “${a}” and “${b}”. Which one should we plan the quote around?`;
    case 'DATE_CONTRADICTION':
      return `You mentioned two dates: “${a}” and “${b}”. Which one is the final deadline?`;
    case 'NUMERIC_CONTRADICTION':
      return `You mentioned “${a}” and “${b}”. How many pages or sections do you need in total?`;
    default:
      return `We saw two different notes on ${decKey.replace('_', ' ')}: “${a}” and “${b}”. Which one should we follow?`;
  }
}

export function buildSmartQuestions(params: {
  decisions: Record<DecisionKey, Status>;
  requirements: Requirement[];
  vague: VagueSpan[];
  conflicts?: RequirementConflict[];
  risks?: ScopeRisk[];
  scopeChanges?: ScopeChangeNotice[];
  applicability?: Record<DecisionKey, DecisionApplicability>;
  language?: QuestionLanguage;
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
      priorityReason: 'Resolves a direct contradiction before work starts.',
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
          ? `Baseline set hone ke baad yeh naye items aaye hain (${scopeChanges.map((s) => s.quote).join(', ')}). Kya hum budget aur timeline update karein ya inhe Phase 2 mein rakhein?`
          : `After our initial scope baseline, you asked to add ${scopeChanges.map((s) => `“${s.quote}”`).join(' and ')}. Should we include these with an updated timeline and budget, or keep them for Phase 2?`,
      priority,
      questionType: 'SCOPE_CHANGE_CONFIRMATION',
      priorityReason: 'Clarifies post-baseline scope expansion and downstream impact on budget/deadline.',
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
            ? `Aapne “${qQuote}” likha hai. Kya customers website pe direct online pay karenge, order inquiry form bhejenge, ya WhatsApp pe order karenge?`
            : `You mentioned “${qQuote}”. Should customers pay directly on the website, submit an order request form, or place orders via WhatsApp?`,
        priority,
        questionType: 'MULTIPLE_CHOICE',
        priorityReason:
          'Parent architectural decision: determines backend, payment gateway, budget, and timeline.',
        linkedRequirementIds: [unclearOrdering.id],
        resolvesRiskIds: matchingRiskIds,
        options: ['WhatsApp ordering', 'Order request form', 'Full online payment checkout'],
        language,
      });
      priority += 1;
      continue;
    }

    if (status === 'UNCLEAR' && unclearReqs.length > 0) {
      const primary = unclearReqs[0]!;
      const quote = primary.evidence[0]?.quote ?? primary.unverifiedQuote;
      if (quote) {
        result.push({
          id: `sq-${decision}`,
          decision,
          text: buildUnclearQuestion(decision, quote, language),
          priority,
          questionType: QUESTION_TYPE_MAP[decision],
          priorityReason:
            matchingRiskIds.length > 0
              ? `Resolves ${matchingRiskIds.length} open scope risk(s) tied to ${decision.replace('_', ' ')}.`
              : `Clarifies ambiguous wording around ${decision.replace('_', ' ')}.`,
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

    result.push({
      id: `sq-${decision}`,
      decision,
      text:
        language === 'hinglish'
          ? MISSING_QUESTIONS_HINGLISH[decision]
          : MISSING_QUESTIONS[decision],
      priority,
      questionType: QUESTION_TYPE_MAP[decision],
      priorityReason: `Collects missing ${decision.replace('_', ' ')} decision.`,
      linkedRequirementIds: decReqs.map((r) => r.id),
      resolvesRiskIds: matchingRiskIds,
      language,
    });
    priority += 1;
  }

  // Style reference question if subjective style words were flagged
  const styleHit = vague.find((v) => STYLE_WORDS.has(v.word.toLowerCase()));
  if (styleHit && result.length < 8) {
    result.push({
      id: 'sq-style-reference',
      decision: 'purpose',
      text:
        language === 'hinglish'
          ? `Aapne “${styleHit.word}” likha hai. Kya aap 1-2 reference websites share kar sakte hain jinka look aapko pasand ho?`
          : `You mentioned “${styleHit.word}”. Can you share 1 or 2 example websites whose look and feel you like?`,
      priority,
      questionType: 'OPEN_CLARIFICATION',
      priorityReason: 'Translates subjective visual preference into concrete reference examples.',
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
      ? 'Saari zaroori details clear hain! Main ab brief final kar sakta hoon.'
      : 'Everything needed for this scope is clear — no open questions right now.';
  }

  const intro =
    language === 'hinglish'
      ? `Project details share karne ke liye shukriya! Scope aur timeline final karne se pehle kya aap yeh ${questions.length} points clear kar sakte hain?`
      : `Thanks for sharing the project details! Before I finalize the scope and timeline, could you clarify these ${questions.length} points?`;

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
