"use server";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { requireCommission } from "@/lib/auth";
import { COMMISSION_INDICATORS, toNumber } from "@/lib/datasets";
import { isPeriod } from "@/lib/periods";
import { audit } from "@/lib/audit";
import { eq } from "drizzle-orm";

export type SaveState = { ok?: string; error?: string };

export async function saveActivity(_: SaveState, form: FormData): Promise<SaveState> {
  const user = await requireCommission();
  const period = String(form.get("period") ?? "");
  if (!isPeriod(period)) return { error: "Choose a month." };
  const before = new Map((await db.select().from(schema.commissionMonthly).where(eq(schema.commissionMonthly.period, period))).map((r) => [r.indicator, r]));
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const ind of COMMISSION_INDICATORS) {
    const raw = String(form.get(`v_${ind.key}`) ?? "").trim();
    const note = String(form.get(`n_${ind.key}`) ?? "").trim().slice(0, 500);
    const value = raw === "" ? null : toNumber(raw);
    if (raw !== "" && value == null) return { error: `${ind.label}: enter a number.` };
    const v = { value, note, updatedById: user.uid, updatedAt: new Date() };
    const was = before.get(ind.key);
    if ((was?.value ?? null) !== value || (was?.note ?? "") !== note) changes[ind.key] = { from: was ? { value: was.value, note: was.note } : null, to: { value, note } };
    await db.insert(schema.commissionMonthly).values({ period, indicator: ind.key, ...v }).onConflictDoUpdate({ target: [schema.commissionMonthly.period, schema.commissionMonthly.indicator], set: v });
  }
  if (Object.keys(changes).length)
    await audit({ action: "commission.activity_saved", actor: user, licenseeId: null, target: { type: "commission", id: period }, summary: `Saved Commission activity for ${period} (${Object.keys(changes).length} indicator${Object.keys(changes).length === 1 ? "" : "s"} changed)`, details: { changes } });
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
