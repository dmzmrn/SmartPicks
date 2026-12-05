import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { parsePesoAmount } from "@/lib/parsing";

const JACKPOT_INPUT_MAX_LENGTH = 20;

// The optional jackpot box. Generate and Check both show it, bound to one
// shared value, so a jackpot typed on either tab reaches both.
export default function JackpotField({ id, value, onChange }) {
  const hintId = `${id}-hint`;
  const isUnreadable = value.trim() !== "" && parsePesoAmount(value) === null;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Current jackpot (optional)</Label>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
        >
          ₱
        </span>
        <Input
          id={id}
          className="pl-7 tabular-nums"
          inputMode="decimal"
          autoComplete="off"
          maxLength={JACKPOT_INPUT_MAX_LENGTH}
          placeholder="49,500,000"
          value={value}
          aria-invalid={isUnreadable}
          aria-describedby={hintId}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      <p id={hintId} className="text-xs text-muted-foreground">
        {isUnreadable
          ? "Type the amount in pesos, e.g. 49,500,000."
          : "Shows what each ticket would keep if it wins."}
      </p>
    </div>
  );
}
