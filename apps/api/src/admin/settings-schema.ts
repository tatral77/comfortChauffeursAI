/**
 * Business settings an administrator may change, with the same defaults the services use when a value is missing.
 * Money is stored in pence (field names end in "Pence"); the screen shows pounds.
 */
export type SettingField = {
  name: string;
  label: string;
  hint?: string;
  type: 'number' | 'boolean' | 'choice';
  min?: number;
  max?: number;
  unit?: string;
  money?: boolean;
  nullable?: boolean;
  choices?: Array<{ value: string; label: string }>;
  default: number | boolean | string | null;
};

export type SettingGroup = { key: string; title: string; description: string; fields: SettingField[] };

export const SETTING_GROUPS: SettingGroup[] = [
  {
    key: 'dispatch',
    title: 'Dispatch',
    description: 'How quickly chauffeurs must respond and how much room to leave between journeys.',
    fields: [
      { name: 'acknowledgementMinutes', label: 'Chauffeur must accept within', unit: 'minutes', type: 'number', min: 1, max: 1440, default: 30, hint: 'After this the job returns to dispatch.' },
      { name: 'bufferBeforeMinutes', label: 'Buffer before each journey', unit: 'minutes', type: 'number', min: 0, max: 600, default: 45 },
      { name: 'bufferAfterMinutes', label: 'Buffer after each journey', unit: 'minutes', type: 'number', min: 0, max: 600, default: 45 },
      { name: 'awardedCardMinutes', label: 'Show "assigned" on a supplier\'s card for', unit: 'minutes', type: 'number', min: 0, max: 120, default: 5 }
    ]
  },
  {
    key: 'waiting',
    title: 'Waiting time defaults',
    description: 'Used for every journey unless staff set a rule on that booking. Rates of £0 mean waiting is not charged.',
    fields: [
      { name: 'freeAllowanceMinutes', label: 'Free waiting', unit: 'minutes', type: 'number', min: 0, max: 600, default: 0 },
      { name: 'allowanceScope', label: 'Free waiting applies', type: 'choice', default: 'per_job', choices: [{ value: 'per_job', label: 'once per job' }, { value: 'per_session', label: 'each wait' }] },
      { name: 'customerRatePenceHour', label: 'Customer rate', unit: '£ per hour', type: 'number', min: 0, max: 100000, money: true, default: 0 },
      { name: 'supplierRatePenceHour', label: 'Chauffeur / supplier rate', unit: '£ per hour', type: 'number', min: 0, max: 100000, money: true, default: 0 },
      { name: 'billingIncrementMinutes', label: 'Charge in steps of', unit: 'minutes', type: 'number', min: 1, max: 120, default: 15 },
      { name: 'rounding', label: 'Rounding', type: 'choice', default: 'up', choices: [{ value: 'up', label: 'up' }, { value: 'nearest', label: 'nearest' }, { value: 'down', label: 'down' }] },
      { name: 'maxCustomerChargePence', label: 'Maximum charge to a customer', unit: '£ (blank = none)', type: 'number', min: 0, max: 10000000, money: true, nullable: true, default: null },
      { name: 'requiresApproval', label: 'Staff approve each wait before it is charged', type: 'boolean', default: true }
    ]
  },
  {
    key: 'reviews',
    title: 'Customer ratings',
    description: 'When customers may rate a journey and how long they can edit it.',
    fields: [
      { name: 'submissionWindowDays', label: 'Customers can rate for', unit: 'days after the journey', type: 'number', min: 1, max: 365, default: 14 },
      { name: 'editWindowHours', label: 'Customers can edit a rating for', unit: 'hours', type: 'number', min: 0, max: 720, default: 24 },
      { name: 'lowRatingThreshold', label: 'A low rating is at or below', unit: 'stars', type: 'number', min: 1, max: 4, default: 2 }
    ]
  },
  {
    key: 'refunds',
    title: 'Refunds',
    description: 'When a refund needs a second person to approve it.',
    fields: [
      { name: 'approvalThresholdPence', label: 'Refunds above this amount need an administrator', unit: '£', type: 'number', min: 0, max: 100000000, money: true, default: 5000 },
      { name: 'evidenceRequiredForCash', label: 'Cash refunds need evidence (slip or reference)', type: 'boolean', default: true }
    ]
  },
  {
    key: 'payment_links',
    title: 'Payment links',
    description: 'How long a link sent to a customer stays valid.',
    fields: [
      { name: 'defaultExpiryHours', label: 'Valid for', unit: 'hours', type: 'number', min: 1, max: 720, default: 72 },
      { name: 'maxExpiryHours', label: 'Longest staff may choose', unit: 'hours', type: 'number', min: 1, max: 2160, default: 336 }
    ]
  },
  {
    key: 'supplier_accounts',
    title: 'Supplier accounts',
    description: 'When money held by a supplier counts as overdue and when an account is put on hold.',
    fields: [
      { name: 'overdueDays', label: 'Customer money held is overdue after', unit: 'days', type: 'number', min: 1, max: 365, default: 14 },
      { name: 'holdLimitPence', label: 'Hold limit', unit: '£ held', type: 'number', min: 0, max: 1000000000, money: true, default: 50000 },
      { name: 'autoHold', label: 'Put accounts on hold automatically (otherwise finance is only alerted)', type: 'boolean', default: false },
      { name: 'remittanceDueDays', label: 'Money to be sent to us within', unit: 'days of asking', type: 'number', min: 1, max: 90, default: 7 }
    ]
  },
  {
    key: 'messaging',
    title: 'Messaging',
    description: 'Limits on the chat between customer, chauffeur and staff.',
    fields: [
      { name: 'driverChatClosesHoursAfterJob', label: 'Chat closes after the journey ends', unit: 'hours', type: 'number', min: 0, max: 720, default: 24 },
      { name: 'maxMessageLength', label: 'Longest message', unit: 'characters', type: 'number', min: 50, max: 5000, default: 1000 },
      { name: 'maxMessagesPerMinute', label: 'Most messages per person', unit: 'per minute', type: 'number', min: 1, max: 120, default: 20 }
    ]
  },
  {
    key: 'privacy',
    title: 'Privacy',
    description: 'How long we keep chauffeur location data.',
    fields: [{ name: 'locationRetentionDays', label: 'Delete location points after', unit: 'days', type: 'number', min: 1, max: 365, default: 30 }]
  }
];

/** Checks a submitted object against a group. Returns clean values for known fields only, or a message about the first problem. */
export function validateSettings(group: SettingGroup, input: Record<string, any>): { value?: Record<string, any>; error?: string } {
  const out: Record<string, any> = {};
  for (const f of group.fields) {
    if (!(f.name in input)) continue;
    const v = input[f.name];
    if (f.type === 'boolean') {
      if (typeof v !== 'boolean') return { error: `${f.label}: choose on or off.` };
      out[f.name] = v;
    } else if (f.type === 'choice') {
      if (!f.choices!.some((c) => c.value === v)) return { error: `${f.label}: choose one of the options.` };
      out[f.name] = v;
    } else {
      if ((v === null || v === '') && f.nullable) {
        out[f.name] = null;
        continue;
      }
      const n = Number(v);
      if (!Number.isFinite(n) || !Number.isInteger(n)) return { error: `${f.label}: enter a whole number.` };
      if (f.min !== undefined && n < f.min) return { error: `${f.label}: must be at least ${f.money ? `£${f.min / 100}` : f.min}.` };
      if (f.max !== undefined && n > f.max) return { error: `${f.label}: must be at most ${f.money ? `£${f.max / 100}` : f.max}.` };
      out[f.name] = n;
    }
  }
  const unknown = Object.keys(input).filter((k) => !group.fields.some((f) => f.name === k));
  if (unknown.length) return { error: `Unknown setting: ${unknown.join(', ')}.` };
  return { value: out };
}
