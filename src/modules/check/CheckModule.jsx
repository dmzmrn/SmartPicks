import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ListChecks } from "lucide-react";
import TicketRow, { TicketListNotes } from "@/components/ticket-row";
import JackpotField from "@/components/jackpot-field";
import { parseCombosFromText, parsePesoAmount } from "@/lib/parsing";
import { findBrokenRules } from "@/lib/rules";
import BrokenRulesList from "./BrokenRulesList";

const TICKETS_HINT_ID = "check-tickets-hint";

const skippedHint = (skipped, pick, max) =>
  `${skipped} line${skipped === 1 ? "" : "s"} skipped: each ticket needs ${pick} different numbers from 1–${max}.`;

function EmptyTickets() {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <ListChecks className="h-5 w-5 text-muted-foreground" />
      <p className="text-sm font-medium">Nothing to check yet</p>
      <p className="max-w-xs text-sm text-muted-foreground">
        Type the numbers you play. Each ticket gets the same crowd score as a generated pick.
      </p>
    </div>
  );
}

// Check your own numbers: every typed ticket is scored like a generated pick
// and listed with the Smart Pick rules it breaks. Re-checked as you type.
export default function CheckModule({
  pick,
  max,
  jackpotWinnersPerDraw,
  jackpotText,
  setJackpotText,
  checkText,
  setCheckText,
}) {
  const { combos: tickets, skipped } = useMemo(
    () => parseCombosFromText(checkText, pick, max),
    [checkText, pick, max]
  );
  const hasWinnerData = Boolean(jackpotWinnersPerDraw);
  const jackpot = parsePesoAmount(jackpotText);

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Your numbers</CardTitle>
          <CardDescription>Type or paste the tickets you play, one per line.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Textarea
              rows={5}
              aria-label="Tickets to check, one per line"
              aria-describedby={TICKETS_HINT_ID}
              value={checkText}
              onChange={(e) => setCheckText(e.target.value)}
              placeholder={"e.g.\n03 07 12 19 25 31\n05, 18, 33, 41, 47, 52\n11-12-13-40-47-52"}
            />
            <p id={TICKETS_HINT_ID} className="text-xs text-muted-foreground">
              {skipped > 0 ? skippedHint(skipped, pick, max) : "Spaces, commas or dashes all work."}
            </p>
          </div>
          {hasWinnerData && (
            <JackpotField id="check-jackpot" value={jackpotText} onChange={setJackpotText} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>Checked tickets</CardTitle>
          <CardDescription>Scored the same way as generated picks.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {tickets.length === 0 ? (
            <EmptyTickets />
          ) : (
            <ul className="divide-y">
              {tickets.map((picks, i) => (
                <TicketRow
                  key={`${i}-${picks.join("-")}`}
                  index={i}
                  picks={picks}
                  max={max}
                  jackpotWinnersPerDraw={jackpotWinnersPerDraw}
                  jackpot={jackpot}
                >
                  <BrokenRulesList brokenRules={findBrokenRules(picks, pick, max)} />
                </TicketRow>
              ))}
            </ul>
          )}
        </CardContent>
        {tickets.length > 0 && (
          <TicketListNotes max={max} hasWinnerData={hasWinnerData}>
            <p className="text-xs text-muted-foreground">
              Rules are checked as Generate applies them with both switches on.
            </p>
          </TicketListNotes>
        )}
      </Card>
    </div>
  );
}
