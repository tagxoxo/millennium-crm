export type VaScriptTab = "greeting" | "info" | "payment" | "policy" | "quote";

export type VaIntakeAnswer = {
  label: string;
  answer: string;
};

export type VaScriptItem = {
  key: string;
  label: string;
  say: string;
  choices?: string[];
};

export const VA_POLICY_SCRIPT_ITEMS: VaScriptItem[] = [
  { key: "carrier", label: "Carrier", say: "Who is your insurance carrier?" },
  { key: "full_name", label: "Full name", say: "Can I get your full name please?" },
  { key: "policy_number", label: "Policy number", say: "And your policy number?" },
  { key: "phone_number", label: "Phone number", say: "What's the best phone number for you?" },
  { key: "email", label: "Email", say: "What's the best email to send your change summary to?" },
  {
    key: "requested_change",
    label: "Requested change",
    say: "What change would you like to make to your policy today?",
  },
];

const YES_NO = ["Yes", "No"];

export const LIENHOLDER_LABEL = "Lienholder";
export const LIENHOLDER_NAME_LABEL = "Lienholder name";
export const LIENHOLDER_ADDRESS_LABEL = "Lienholder address";

export const VA_QUOTE_LIENHOLDER_QUESTION: VaScriptItem = {
  key: "has_lienholder",
  label: LIENHOLDER_LABEL,
  say: "Is there a lienholder on this vehicle — a bank, credit union, or finance company?",
  choices: ["Yes", "No"],
};

export const VA_QUOTE_LIENHOLDER_DETAILS: VaScriptItem[] = [
  {
    key: "lienholder_name",
    label: LIENHOLDER_NAME_LABEL,
    say: "What's the lienholder's name?",
  },
  {
    key: "lienholder_address",
    label: LIENHOLDER_ADDRESS_LABEL,
    say: "What's the lienholder's full address — street, city, state, and ZIP?",
  },
];

export const VA_QUOTE_SCRIPT_ITEMS: VaScriptItem[] = [
  { key: "full_name", label: "Name", say: "Can I start with your name?" },
  { key: "address", label: "Address", say: "And your current address?" },
  { key: "date_of_birth", label: "DOB", say: "What's your date of birth?" },
  { key: "gender", label: "Gender", say: "And your gender?" },
  {
    key: "drivers_license",
    label: "Drivers license #",
    say: "What's your driver's license number?",
  },
  {
    key: "vehicle_vin",
    label: "VIN",
    say: "What's the VIN for the vehicle you'd like to insure?",
  },
  {
    key: "coverage_type",
    label: "Liability or full coverage",
    say: "Do you want liability or full coverage?",
    choices: ["Liability", "Full coverage"],
  },
  {
    key: "prior_insurance",
    label: "Prior Insurance",
    say: "Do you have prior insurance?",
    choices: YES_NO,
  },
  {
    key: "homeowner",
    label: "Homeowner",
    say: "Are you a homeowner?",
    choices: YES_NO,
  },
  {
    key: "additional_drivers",
    label: "Additional drivers",
    say: "Are there any additional drivers? If so, I'll need their names and dates of birth.",
  },
  {
    key: "excluded_drivers",
    label: "Excluded Drivers",
    say: "Anyone in the household who will be excluded from driving? I'll need their names and dates of birth.",
  },
];

export function emptyScriptAnswers(items: VaScriptItem[]): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const item of items) answers[item.key] = "";
  return answers;
}

export function answersFromRecord(
  items: VaScriptItem[],
  values: Record<string, string>
): VaIntakeAnswer[] {
  return items
    .map((item) => ({
      label: item.label,
      answer: (values[item.key] ?? "").trim(),
    }))
    .filter((row) => row.answer.length > 0);
}

export function emptyQuoteAnswers(): Record<string, string> {
  return emptyScriptAnswers([
    ...VA_QUOTE_SCRIPT_ITEMS,
    VA_QUOTE_LIENHOLDER_QUESTION,
    ...VA_QUOTE_LIENHOLDER_DETAILS,
  ]);
}

export function isLienholderIntakeLabel(label: string): boolean {
  return (
    label === LIENHOLDER_LABEL ||
    label === LIENHOLDER_NAME_LABEL ||
    label === LIENHOLDER_ADDRESS_LABEL
  );
}

/** Blocks a new-quote ticket until the VA answers the lienholder section. */
export function quoteLienholderError(values: Record<string, string>): string | null {
  const has = (values.has_lienholder ?? "").trim();
  if (has !== "Yes" && has !== "No") {
    return "On the New Quote tab, ask if there is a lienholder.";
  }
  if (has === "Yes") {
    const name = (values.lienholder_name ?? "").trim();
    const address = (values.lienholder_address ?? "").trim();
    if (!name || !address) {
      return "Enter the lienholder name and full address on the New Quote tab.";
    }
  }
  return null;
}

export function buildNewQuoteIntake(values: Record<string, string>): VaIntakeAnswer[] {
  const rows = answersFromRecord(VA_QUOTE_SCRIPT_ITEMS, values);
  const has = (values.has_lienholder ?? "").trim();
  if (has === "Yes" || has === "No") {
    rows.push({ label: LIENHOLDER_LABEL, answer: has });
  }
  if (has === "Yes") {
    rows.push(...answersFromRecord(VA_QUOTE_LIENHOLDER_DETAILS, values));
  }
  return rows;
}

export function newQuoteIntakeLienholderError(intake: VaIntakeAnswer[]): string | null {
  const has = intake.find((item) => item.label === LIENHOLDER_LABEL)?.answer ?? "";
  if (has !== "Yes" && has !== "No") {
    return "Ask if there is a lienholder, then submit again.";
  }
  if (has === "Yes") {
    const name = intake.find((item) => item.label === LIENHOLDER_NAME_LABEL)?.answer ?? "";
    const address =
      intake.find((item) => item.label === LIENHOLDER_ADDRESS_LABEL)?.answer ?? "";
    if (!name.trim() || !address.trim()) {
      return "Lienholder name and address are required when there is a lienholder.";
    }
  }
  return null;
}

export function parseIntakeAnswers(raw: unknown): VaIntakeAnswer[] {
  if (!Array.isArray(raw)) return [];
  const answers: VaIntakeAnswer[] = [];
  for (const row of raw.slice(0, 24)) {
    if (!row || typeof row !== "object") continue;
    const label = String((row as { label?: unknown }).label ?? "").trim();
    const answer = String((row as { answer?: unknown }).answer ?? "").trim();
    if (!label || !answer) continue;
    answers.push({
      label: label.slice(0, 80),
      answer: answer.slice(0, 4000),
    });
  }
  return answers;
}
