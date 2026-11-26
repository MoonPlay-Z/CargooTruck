import { useState } from "react";
import { Field } from "@/components/app/Field";
import { STATES, STATE_BY_CITY } from "@/lib/market";

const cls = "w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm";
export function BaseLocation() {
  const [state, setState] = useState("");
  const cities = Object.keys(STATE_BY_CITY).filter((c) => STATE_BY_CITY[c] === state);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Estado base" hint="Donde opera normalmente">
        <select
          name="baseState"
          required
          className={cls}
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="" disabled>
            Selecciona un estado
          </option>
          {STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </Field>
      <Field label="Ciudad base">
        <select
          name="baseCity"
          required
          className={cls}
          disabled={!state}
          defaultValue=""
          key={state}
        >
          <option value="" disabled>
            {state ? "Selecciona una ciudad" : "Elige primero el estado"}
          </option>
          {cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
    </div>
  );
}
