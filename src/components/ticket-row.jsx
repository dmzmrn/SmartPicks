import Ball, { BallLegend } from "@/components/ball";
import ResultStats from "@/components/result-stats";
import ScoreBadge from "@/components/score-badge";
import { computeStats } from "@/lib/stats";
import { scoreRow, expectedJackpotShare, BIRTHDAY_RANGE_MAX } from "@/lib/scoring";

const compactPesoFormat = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  notation: "compact",
  maximumFractionDigits: 1,
});

const formatShare = (share) => `${(share * 100).toFixed(1)}%`;

export const formatNumber = (n) => String(n).padStart(2, "0");

function ShareKept({ share, jackpot }) {
  return (
    <div className="text-xs text-muted-foreground">
      <p>
        Keeps <span className="font-medium tabular-nums text-foreground">{formatShare(share)}</span>
      </p>
      {jackpot !== null && (
        <p className="font-medium tabular-nums text-foreground">
          ≈ {compactPesoFormat.format(jackpot * share)}
        </p>
      )}
    </div>
  );
}

// One ticket as both Generate and Check show it: balls, stats line, crowd
// score and what it keeps if it wins. `children` sits under the stats line;
// `actions` sits right of the score.
export default function TicketRow({
  index,
  picks,
  max,
  relaxed = [],
  jackpotWinnersPerDraw,
  jackpot,
  actions,
  children,
}) {
  const stats = computeStats(picks, max);
  const { score, label } = scoreRow(picks, relaxed, picks.length, max);
  const shareKept = expectedJackpotShare(picks, picks.length, max, jackpotWinnersPerDraw);
  return (
    <li className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:gap-5">
      <span className="w-6 text-xs font-medium tabular-nums text-muted-foreground">
        {formatNumber(index + 1)}
      </span>
      <div className="flex-1 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {picks.map((n) => (
            <Ball key={n} n={n} />
          ))}
        </div>
        <ResultStats stats={stats} />
        {children}
      </div>
      <div className="flex items-center justify-between gap-4 sm:justify-end">
        <div className="w-24 shrink-0 space-y-1.5">
          <ScoreBadge score={score} label={label} />
          {shareKept !== null && <ShareKept share={shareKept} jackpot={jackpot} />}
        </div>
        {actions}
      </div>
    </li>
  );
}

// The notes under a ticket list: the ball legend, what Keeps means, and any
// list-specific note passed as children.
export function TicketListNotes({ max, hasWinnerData, children }) {
  const showsBallLegend = max > BIRTHDAY_RANGE_MAX;
  if (!showsBallLegend && !hasWinnerData && !children) return null;
  return (
    <div className="space-y-2 border-t px-6 py-3">
      {showsBallLegend && <BallLegend />}
      {hasWinnerData && (
        <p className="text-xs text-muted-foreground">
          Keeps = your expected share of the jackpot if that ticket wins, since other
          players may hold the same ticket. Based on an average draw, before any tax.
        </p>
      )}
      {children}
    </div>
  );
}
