import { differenceInCalendarDays, parseISO } from "date-fns";

const CNIC_REGEX = /^\d{13}$/;
const LEGAL_INCREASE_RATE = 0.1;

export const isValidCnic = (value: string): boolean => CNIC_REGEX.test(value);

export const daysUntil = (isoDate: string): number =>
  differenceInCalendarDays(parseISO(isoDate), new Date());

export const isTMinusFive = (dueDate: string): boolean => daysUntil(dueDate) === 5;

export const rentWithLegalIncrease = (currentRent: number): number =>
  Math.round(currentRent * (1 + LEGAL_INCREASE_RATE));

export const detectAggressiveSentiment = (text: string): boolean => {
  const corpus = [
    "legal",
    "lawyer",
    "court",
    "case",
    "threat",
    "harass",
    "complaint",
    "aggressive",
    "sue",
    "criminal",
  ];
  const lowered = text.toLowerCase();
  return corpus.some((keyword) => lowered.includes(keyword));
};

export const craftWhatsAppReminder = ({
  tenantName,
  dueDate,
  amount,
}: {
  tenantName: string;
  dueDate: string;
  amount: number;
}): string => {
  const readableDate = new Date(dueDate).toLocaleDateString("en-PK", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return `Salam ${tenantName}! Friendly yaad-dihani hai ke rent PKR ${amount.toLocaleString()} ${readableDate} tak due hai. Payment options: Bank transfer (Askari Bank 0012 3456789), EasyPaisa 0300-1112233, JazzCash 0300-1112233. Payment slip bhejna zaroori hai please. Shukriya!`;
};

export const craftRecoveryMessage = ({
  tenantName,
  daysOverdue,
}: {
  tenantName: string;
  daysOverdue: number;
}): string =>
  `Salam ${tenantName}, rent abhi tak receive nahi hua aur ${daysOverdue} din late hai. Aj hi payment ka intizam karein warna recovery escalation hoga. Koi masla ho to foran batain.`;

export const craftGuarantorAlert = ({
  guarantorName,
  tenantName,
  outstandingAmount,
}: {
  guarantorName: string;
  tenantName: string;
  outstandingAmount: number;
}): string =>
  `Dear ${guarantorName}, this is a formal notice that ${tenantName}'s rent remains unpaid for over 10 days. Outstanding balance is PKR ${outstandingAmount.toLocaleString()}. Further delay triggers legal recourse under the Punjab/Sindh Rented Premises Act.`;

export const selfFixPlaybook: Record<
  "UPS" | "Geyser" | "Water Motor" | "Air Conditioner",
  string[]
> = {
  UPS: [
    "STEP 1: Breaker ko OFF/ON kar ke reset karein.",
    "STEP 2: Battery plates aur pani level check karein.",
    "STEP 3: Load kam kar ke 5 minute stabilize hone dein.",
  ],
  Geyser: [
    "STEP 1: Pilot light ko dobara ignite karein.",
    "STEP 2: Gas valve ko fully open karein.",
    "STEP 3: Thermostat ko medium setting par adjust karein.",
  ],
  "Water Motor": [
    "STEP 1: Main breaker aur phase indicator check karein.",
    "STEP 2: Foot valve priming karein agar hawa aa rahi ho.",
    "STEP 3: Pressure gauge par 30psi se kam ho to motor band karein.",
  ],
  "Air Conditioner": [
    "STEP 1: Indoor filters ko nikaal ke saf karein.",
    "STEP 2: Breaker panel se AC ka breaker reset karein.",
    "STEP 3: Outdoor unit ki airflow obstruction remove karein.",
  ],
};

export const faultInsights: Record<
  "UPS" | "Geyser" | "Water Motor" | "Air Conditioner",
  { commonCause: string; priority: "Low" | "Medium" | "High" }
> = {
  UPS: { commonCause: "Battery electrolyte low ya overload trip", priority: "Medium" },
  Geyser: { commonCause: "Pilot light instability ya gas pressure drop", priority: "Medium" },
  "Water Motor": { commonCause: "Priming loss ya capacitor fault", priority: "High" },
  "Air Conditioner": { commonCause: "Clogged filters ya low refrigerant", priority: "Medium" },
};
