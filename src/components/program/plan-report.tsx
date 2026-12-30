import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { Body, Caption } from '@/components/common/text';
import { FlushGroup, Section } from '@/components/layout';
import type { PlanPhase } from '@/contracts/plans/plan-overview';
import { reportSummary, type PlanReport } from '@/contracts/plans/plan-report';
import { nextPlanOffer } from '@/contracts/plans/crowds';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useActivePlanReport } from '@/hooks/use-data';
import { useFeature } from '@/lib/access';
import { kgToDisplay, weightLabel } from '@/lib/units';
import { useSettings } from '@/store/settings-store';
import type { Unit } from '@/db/types';

const PHASE: Record<PlanPhase, string> = { base: 'Base', build: 'Build', peak: 'Peak', deload: 'Deload' };
const fmt = (kg: number, unit: Unit) => `${Math.round(kgToDisplay(kg, unit) * 10) / 10} ${weightLabel(unit)}`;
const signed = (kg: number, unit: Unit) => `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${fmt(Math.abs(kg), unit)}`;

function Row({ title, value, detail }: { title: string; value: string; detail?: string | null }) {
  return (
    <View className="py-3">
      <View className="flex-row items-baseline justify-between gap-3">
        <Body className="flex-1 text-foreground" numberOfLines={1}>{title}</Body>
        <Body className="font-medium tabular-nums text-foreground">{value}</Body>
      </View>
      {detail ? <Caption className="mt-0.5">{detail}</Caption> : null}
    </View>
  );
}

/**
 * The plan report (PLANS.md §8): "So far" from week 2, the full report once
 * the plan ends. Same contract and sentence as web, MCP and Ask. Plain rows:
 * a list, not a card (SYSTEM.md "Content treatment").
 */
export function PlanReportSection({ onRunAgain }: { onRunAgain?: () => void }) {
  const { data: report } = useActivePlanReport();
  const unit = useSettings((s) => s.unit);
  if (!report?.ready) return null;
  return (
    <>
      <ReportBody report={report} unit={unit} />
      <NextPlan report={report} onRunAgain={onRunAgain} />
    </>
  );
}

/** When the plan ends (PLANS.md §7): run it again, or build the next one (a shorter plan if few sessions got done). */
function NextPlan({ report, onRunAgain }: { report: PlanReport; onRunAgain?: () => void }) {
  const router = useRouter();
  const plans = useFeature('ai.plans');
  const offer = nextPlanOffer(report);
  if (!offer) return null;
  // Without AI plans, "New plan" opens the manual editor instead of a refusal.
  const href = (!plans ? '/program/edit/new' : offer.crowd ? `/plan-builder?crowd=${offer.crowd}` : '/plan-builder') as Href;
  return (
    <Section title="What next">
      <Card>
        <Body className="text-foreground">{offer.text}</Body>
        <View className="mt-3 flex-row gap-2">
          {onRunAgain ? (
            <Button size="sm" variant={offer.crowd ? 'outline' : 'tonal'} className="flex-1" onPress={onRunAgain}>
              Run it again
            </Button>
          ) : null}
          <Button size="sm" variant={offer.crowd ? 'tonal' : 'outline'} className="flex-1" onPress={() => router.push(href)}>
            {offer.crowd && plans ? 'Build a shorter plan' : 'New plan'}
          </Button>
        </View>
      </Card>
    </Section>
  );
}

/** "2 moved · 1 skipped", or null when nothing moved, skipped or was missed. */
function phaseDetail(p: { moved: number; skipped: number; missed: number }): string | null {
  const parts: string[] = [];
  if (p.moved) parts.push(`${p.moved} moved`);
  if (p.skipped) parts.push(`${p.skipped} skipped`);
  if (p.missed) parts.push(`${p.missed} missed`);
  return parts.length ? parts.join(' · ') : null;
}

function ReportBody({ report: r, unit }: { report: PlanReport; unit: Unit }) {
  const lowByPhase = (r.muscles ?? [])
    .map((p) => ({ p, low: p.muscles.filter((m) => m.status === 'below').map((m) => m.muscle) }))
    .filter((x) => x.low.length);
  return (
    <Section title={r.final ? 'Plan report' : 'So far'}>
      <Body className="mb-1 px-1 text-foreground">{reportSummary(r, unit)}</Body>
      <FlushGroup>
        {r.adherence.byPhase.map((p) => (
          <Row
            key={`${p.phase}-${p.from}`}
            title={`${PHASE[p.phase]} · week${p.from === p.to ? ` ${p.from}` : `s ${p.from}–${p.to}`}`}
            value={p.due ? `${p.done} of ${p.due}` : '—'}
            detail={phaseDetail(p)}
          />
        ))}
        {r.lifts
          .filter((l) => l.changeKg != null)
          .map((l) => (
            <Row
              key={l.key}
              title={l.name}
              value={signed(l.changeKg!, unit)}
              detail={`Est. 1RM ${fmt(l.startE1rm!, unit)} → ${fmt(l.bestE1rm!, unit)} (${l.changePct! > 0 ? '+' : ''}${l.changePct}%)`}
            />
          ))}
        {r.records.count ? (
          <Row title="Records" value={String(r.records.count)} detail={r.records.latest.map((x) => x.name).join(', ')} />
        ) : null}
        {r.bodyweight ? (
          <Row title="Bodyweight" value={signed(r.bodyweight.changeKg, unit)} detail={`${fmt(r.bodyweight.startKg, unit)} → ${fmt(r.bodyweight.endKg, unit)}`} />
        ) : null}
      </FlushGroup>
      {lowByPhase.length ? (
        <Caption className="mt-2">
          Under {r.band[0]}–{r.band[1]} sets a week: {lowByPhase.map((x) => `${PHASE[x.p.phase].toLowerCase()} ${x.low.join(', ')}`).join('; ')}.
        </Caption>
      ) : null}
    </Section>
  );
}
