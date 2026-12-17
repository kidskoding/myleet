// The diagnostic's "Which interview is it for?" card: a company from the same search as Mock
// and an optional date. Saves as you go (lib/target), so the warm-up topics, the company
// problem and the plan aim at it. Mounted into the intro by scripts/diagnostic.ts.
import { createSignal, Show } from "solid-js";
import { render } from "solid-js/web";
import { companySlug } from "../../lib/catalog";
import { targetLine } from "../../lib/diagnostic";
import { companyLogo } from "../../lib/company-logos";
import { readPrefs, updatePrefs } from "../../lib/prefs";
import { daysUntil } from "../../lib/plan";
import { localDay } from "../../lib/streak";
import { firstDate, targetOf, targetPatch, type Target as Goal } from "../../lib/target";
import type { Playlist } from "../../lib/types";
import { pickCompany } from "../../lib/ui/company-picker";
import { icon } from "../../lib/ui/icons";
import { raw } from "../plan/raw";

type Company = Pick<Playlist, "id" | "title" | "group">;

function Target(p: { companies: Company[]; onChange: (t: Goal) => void }) {
  const today = localDay();
  const [t, setT] = createSignal(targetOf(readPrefs().plan, today));
  const name = () => {
    const slug = t().company;
    return slug ? (p.companies.find((c) => companySlug(c.id) === slug)?.title ?? slug) : null;
  };
  const save = (next: Goal) => {
    updatePrefs({ plan: targetPatch(readPrefs().plan, next, today) });
    setT(targetOf(readPrefs().plan, today));
    p.onChange(t());
  };
  const confirm = () => targetLine(name(), t().date ? daysUntil(t().date as string, today) : null);
  const choose = async () => {
    const slug = await pickCompany(p.companies, t().company, { title: "Which company is the interview with?" });
    if (slug !== undefined) save({ ...t(), company: slug });
  };
  return (
    <div class="dtarget" role="group" aria-labelledby="dt-h">
      <h2 id="dt-h">
        Which interview is it for? <span class="dtarget-opt">Optional</span>
      </h2>
      <Show when={!confirm()}>
        <p>Your warm-up questions and one coding problem lean on that company's practice set, and your plan paces itself to the date</p>
      </Show>
      <div class="dtarget-row">
        <div class="field">
          <span class="label" id="dt-co">Company</span>
          <button type="button" class="company-trigger" aria-haspopup="dialog" aria-labelledby="dt-co dt-co-v" onClick={() => void choose()}>
            <span class="dtarget-co" id="dt-co-v">
              <Show when={t().company} fallback={<span class="text-secondary">Pick a company</span>}>
                {(slug) => (
                  <>
                    {raw(companyLogo(slug()))}
                    <span>{name()}</span>
                  </>
                )}
              </Show>
            </span>
            {raw(icon("search"))}
          </button>
        </div>
        <div class="field">
          <label for="dt-date">Interview date</label>
          <input
            class="input"
            type="date"
            id="dt-date"
            min={firstDate(today)}
            value={t().date ?? ""}
            onChange={(e) => save({ ...t(), date: e.currentTarget.value || null })}
          />
        </div>
      </div>
      <p class="dtarget-confirm" aria-live="polite">{confirm()}</p>
    </div>
  );
}

/** Mounts the card into `el`; returns the cleanup for when the intro goes away. */
export function mountTarget(el: HTMLElement, companies: Company[], onChange: (t: Goal) => void): () => void {
  return render(() => <Target companies={companies} onChange={onChange} />, el);
}
