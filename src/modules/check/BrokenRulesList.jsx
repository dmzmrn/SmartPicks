import { Check, X } from "lucide-react";
import { formatNumber } from "@/components/ticket-row";
import { BIRTHDAY_RANGE_MAX } from "@/lib/scoring";

const runOf = ({ start, length }) =>
  Array.from({ length }, (_, i) => formatNumber(start + i)).join(" · ");

const RULE_MESSAGES = {
  birthday: ({ count, limit }) => `${count} numbers from 1–${BIRTHDAY_RANGE_MAX} (limit ${limit})`,
  consecutive: (broken) => `${broken.length} in a row: ${runOf(broken)}`,
  pattern: ({ length }) => `${length} numbers evenly spaced`,
  sum: ({ sum, lowest, highest }) => `Sum ${sum} is outside ${lowest}–${highest}`,
  parity: ({ parity }) => `All ${parity}`,
  allLow: ({ lowTop }) => `All ${lowTop} or lower`,
  spread: ({ spread, minimum }) => `Span ${spread} is below ${minimum}`,
  digit: ({ digit, count }) => `${count} numbers end in ${digit}`,
};

// The Smart Pick rules one checked ticket breaks, from findBrokenRules.
export default function BrokenRulesList({ brokenRules }) {
  if (brokenRules.length === 0) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Check aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
        Passes every rule
      </p>
    );
  }
  return (
    <ul aria-label="Rules this ticket breaks" className="space-y-1 text-xs">
      {brokenRules.map((broken) => (
        <li key={broken.rule} className="flex items-center gap-1.5">
          <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-warning" />
          {RULE_MESSAGES[broken.rule](broken)}
        </li>
      ))}
    </ul>
  );
}
