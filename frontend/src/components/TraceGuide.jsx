import React from 'react';

/**
 * TraceGuide (08-12-2026, plant: "tracebility ka concept ache se do") — how the unit traceability works, on one screen:
 * the flow of a machine from its four sub-assemblies to the carton, who does what, what the system refuses and why.
 * The same text is in the printable guide (Line2_Traceability_Guide.pdf).
 */
const FLOW = [
  { k: 'Plan', t: 'Supervisor', d: 'Enters the day plan — the Assembly plan of the line and, when a sub-assembly runs its own models or quantities, the CP / CT / Base / Tub plan.', c: 'bg-slate-700' },
  { k: 'Sub-assembly', t: 'CP · CT · Base · Tub', d: 'MP1 of each sub-assembly chooses the model from the plan and prints its label: CP = barcode, CT / Base / Tub = QR. Base also scans the capacitor.', c: 'bg-blue-700' },
  { k: 'Parts', t: 'Part scan stations', d: 'Timers, motors, gear box: the unit label, then the part QR. A wrong or already-used part is refused.', c: 'bg-blue-600' },
  { k: 'Marriage', t: 'Main line MP2 · MP11 · MP14', d: 'Tub + Base become ONE machine (main serial). Then the CT and the CP are married to that machine.', c: 'bg-indigo-700' },
  { k: 'Tests', t: 'HVIR 1 · LQC · HVIR 2 · FT', d: 'Scan the CP barcode, press OK or NG (with the defect). A station refuses a machine that missed a step before it.', c: 'bg-emerald-700' },
  { k: 'Rework', t: 'Auto transfer → Rework MP37', d: 'An NG machine goes to the rework line; the repair is written and the machine comes back to the line.', c: 'bg-amber-600' },
  { k: 'Label & pack', t: 'MP50 · MP57', d: 'BEE + silver label (FG serial), then the MRP label and the carton. The machine is finished (FG).', c: 'bg-slate-800' },
];
const ROLES = [
  ['Admin', 'Sets the stations, the part rules (which part QR fits which model), the labels and the escalation matrix (Traceability → Setup). Makes the logins.'],
  ['Supervisor', 'Opens the Supervisor desk: enters the plans, works any station from one PC when a station has no PC of its own, watches the live line and the calls.'],
  ['Operator', 'Works the Station scan page of his station: scans, presses Generate / OK / NG. The screen turns green (OK) or red with the reason (refused).'],
  ['Quality / Maintenance', 'Get the andon calls (Call buttons on every station); a call not taken goes up the escalation matrix.'],
];
const REFUSE = [
  ['NOT_IN_PLAN', 'The model is not in today\'s plan (when "only plan models" is on).'],
  ['PLAN_DONE', 'The plan of that model is already made (when "stop at plan" is on) — the supervisor raises the plan.'],
  ['WRONG_PART', 'The part QR does not match the part rule of the model.'],
  ['DUPLICATE', 'That part QR is already on another machine.'],
  ['MISSING_PART', 'A part the unit needs was not scanned at its station.'],
  ['INTERLOCK', 'A station before this one has no OK for the machine (e.g. HVIR 2 before HVIR 1).'],
  ['OPEN_NG', 'The machine has an open NG — it goes through rework first.'],
  ['UNKNOWN', 'The label was never generated (typed wrong, or a label of another system).'],
  ['WRONG_LINE · WRONG_UNIT', 'A label of another line, or the wrong kind of label for this station (e.g. a Tub QR at the CT station).'],
];

export default function TraceGuide({ compact = false }) {
  return (
    <div className="flex flex-col gap-4" aria-label="How traceability works">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-fs-18 font-extrabold text-dixon-navy">One machine, one history</h2>
        <p className="mt-1 text-fs-14 text-slate-700">Every sub-assembly gets its own label at its first station. From then on every station scans that label, so the software knows
          where each unit is, which parts went into it, every test with its result and who did it. At the marriage the four sub-assemblies become one machine —
          scanning <b>any</b> of its labels later (CP barcode, Tub QR, FG serial) shows the whole machine in Traceability → Search.</p>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-fs-16 font-extrabold text-dixon-navy">The flow</h2>
        <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {FLOW.map((f, i) => (
            <li key={f.k} className="flex gap-3 rounded-lg border border-slate-200 p-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-fs-15 font-extrabold text-white ${f.c}`}>{i + 1}</span>
              <span className="min-w-0">
                <span className="block font-extrabold text-slate-900">{f.k}</span>
                <span className="block text-fs-12 font-bold uppercase tracking-wide text-slate-500">{f.t}</span>
                <span className="mt-1 block text-fs-13 text-slate-700">{f.d}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      <div className={`grid gap-4 ${compact ? '' : 'lg:grid-cols-2'}`}>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-fs-16 font-extrabold text-dixon-navy">Who does what</h2>
          <dl className="grid gap-2">
            {ROLES.map(([r, d]) => <div key={r}><dt className="font-extrabold text-slate-900">{r}</dt><dd className="text-fs-13 text-slate-700">{d}</dd></div>)}
          </dl>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-fs-16 font-extrabold text-dixon-navy">Why a scan is refused</h2>
          <p className="mb-2 text-fs-13 text-slate-600">A refused scan beeps, turns the screen red and says the reason. Nothing is saved for the unit — fix the cause and scan again.</p>
          <table className="w-full text-fs-13">
            <tbody>{REFUSE.map(([c, d]) => <tr key={c} className="border-t border-slate-100"><td className="whitespace-nowrap py-1.5 pr-3 font-mono font-bold text-red-700">{c}</td><td className="py-1.5 text-slate-700">{d}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-fs-16 font-extrabold text-dixon-navy">The supervisor's day</h2>
        <ol className="list-decimal space-y-1 pl-5 text-fs-14 text-slate-700">
          <li>Before the shift: <b>Plans</b> tab — check the Assembly plan of the line; enter a sub-assembly plan only where CP / CT / Base / Tub make other models or quantities.</li>
          <li>During the shift: <b>Stations</b> tab — choose any station on the left and scan for it (when its own PC is not there or is down). Type your name once at the top.</li>
          <li>Watch <b>Live line</b> for refused scans, open NG and calls; take the call or send the right person.</li>
          <li>A model ran out or was added: change the plan here — the stations follow it at their next scan.</li>
          <li>Any question on a machine: <b>Search</b> with any of its labels.</li>
        </ol>
      </section>
    </div>
  );
}
